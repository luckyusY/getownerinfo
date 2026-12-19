import { connectDB } from "@/lib/db";
import Listing from "@/models/Listing";
import TokenUnlock from "@/models/TokenUnlock";
import PlatformSettings, { getSettings } from "@/models/PlatformSettings";
import { DEFAULT_SETTINGS } from "@/data/catalog";
import { buildRevealedContact } from "@/lib/unlockService";
import { audit } from "@/models/AuditLog";
import { ok, fail, requireAuth, getLiveSession } from "@/lib/api";
import { ROLES, SELLER_ROLES, LISTING_STATUS, LISTING_MODELS, PAYMENT_STATUS } from "@/lib/constants";
import {
  listingInputSchema,
  resolveModel,
  listingFieldsFrom,
  quoteReasonFor,
  feeQuote,
  submitBlocker,

  resolveCatalogChain,
  modelABlockedByDebt,
  contactVerificationBlocker,
} from "@/lib/listingForm";
import { startListingFeeCheckout } from "@/lib/listingCheckout";
import { requestQuote } from "@/lib/quoteService";
import { agreementBlocker, recordAgreement } from "@/lib/agreementService";
import User from "@/models/User";

// Statuses an owner may still edit. Once a listing is live (or has history such
// as unlocks or a reported deal) it is no longer a form the owner can rewrite.
const EDITABLE_STATUSES = [LISTING_STATUS.DRAFT, LISTING_STATUS.REJECTED];

/**
 * Add the category slug to a full listing payload. The wizard needs the slug
 * (not the ObjectId) to reopen a draft on the right category-specific form.
 */
async function withCategorySlug(listing) {
  await listing.populate("category", "slug");
  // Proof identifiers are included here because this payload only ever goes to
  // the listing's own owner, an admin, or the assigned manager — and the owner
  // needs them back to reopen and resubmit a draft without re-uploading.
  const payload = listing.toFullJSON({ includeProof: true });
  return {
    ...payload,
    categorySlug: listing.category?.slug || null,
    subcategoryId: listing.subcategory?.toString?.() || null,
    editable: EDITABLE_STATUSES.includes(listing.status),
    // toPublicJSON() flattens images to URLs; the edit form needs the full
    // media objects so re-submitting keeps the existing uploads.
    images: listing.images.map((m) => ({ url: m.url, publicId: m.publicId })),
    documents: (listing.documents || []).map((d) => ({
      url: d.url,
      publicId: d.publicId,
      name: d.name || "",
      resourceType: d.resourceType || "raw",
    })),
    exclusivityStart: listing.exclusivityStart ? listing.exclusivityStart.toISOString().slice(0, 10) : "",
    portfolio: (listing.portfolio || []).map((d) => ({ url: d.url, publicId: d.publicId, name: d.name || "", resourceType: d.resourceType || "raw" })),
    adminNotes: listing.adminNotes || "",
  };
}

// GET /api/listings/:id — role-aware view.
//   - owner of the listing, admin, assigned manager -> full (incl. proof for staff)
//   - a buyer who has unlocked -> public view + revealed contact/location
//   - everyone else -> public masked view (contact + exact location hidden)
export async function GET(_req, { params }) {
  await connectDB();
  const listing = await Listing.findById(params.id);
  if (!listing) return fail("Listing not found", 404);

  const session = await getLiveSession();
  const isAdmin = session?.role === ROLES.ADMIN;
  const isOwner = session && listing.owner.toString() === session.sub;
  const isAssignedManager =
    session?.role === ROLES.MANAGER && listing.assignedManager?.toString() === session.sub;

  if (isAdmin || isOwner || isAssignedManager) {
    return ok({ listing: await withCategorySlug(listing) });
  }

  // Public can only see active listings.
  if (listing.status !== LISTING_STATUS.ACTIVE) {
    return fail("Listing not available", 404);
  }

  // A signed-in buyer who has unlocked this listing sees the revealed fields
  // (watermarked), but never the ownership proof.
  if (session) {
    const unlock = await TokenUnlock.findOne({ user: session.sub, listing: listing._id });
    if (unlock) {
      return ok({
        listing: { ...listing.toPublicJSON(), contactLocked: false },
        revealed: buildRevealedContact(listing, unlock.watermark),
      });
    }
  }

  return ok({ listing: listing.toPublicJSON() });
}

// PATCH /api/listings/:id — continue a draft (or fix a rejected listing) and
// optionally submit it. Held to exactly the same rules as creation.
export async function PATCH(req, { params }) {
  const guard = await requireAuth([...SELLER_ROLES, ROLES.ADMIN]);
  if (guard.error) return guard.error;

  let body;
  try {
    body = await req.json();
  } catch {
    return fail("Invalid JSON body");
  }
  const parsed = listingInputSchema.safeParse(body);
  if (!parsed.success) {
    return fail("Validation failed", 422, { issues: parsed.error.flatten().fieldErrors });
  }
  const data = parsed.data;

  await connectDB();
  const listing = await Listing.findById(params.id);
  if (!listing) return fail("Listing not found", 404);

  const isAdmin = guard.session.role === ROLES.ADMIN;
  if (!isAdmin && listing.owner.toString() !== guard.session.sub) {
    return fail("Forbidden: this listing belongs to another account", 403);
  }
  if (!EDITABLE_STATUSES.includes(listing.status)) {
    return fail(`A listing with status '${listing.status}' can no longer be edited`, 409);
  }

  const chain = await resolveCatalogChain(data);
  if (chain.error) return fail(chain.error, chain.status);
  const { category, subcategory } = chain;

  const settings = await getSettings(PlatformSettings, DEFAULT_SETTINGS);

  const resolved = resolveModel(data, category);
  if (resolved.error) return fail(resolved.error, 422);
  const { decision } = resolved;

  if (data.submit) {
    const contactBlocker = await contactVerificationBlocker(listing.owner);
    if (contactBlocker) return fail(contactBlocker, 403);
    const blocker = submitBlocker(data, category, { subcategory, model: decision.model });
    if (blocker) return fail(blocker, 422);
  }

  // Model B above the automatic limits goes to a custom quote, never to an
  // invented amount. Anything else that cannot be priced is an input error.
  const quoteReason = quoteReasonFor(decision, category, data);
  if (data.submit && decision.model === LISTING_MODELS.B && !quoteReason) {
    const fee = feeQuote(category, data);
    if (!fee.ok) return fail(fee.error || "This listing could not be priced", 422);
  }

  // A quote stays attached only while the priced inputs are unchanged.
  const pricedInputsChanged =
    listing.price !== data.price ||
    listing.quantity !== data.quantity ||
    listing.durationMonths !== data.durationMonths ||
    listing.transactionType !== data.transactionType ||
    listing.category?.toString() !== category._id.toString();
  const keepQuoteState =
    ["quote_requested", "quote_approved"].includes(listing.paymentStatus) && !pricedInputsChanged;
  const previousPaymentStatus = listing.paymentStatus;

  // Debt only blocks opening a NEW exclusive listing, so it applies when this
  // edit is what turns the draft into a Model A submission.
  if (data.submit) {
    const debtBlocker = await modelABlockedByDebt(decision, listing.owner);
    if (debtBlocker) return fail(debtBlocker, 402);

    const agreementIssue = agreementBlocker(data.agreement, { model: decision.model });
    if (agreementIssue) return fail(agreementIssue, 422);
  }

  // Same stored shape as a listing created in one pass.
  listing.set(listingFieldsFrom(data, { category, subcategory, decision, settings }));

  if (!data.submit) {
    // Still a draft: keep it out of moderation and clear any stale rejection.
    listing.status = LISTING_STATUS.DRAFT;
    listing.rejectionReason = undefined;
    listing.paymentStatus = keepQuoteState ? previousPaymentStatus : "not_required";
    if (!keepQuoteState) listing.quoteRequest = null;
    await listing.save();

    await audit({
      actor: guard.session.sub,
      actorRole: guard.session.role,
      action: "listing.update_draft",
      targetType: "Listing",
      targetId: listing._id,
      meta: { model: decision.model },
    });

    return ok({ listing: await withCategorySlug(listing) });
  }

  listing.rejectionReason = undefined;

  const signer = await User.findById(listing.owner).select("email _id");
  await recordAgreement({
    listing,
    user: signer,
    agreement: data.agreement,
    category,
    session: guard.session,
    request: req,
  });

  if (decision.model === LISTING_MODELS.A) {
    listing.paymentStatus = "not_required";
    listing.quoteRequest = null;
    listing.status = LISTING_STATUS.PENDING_APPROVAL;
    await listing.save();
  } else if (quoteReason) {
    listing.status = LISTING_STATUS.DRAFT;
    await requestQuote({ listing, category, data, reason: quoteReason, actor: guard.session });
    return ok({ quoteRequested: true, reason: quoteReason, listingId: listing._id.toString() });
  } else {
    // Model B: the fee must settle before the listing reaches moderation.
    listing.paymentStatus = PAYMENT_STATUS.PENDING;
    listing.status = LISTING_STATUS.DRAFT;
    await listing.save();

    const checkout = await startListingFeeCheckout({ listing, userId: listing.owner });
    if (!checkout.ok) {
      // Leave it as an editable draft — the owner's work is not lost.
      listing.paymentStatus = "not_required";
      await listing.save();
      return fail("Checkout could not be started. Please try again later.", 502);
    }

    if (checkout.settled) {
      listing.paymentStatus = PAYMENT_STATUS.PAID;
      listing.status = LISTING_STATUS.PENDING_APPROVAL;
      await listing.save();
    } else {
      await audit({
        actor: guard.session.sub,
        actorRole: guard.session.role,
        action: "listing.checkout_started",
        targetType: "Listing",
        targetId: listing._id,
        meta: {
          model: decision.model,
          amount: listing.listingFee?.total,
          paymentId: checkout.payment._id.toString(),
        },
      });
      return ok({
        needsPayment: true,
        paymentId: checkout.payment._id.toString(),
        redirectUrl: checkout.redirectUrl,
        listingId: listing._id.toString(),
      });
    }
  }

  await audit({
    actor: guard.session.sub,
    actorRole: guard.session.role,
    action: "listing.submit",
    targetType: "Listing",
    targetId: listing._id,
    meta: { model: decision.model, status: listing.status, fromDraft: true },
  });

  return ok({ listing: await withCategorySlug(listing) });
}

// DELETE /api/listings/:id — discard a draft (or a rejected listing).
export async function DELETE(_req, { params }) {
  const guard = await requireAuth([...SELLER_ROLES, ROLES.ADMIN]);
  if (guard.error) return guard.error;

  await connectDB();
  const listing = await Listing.findById(params.id);
  if (!listing) return fail("Listing not found", 404);

  const isAdmin = guard.session.role === ROLES.ADMIN;
  if (!isAdmin && listing.owner.toString() !== guard.session.sub) {
    return fail("Forbidden: this listing belongs to another account", 403);
  }
  if (!EDITABLE_STATUSES.includes(listing.status)) {
    return fail(`Only a draft or rejected listing can be deleted (this one is '${listing.status}')`, 409);
  }

  await Listing.deleteOne({ _id: listing._id });

  await audit({
    actor: guard.session.sub,
    actorRole: guard.session.role,
    action: "listing.delete_draft",
    targetType: "Listing",
    targetId: listing._id,
    meta: { title: listing.title, status: listing.status },
  });

  return ok({ deleted: true });
}
