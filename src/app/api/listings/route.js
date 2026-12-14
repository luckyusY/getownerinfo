import { connectDB } from "@/lib/db";
import Listing from "@/models/Listing";
import Category from "@/models/Category";
import Subcategory from "@/models/Subcategory";
import { browseFilterFields } from "@/data/listingForms";
import PlatformSettings, { getSettings } from "@/models/PlatformSettings";
import { DEFAULT_SETTINGS } from "@/data/catalog";
import { escapeRegex, publicListingFilter, verifiedOwnerIds } from "@/lib/listingQuery";
import { audit } from "@/models/AuditLog";
import { ok, fail, requireAuth } from "@/lib/api";
import { SELLER_ROLES, LISTING_STATUS, LISTING_MODELS, PAYMENT_STATUS } from "@/lib/constants";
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
import { findDuplicateListing } from "@/lib/fraudService";
import User from "@/models/User";
import { dispatch } from "@/lib/notificationService";

// POST /api/listings — create a listing (draft or submit for approval).
export async function POST(req) {
  // Staff review and moderate listings; sellers create their own listings.
  const guard = await requireAuth(SELLER_ROLES);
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
  const chain = await resolveCatalogChain(data);
  if (chain.error) return fail(chain.error, chain.status);
  const { category, subcategory } = chain;

  const settings = await getSettings(PlatformSettings, DEFAULT_SETTINGS);

  // Determine model server-side (never trust the client).
  const resolved = resolveModel(data, category);
  if (resolved.error) return fail(resolved.error, 422);
  const { decision } = resolved;

  if (data.submit) {
    const contactBlocker = await contactVerificationBlocker(guard.session.sub);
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

  const debtBlocker = await modelABlockedByDebt(decision, guard.session.sub);
  if (debtBlocker) return fail(debtBlocker, 402);

  // Duplicate detection (spec Part 24): the same owner re-posting the same
  // item inflates the catalogue and splits buyer interest across copies.
  if (data.submit) {
    const duplicate = await findDuplicateListing({
      ownerId: guard.session.sub,
      categoryId: category._id,
      title: data.title,
      price: data.price,
      settings,
    });
    if (duplicate) {
      return fail(
        `You already have a live listing that looks like this one ("${duplicate.title}"). ` +
          "Update that listing instead of posting it again.",
        409
      );
    }
  }

  if (data.submit) {
    const agreementIssue = agreementBlocker(data.agreement, { model: decision.model });
    if (agreementIssue) return fail(agreementIssue, 422);
  }

  const fields = listingFieldsFrom(data, { category, subcategory, decision, settings });
  const listingFee = fields.listingFee;
  // Model B requires payment before activation.
  const paymentStatus =
    decision.model === LISTING_MODELS.B && data.submit
      ? quoteReason
        ? "quote_requested"
        : PAYMENT_STATUS.PENDING
      : "not_required";

  // A paid-listing submission must not enter moderation until the listing fee
  // settles. The checkout handler below advances it after provider confirmation.
  const status =
    data.submit && decision.model === LISTING_MODELS.A
      ? LISTING_STATUS.PENDING_APPROVAL
      : LISTING_STATUS.DRAFT;

  const listing = await Listing.create({
    owner: guard.session.sub,
    ...fields,
    paymentStatus,
    status,
  });

  if (data.submit) {
    const signer = await User.findById(guard.session.sub).select("email _id");
    await recordAgreement({
      listing,
      user: signer,
      agreement: data.agreement,
      category,
      session: guard.session,
      request: req,
    });
  }

  if (data.submit && quoteReason) {
    await requestQuote({ listing, category, data, reason: quoteReason, actor: guard.session });
    return ok({ quoteRequested: true, reason: quoteReason, listingId: listing._id.toString() }, 201);
  }

  if (data.submit && decision.model === LISTING_MODELS.B) {
    const checkout = await startListingFeeCheckout({ listing, userId: guard.session.sub });
    if (!checkout.ok) {
      // Nothing was charged and the listing never reached moderation — drop it
      // rather than leaving an orphan the owner cannot act on.
      await Listing.deleteOne({ _id: listing._id });
      return fail("Checkout could not be started. Please try again later.", 502);
    }

    if (checkout.settled) {
      await listing.populate("category");
      listing.paymentStatus = PAYMENT_STATUS.PAID;
      listing.status = LISTING_STATUS.PENDING_APPROVAL;
    } else {
      await audit({
        actor: guard.session.sub,
        actorRole: guard.session.role,
        action: "listing.checkout_started",
        targetType: "Listing",
        targetId: listing._id,
        meta: {
          model: decision.model,
          amount: listingFee.total,
          paymentId: checkout.payment._id.toString(),
        },
      });
      return ok(
        {
          needsPayment: true,
          paymentId: checkout.payment._id.toString(),
          redirectUrl: checkout.redirectUrl,
          listingId: listing._id.toString(),
        },
        201
      );
    }
  }

  if (data.submit && listing.status === LISTING_STATUS.PENDING_APPROVAL) {
    await dispatch("listing_submitted", { userId: listing.owner, data: { listing } });
  }

  await audit({
    actor: guard.session.sub,
    actorRole: guard.session.role,
    action: data.submit ? "listing.submit" : "listing.create_draft",
    targetType: "Listing",
    targetId: listing._id,
    meta: { model: decision.model, status: listing.status },
  });

  return ok({ listing: listing.toFullJSON({ includeProof: true }) }, 201);
}

// GET /api/listings — public browse of ACTIVE listings (masked). Supports
// ?category=slug & ?model=A|B & ?q=text
export async function GET(req) {
  await connectDB();
  const { searchParams } = new URL(req.url);

  const query = publicListingFilter();
  const categorySlug = searchParams.get("category");
  if (categorySlug) {
    const cat = await Category.findOne({ slug: categorySlug });
    if (cat) query.category = cat._id;
    else return ok({ listings: [] });

    // Category filters: a subcategory, then ?f.<field>=<value> for the form's
    // choice fields. Values outside a field's options are ignored rather than
    // trusted into the query.
    const type = searchParams.get("type");
    if (type === "rent" || type === "sale") query.transactionType = type;
    const subSlug = searchParams.get("sub");
    let sub = null;
    if (subSlug) {
      sub = await Subcategory.findOne({ category: cat._id, slug: subSlug }).select("_id slug").lean();
      if (!sub) return ok({ listings: [] });
      query.subcategory = sub._id;
    }
    for (const field of browseFilterFields(cat.slug, { transactionType: query.transactionType, subcategorySlug: sub?.slug })) {
      const value = searchParams.get(`f.${field.key}`);
      const options = field.type === "yesno" ? ["Yes", "No"] : field.options;
      if (value && options.includes(value)) query[`attributes.${field.key}`] = value;
    }
  }
  const model = searchParams.get("model");
  if (model === "A" || model === "B") query.model = model;
  // Capped: these become unanchored regex scans, and nothing a person types
  // into a search box is longer than this.
  const location = searchParams.get("location")?.trim().slice(0, 80);
  if (location) query["location.area"] = { $regex: escapeRegex(location), $options: "i" };
  const q = searchParams.get("q")?.trim().slice(0, 80);
  if (q) {
    const rx = { $regex: escapeRegex(q), $options: "i" };
    query.$or = [{ title: rx }, { itemType: rx }, { "location.area": rx }, { description: rx }];
  }

  const listings = await Listing.find(query).sort({ createdAt: -1 }).limit(60);
  // The grid is where the buyer chooses what to click, so whether the owner
  // passed identity verification belongs on the card, not only on the page
  // they reach afterwards. One query for the whole page of results.
  const verified = await verifiedOwnerIds(listings, User);
  return ok({
    listings: listings.map((l) => ({
      ...l.toPublicJSON(),
      ownerVerified: verified.has(l.owner?.toString()),
    })),
  });
}
