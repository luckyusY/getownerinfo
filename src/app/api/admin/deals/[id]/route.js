import { z } from "zod";
import { connectDB } from "@/lib/db";
import Commission from "@/models/Commission";
import Listing from "@/models/Listing";
import Category from "@/models/Category";
import User from "@/models/User";
import { notifyUser } from "@/models/Notification";
import { audit } from "@/models/AuditLog";
import { dispatch } from "@/lib/notificationService";
import { ok, fail, requireAuth } from "@/lib/api";
import { ROLES } from "@/lib/constants";
import { modelAFee, PRICING_VERSION, VAT_RATE } from "@/lib/pricingPolicy";

const schema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("verify"),
    // The verified values; the server computes the fee from them.
    finalAmount: z.number().positive(),
    contractMonths: z.number().int().min(1).max(120).optional(),
    note: z.string().trim().max(500).optional().default(""),
  }),
  z.object({ action: z.literal("reject"), note: z.string().trim().min(3).max(500) }),
]);

// POST /api/admin/deals/:id — verify a reported Model A deal (which turns it
// into a payable Marketing Fee invoice), or reject the report.
export async function POST(req, { params }) {
  const guard = await requireAuth([ROLES.ADMIN]);
  if (guard.error) return guard.error;
  let body;
  try {
    body = await req.json();
  } catch {
    return fail("Invalid JSON body");
  }
  const parsed = schema.safeParse(body);
  if (!parsed.success) return fail("Validation failed", 422, { issues: parsed.error.flatten().fieldErrors });
  if (!/^[a-f\d]{24}$/i.test(params.id)) return fail("Deal not found", 404);

  await connectDB();
  const deal = await Commission.findById(params.id);
  if (!deal) return fail("Deal not found", 404);
  if (deal.status !== "pending_verification") return fail(`This deal is already ${deal.status}`, 409);
  const listing = await Listing.findById(deal.listing);
  const category = listing ? await Category.findById(listing.category).select("slug").lean() : null;
  if (!listing || !category) return fail("The listing for this deal no longer exists", 404);

  const d = parsed.data;
  deal.verifiedBy = guard.session.sub;
  deal.verifiedAt = new Date();
  deal.adminNote = d.note || "";

  if (d.action === "reject") {
    deal.status = "rejected";
    await deal.save();
    await notifyUser({
      user: deal.owner,
      type: "deal_rejected",
      title: "Deal report needs attention",
      body: `“${listing.title}”: ${d.note}`,
      link: "/dashboard/invoices",
    });
  } else {
    const rental = deal.dealOutcome === "rented";
    if (rental && !d.contractMonths) return fail("Enter the verified contract length in months", 422);
    const fee = modelAFee({
      categorySlug: category.slug,
      transactionType: listing.transactionType,
      value: d.finalAmount,
      contractMonths: d.contractMonths,
    });
    if (!fee) return fail("This listing's category has no Model A Marketing Fee", 422);
    const netExVat = Math.round(fee.fee / (1 + VAT_RATE));
    deal.finalAmount = d.finalAmount;
    deal.contractMonths = rental ? d.contractMonths : null;
    deal.total = fee.fee;
    deal.vatPortion = fee.fee - netExVat;
    deal.commissionPercent = fee.effectiveRate;
    deal.effectiveRate = fee.effectiveRate;
    deal.pricingVersion = PRICING_VERSION;
    deal.status = "invoiced";
    deal.dueDate = new Date(Date.now() + 7 * 24 * 3600 * 1000);
    await deal.save();

    listing.finalAmount = d.finalAmount;
    await listing.save();

    // Only now does it count against the owner's balance.
    await User.updateOne({ _id: deal.owner }, { $inc: { commissionDue: fee.fee } });
    await dispatch("commission_invoiced", { userId: deal.owner, data: { listing, commission: deal } });
  }

  await audit({
    actor: guard.session.sub,
    actorRole: guard.session.role,
    action: `deal.${d.action}`,
    targetType: "Commission",
    targetId: deal._id,
    meta: { listingId: listing._id.toString(), finalAmount: deal.finalAmount, total: deal.total },
  });

  return ok({ deal: { id: deal._id.toString(), status: deal.status, total: deal.total, dueDate: deal.dueDate } });
}
