import { z } from "zod";
import { connectDB } from "@/lib/db";
import QuoteRequest, { QUOTE_STATUS } from "@/models/QuoteRequest";
import Listing from "@/models/Listing";
import { notifyUser } from "@/models/Notification";
import { audit } from "@/models/AuditLog";
import { ok, fail, requireAuth } from "@/lib/api";
import { ROLES } from "@/lib/constants";
import { VAT_RATE } from "@/lib/pricingPolicy";
import { formatRwf } from "@/lib/format";

const schema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("approve"),
    // VAT-inclusive RWF, as every published price.
    amount: z.number().int().positive().max(1_000_000_000),
    validDays: z.number().int().min(1).max(90).default(14),
    note: z.string().trim().max(500).optional().default(""),
  }),
  z.object({ action: z.literal("decline"), note: z.string().trim().min(3).max(500) }),
]);

// POST /api/admin/quotes/:id — approve an amount, or decline, a custom quote.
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
  if (!/^[a-f\d]{24}$/i.test(params.id)) return fail("Quote not found", 404);

  await connectDB();
  const quote = await QuoteRequest.findById(params.id);
  if (!quote) return fail("Quote not found", 404);
  if (quote.status !== QUOTE_STATUS.PENDING) return fail(`This quote is already ${quote.status}`, 409);
  const listing = await Listing.findById(quote.listing);
  if (!listing) return fail("The listing for this quote no longer exists", 404);

  const d = parsed.data;
  quote.decidedBy = guard.session.sub;
  quote.decidedAt = new Date();
  quote.adminNote = d.note || "";

  if (d.action === "approve") {
    quote.status = QUOTE_STATUS.APPROVED;
    quote.approvedAmount = d.amount;
    quote.expiresAt = new Date(Date.now() + d.validDays * 24 * 3600 * 1000);
    const netExVat = Math.round(d.amount / (1 + VAT_RATE));
    // The approved amount becomes the listing's fee snapshot; checkout charges exactly this.
    listing.listingFee = {
      total: d.amount,
      vatPortion: d.amount - netExVat,
      discountRate: 0,
      months: quote.inputs?.months || listing.durationMonths,
      schedule: quote.schedule,
      pricingVersion: quote.pricingVersion,
      quoteRequest: quote._id,
    };
    listing.paymentStatus = "quote_approved";
  } else {
    quote.status = QUOTE_STATUS.DECLINED;
    listing.paymentStatus = "not_required";
    listing.quoteRequest = null;
  }
  await quote.save();
  await listing.save();

  await notifyUser({
    user: listing.owner,
    type: d.action === "approve" ? "quote_approved" : "quote_declined",
    title: d.action === "approve" ? "Your custom quote is ready" : "Custom quote declined",
    body:
      d.action === "approve"
        ? `“${listing.title}”: ${formatRwf(d.amount)} (VAT included), valid until ${quote.expiresAt.toDateString()}. Pay from your listings to continue.`
        : `“${listing.title}”: ${d.note}`,
    link: "/dashboard/listings",
  });
  await audit({
    actor: guard.session.sub,
    actorRole: guard.session.role,
    action: `quote.${d.action}`,
    targetType: "QuoteRequest",
    targetId: quote._id,
    meta: { listingId: listing._id.toString(), amount: d.amount ?? null },
  });

  return ok({ quote: { id: quote._id.toString(), status: quote.status, approvedAmount: quote.approvedAmount, expiresAt: quote.expiresAt } });
}
