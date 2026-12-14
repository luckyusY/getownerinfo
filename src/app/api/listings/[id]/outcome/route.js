import { z } from "zod";
import { connectDB } from "@/lib/db";
import Listing from "@/models/Listing";
import Category from "@/models/Category";
import User from "@/models/User";
import Commission from "@/models/Commission";
import PlatformSettings, { getSettings } from "@/models/PlatformSettings";
import { DEFAULT_SETTINGS } from "@/data/catalog";
import { modelAFee, PRICING_VERSION, VAT_RATE } from "@/lib/pricingPolicy";
import { notifyUser } from "@/models/Notification";
import { formatRwf } from "@/lib/format";
import { audit } from "@/models/AuditLog";
import { assessDealOutcome } from "@/lib/fraudService";
import { ok, fail, requireAuth } from "@/lib/api";
import { ROLES, LISTING_STATUS, LISTING_MODELS, DEAL_OUTCOMES, SELLER_ROLES } from "@/lib/constants";

const schema = z.object({
  outcome: z.enum([DEAL_OUTCOMES.SOLD, DEAL_OUTCOMES.RENTED, DEAL_OUTCOMES.NOT_CONCLUDED]),
  finalAmount: z.number().nonnegative().optional(),
  completedDate: z.string().optional(),
  // Rentals: the contract length, which decides a one-time commission.
  contractMonths: z.number().int().min(1).max(120).optional(),
  // Signed sale or rental documents (private uploads).
  proof: z
    .array(z.object({ publicId: z.string().min(1), resourceType: z.string().optional().default("image") }))
    .max(5)
    .optional()
    .default([]),
});

// POST /api/listings/:id/outcome — owner reports the off-platform deal result.
// For Model A sold/rented, the system auto-calculates and invoices commission.
export async function POST(req, { params }) {
  const guard = await requireAuth([...SELLER_ROLES, ROLES.ADMIN]);
  if (guard.error) return guard.error;

  let body;
  try {
    body = await req.json();
  } catch {
    return fail("Invalid JSON body");
  }
  const parsed = schema.safeParse(body);
  if (!parsed.success) return fail("Validation failed", 422, { issues: parsed.error.flatten().fieldErrors });
  const { outcome, finalAmount, completedDate, contractMonths, proof } = parsed.data;

  await connectDB();
  const listing = await Listing.findById(params.id);
  if (!listing) return fail("Listing not found", 404);

  const isOwner = listing.owner.toString() === guard.session.sub;
  if (!isOwner && guard.session.role !== ROLES.ADMIN) return fail("Forbidden", 403);

  if (![LISTING_STATUS.ACTIVE, LISTING_STATUS.UNDER_NEGOTIATION].includes(listing.status)) {
    return fail(`Cannot report outcome for a listing that is '${listing.status}'`, 409);
  }

  const concluded = outcome !== DEAL_OUTCOMES.NOT_CONCLUDED;
  if (concluded && (finalAmount == null || finalAmount <= 0)) {
    return fail("finalAmount is required when the deal is sold or rented", 422);
  }

  listing.dealOutcome = outcome;
  listing.finalAmount = concluded ? finalAmount : null;
  listing.dealCompletedAt = completedDate ? new Date(completedDate) : new Date();
  listing.status =
    outcome === DEAL_OUTCOMES.SOLD
      ? LISTING_STATUS.SOLD
      : outcome === DEAL_OUTCOMES.RENTED
      ? LISTING_STATUS.RENTED
      : LISTING_STATUS.NOT_CONCLUDED;

  const category = await Category.findById(listing.category);
  const settings = await getSettings(PlatformSettings, DEFAULT_SETTINGS);

  // Anti-cheating: repeated non-conclusion after paid unlocks, and deals
  // reported materially below the listed price (spec Part 24).
  const assessment = await assessDealOutcome({
    listing,
    outcome,
    finalAmount: concluded ? finalAmount : 0,
    settings,
    category,
    actorId: guard.session.sub,
  });

  let commission = null;

  // Model A concluded deals: the reported value is recorded with the fee the
  // approved policy gives it, but it is NOT a charge yet. An administrator
  // verifies the final value and the signed contract first (admin > Deals).
  if (concluded && listing.model === LISTING_MODELS.A) {
    if (outcome === DEAL_OUTCOMES.RENTED && !contractMonths) {
      return fail("Enter the length of the signed rental contract, in months", 422);
    }
    const estimate = modelAFee({
      categorySlug: category?.slug,
      transactionType: listing.transactionType,
      value: finalAmount,
      contractMonths,
    });
    const total = estimate?.fee ?? 0;
    const netExVat = Math.round(total / (1 + (settings.vatRate ?? VAT_RATE)));
    commission = await Commission.create({
      listing: listing._id,
      owner: listing.owner,
      dealOutcome: outcome,
      finalAmount,
      contractMonths: outcome === DEAL_OUTCOMES.RENTED ? contractMonths : null,
      commissionPercent: estimate?.effectiveRate ?? 0,
      effectiveRate: estimate?.effectiveRate ?? 0,
      pricingVersion: PRICING_VERSION,
      total,
      vatPortion: total - netExVat,
      proof,
      status: "pending_verification",
    });

    await notifyUser({
      user: listing.owner,
      type: "deal_reported",
      title: "Deal reported — awaiting verification",
      body: `Thank you. We will verify the final value of “${listing.title}”. Your Marketing Fee invoice (estimated ${formatRwf(total)}) is issued after verification.`,
      link: "/dashboard/invoices",
    });
    const admins = await User.find({ role: ROLES.ADMIN }).select("_id").lean();
    await Promise.all(
      admins.map((a) =>
        notifyUser({
          user: a._id,
          type: "deal_reported",
          title: "Model A deal to verify",
          body: `“${listing.title}” reported ${outcome} at ${formatRwf(finalAmount)}.`,
          link: "/dashboard/admin/deals",
        })
      )
    );
  }

  await listing.save();

  await audit({
    actor: guard.session.sub,
    actorRole: guard.session.role,
    action: "listing.outcome",
    targetType: "Listing",
    targetId: listing._id,
    meta: {
      outcome,
      finalAmount,
      commissionId: commission?._id?.toString(),
      flagged: listing.reviewFlag,
      flags: assessment.flags,
      penaltyIds: assessment.penalties.map((p) => p._id.toString()),
    },
  });

  return ok({
    listing: { id: listing._id.toString(), status: listing.status, reviewFlag: listing.reviewFlag },
    flags: assessment.flags,
    penalties: assessment.penalties.map((p) => ({ id: p._id.toString(), offenseType: p.offenseType, total: p.total })),
    commission: commission
      ? { id: commission._id.toString(), total: commission.total, vatPortion: commission.vatPortion, dueDate: commission.dueDate }
      : null,
  });
}
