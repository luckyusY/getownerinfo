import { z } from "zod";
import { connectDB } from "@/lib/db";
import Listing from "@/models/Listing";
import Category from "@/models/Category";
import User from "@/models/User";
import Commission from "@/models/Commission";
import PlatformSettings, { getSettings } from "@/models/PlatformSettings";
import { DEFAULT_SETTINGS } from "@/data/catalog";
import { computeCommission } from "@/lib/pricing";
import { dealCommission } from "@/data/listingForms";
import { audit } from "@/models/AuditLog";
import { assessDealOutcome } from "@/lib/fraudService";
import { ok, fail, requireAuth } from "@/lib/api";
import { ROLES, LISTING_STATUS, LISTING_MODELS, DEAL_OUTCOMES, SELLER_ROLES } from "@/lib/constants";
import { dispatch } from "@/lib/notificationService";

const schema = z.object({
  outcome: z.enum([DEAL_OUTCOMES.SOLD, DEAL_OUTCOMES.RENTED, DEAL_OUTCOMES.NOT_CONCLUDED]),
  finalAmount: z.number().nonnegative().optional(),
  completedDate: z.string().optional(),
  // Rentals: the contract length, which decides a one-time commission.
  contractMonths: z.number().int().min(1).max(120).optional(),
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
  const { outcome, finalAmount, completedDate, contractMonths } = parsed.data;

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

  // Commission applies only to Model A concluded deals.
  if (concluded && listing.model === LISTING_MODELS.A) {
    // The rate (or, for rentals, the plan the owner signed) comes from the
    // category's listing form; amounts are VAT-inclusive.
    const deal = dealCommission({
      slug: category?.slug,
      transactionType: listing.transactionType,
      finalAmount,
      commissionPlan: listing.commissionPlan,
      contractMonths,
      fallbackPercent: category?.commissionPercent ?? 0,
    });
    const calc = computeCommission({
      amount: deal.base,
      commissionPercent: deal.percent,
      vatRate: settings.vatRate,
    });

    const dueDate = new Date(Date.now() + 7 * 24 * 3600 * 1000);
    commission = await Commission.create({
      listing: listing._id,
      owner: listing.owner,
      dealOutcome: outcome,
      finalAmount,
      commissionPercent: calc.commissionPercent,
      total: calc.total,
      vatPortion: calc.vatPortion,
      status: "invoiced",
      dueDate,
    });

    // Increment the owner's outstanding balance -> restricts new exclusive listings.
    await User.updateOne({ _id: listing.owner }, { $inc: { commissionDue: calc.total } });

    await dispatch("commission_invoiced", {
      userId: listing.owner,
      data: { listing, commission },
    });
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
