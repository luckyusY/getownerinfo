// Shared listing-form rules used by both listing creation (POST /api/listings)
// and draft editing (PATCH /api/listings/:id).
//
// Everything that decides whether a listing is valid, which model it falls
// under, and what it costs lives here, so a draft that is edited and
// resubmitted is held to exactly the same rules as one created in one pass.

import { z } from "zod";
import Category from "@/models/Category";
import Subcategory from "@/models/Subcategory";
import User from "@/models/User";
import { modelAEligibility, modelBFee, PRICING_VERSION, scheduleKeyFor, STRUCTURES } from "./pricingPolicy.js";
import { LISTING_MODELS } from "./constants.js";
import { emailConfigured, smsConfigured } from "./notify.js";
import {
  DESCRIPTION_MAX_WORDS,
  MAX_EXCLUSIVITY_DAYS,
  descriptionMaxFor,
  fieldVisible,
  getListingForm,
  isEmail,
  isIntlPhone,
  wordCount,
} from "@/data/listingForms";
import { isValidRwandaLocation, missingFields, validExclusivityDays } from "./listingRules.js";

const mediaSchema = z.object({ url: z.string().url(), publicId: z.string() });
// Public attachments (manuals, job postings, certificates) keep their name and
// type so the listing page can label the link.
const documentSchema = z.object({
  url: z.string().url(),
  publicId: z.string(),
  name: z.string().trim().max(160).optional().default(""),
  resourceType: z.string().optional().default("raw"),
});
// Private assets (ownership proof) carry no usable URL — only an identifier.
const privateMediaSchema = z.object({
  url: z.string().optional().default(""),
  publicId: z.string(),
  resourceType: z.string().optional().default("image"),
});
// Every phone is written with its country code, such as +250 788 000 000.
const phoneField = z
  .string()
  .trim()
  .max(24)
  .refine((v) => !v || isIntlPhone(v), "Enter the phone number with its country code, such as +250 788 000 000")
  .optional();
const emailField = z
  .string()
  .trim()
  .max(160)
  .refine((v) => !v || isEmail(v), "Enter a valid email address")
  .optional();
// WhatsApp and second numbers may be foreign: the forms ask for any number
// "with country code".
const intlPhoneField = z
  .string()
  .trim()
  .max(24)
  .refine((v) => !v || /^\+?[0-9][0-9 ()-]{6,22}$/.test(v), "Enter the number with its country code, such as +250 788 000 000")
  .optional();
const shortText = z.string().trim().max(200).optional();
const longText = z.string().trim().max(2000).optional();

export const SUPPORTED_DURATIONS = [1, 2, 3, 6, 12];

/**
 * Keep only the attributes this category's form defines, coerced to the
 * field's type. Unknown keys, hidden fields and values outside a field's
 * options are dropped rather than stored, so a furniture listing can never
 * carry real-estate-only data.
 */
export function sanitizeAttributes(categorySlug, attributes = {}, { transactionType, subcategorySlug } = {}) {
  const form = getListingForm(categorySlug);
  const out = {};
  for (const field of form.fields) {
    if (!fieldVisible(field, { attributes, transactionType, subcategorySlug })) continue;
    const raw = attributes[field.key];
    if (raw == null || raw === "") continue;
    switch (field.type) {
      case "select":
        if (field.options.includes(String(raw))) out[field.key] = String(raw);
        break;
      case "yesno":
        if (raw === "Yes" || raw === "No") out[field.key] = raw;
        break;
      case "chips": {
        const picked = (Array.isArray(raw) ? raw : []).map(String).filter((v) => field.options.includes(v));
        if (picked.length) out[field.key] = [...new Set(picked)];
        break;
      }
      case "number": {
        const n = Number(raw);
        if (Number.isFinite(n) && n >= 0) out[field.key] = n;
        break;
      }
      case "date":
        if (/^\d{4}-\d{2}-\d{2}$/.test(String(raw))) out[field.key] = String(raw);
        break;
      default:
        out[field.key] = String(raw).trim().slice(0, field.type === "textarea" ? 2000 : 200);
    }
  }
  return out;
}

/**
 * Every form uses the Rwanda province → district → sector hierarchy plus a
 * famous place. Exact-address fields are kept only where the form asks for
 * them (UPI exists on real estate and appliances only).
 */
export function sanitizeLocation(categorySlug, location = {}) {
  const fields = new Set(getListingForm(categorySlug).contact);
  const area =
    location.famousPlace?.trim() ||
    (location.sector && location.district ? `${location.sector}, ${location.district}` : location.area);
  return {
    country: "Rwanda",
    province: location.province,
    district: location.district,
    sector: location.sector,
    famousPlace: location.famousPlace,
    area,
    ...(fields.has("upi") ? { upi: location.upi } : {}),
    street: location.street,
    houseNumber: location.houseNumber,
    mapsLink: location.mapsLink,
    ...(fields.has("yardAddress") ? { yardAddress: location.yardAddress } : {}),
    ...(fields.has("exactLocation") ? { exactLocation: location.exactLocation } : {}),
    ...(location.mapsPin ? { mapsPin: location.mapsPin } : {}),
  };
}

/** Keep only the contact fields this category's form unlocks. */
export function sanitizeContact(categorySlug, contact = {}) {
  const fields = new Set(getListingForm(categorySlug).contact);
  return Object.fromEntries(
    Object.entries(contact).filter(([key, value]) => fields.has(key) && value != null && value !== "")
  );
}

export const listingInputSchema = z.object({
  categorySlug: z.string(),
  subcategoryId: z.string().optional(),
  // For "Other" subcategories: the owner's own description of what it is.
  itemType: z.string().trim().max(120).optional(),
  transactionType: z.enum(["rent", "sale"]).default("sale"),
  ownerType: z.enum(["owner", "manager", "third_party"]).default("owner"),
  representative: z
    .object({ name: z.string().trim().max(120).optional(), phone: phoneField, email: emailField, relationship: z.string().optional() })
    .optional(),
  quantity: z.number().int().positive().max(10_000).default(1),
  // Asking price, or the monthly rent for rentals. Jobs are priced by
  // positions only, so their salary may be left out.
  price: z.number().nonnegative().default(0),
  // How the listing is offered; only a single asset (or a whole building
  // marketed as one) can take Model A.
  structure: z.enum(Object.keys(STRUCTURES)).default("single"),
  // Model A rentals: the expected contract length, for the fee estimate.
  contractMonths: z.number().int().min(1).max(120).optional(),
  durationMonths: z
    .number()
    .int()
    .refine((n) => SUPPORTED_DURATIONS.includes(n), "Choose a supported listing duration")
    .default(1),
  // Accepted from drafts saved under the earlier tiered pricing; ignored.
  feeTierIndex: z.number().int().min(0).max(10).optional(),
  // Model A: exclusivity period ("GetOwnerInfo rights") and its start date.
  exclusivityDays: z.number().int().min(1).max(MAX_EXCLUSIVITY_DAYS).optional(),
  exclusivityStart: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Choose a start date")
    .optional()
    .or(z.literal("").transform(() => undefined)),
  // Accepted from drafts saved under the earlier rent plans; ignored.
  commissionPlan: z.string().optional(),
  modelChoice: z.enum(["A", "B"]).optional(),
  location: z
    .object({
      country: z.string().optional().default("Rwanda"),
      province: z.string().optional(),
      district: z.string().optional(),
      sector: z.string().optional(),
      area: z.string().optional(),
      famousPlace: z.string().trim().max(120).optional(),
      upi: shortText,
      street: shortText,
      houseNumber: shortText,
      mapsLink: z.string().trim().max(500).optional(),
      yardAddress: shortText,
      exactLocation: shortText,
      // A map pin is optional metadata: drop an incomplete one rather than
      // failing an otherwise valid listing.
      mapsPin: z.preprocess(
        (v) =>
          v && typeof v === "object" && Number.isFinite(v.lat) && Number.isFinite(v.lng)
            ? v
            : undefined,
        z.object({ lat: z.number(), lng: z.number() }).optional()
      ),
    })
    .default({}),
  contact: z
    .object({
      ownerName: shortText,
      companyName: shortText,
      tin: z.string().trim().max(30).optional(),
      managerName: shortText,
      whatsapp: intlPhoneField,
      ownerPhone: phoneField,
      ownerEmail: emailField,
      ownerPhone2: intlPhoneField,
      keysManagerName: shortText,
      keysManagerPhone: phoneField,
      keysManagerEmail: emailField,
      thirdPartyContact: shortText,
      thirdPartyName: shortText,
      thirdPartyPhone: phoneField,
      thirdPartyEmail: emailField,
      driverName: shortText,
      driverPhone: phoneField,
      applicationMethod: longText,
      applicationLink: z.string().trim().max(500).optional(),
      recruiterIntro: longText,
      portfolioLinks: z.string().trim().max(1000).optional(),
      portfolioDescription: longText,
    })
    .default({}),
  title: z.string().trim().min(3).max(160),
  description: z.string().max(8000).optional(),
  attributes: z.record(z.any()).default({}),
  features: z.array(z.string()).default([]),
  images: z.array(mediaSchema).max(30).default([]),
  documents: z.array(documentSchema).max(5).default([]),
  // Portfolio files: revealed with the contact, after the token payment.
  portfolio: z.array(documentSchema).max(5).default([]),
  // "Notes / comments for admin": seen only by our team.
  adminNotes: z.string().trim().max(2000).optional(),
  ownershipProof: z.array(privateMediaSchema).default([]),
  // The signed agreement, required whenever submit is true (spec Part 22).
  agreement: z
    .object({
      accepted: z.boolean().default(false),
      signatoryName: z.string().trim().max(120).optional(),
      signature: z.string().trim().max(120).optional(),
    })
    .optional(),
  // submit=true -> pending_approval (or checkout); otherwise saved as draft
  submit: z.boolean().default(false),
});

export { isValidRwandaLocation, validExclusivityDays, missingFields };

/**
 * Submit-time checks. Drafts may be incomplete; a submission may not.
 * @returns {string|null} the first problem, or null when ready to submit.
 */
export function submitBlocker(data, category, { subcategory, model } = {}) {
  const form = getListingForm(category.slug);
  if (!subcategory) return `Choose a ${(form.subcategoryLabel || "subcategory").toLowerCase()} before submitting`;
  const missing = missingFields(data, category.slug, { subcategory, model });
  if (missing.length) return `Complete these before submitting: ${missing.join(", ")}`;
  if (data.images.length > form.media.maxImages) return `Upload at most ${form.media.maxImages} images`;
  if (data.documents.length > form.media.maxDocuments) return `Upload at most ${form.media.maxDocuments} documents`;
  if (data.portfolio.length > (form.media.maxPortfolio || 0)) return `Upload at most ${form.media.maxPortfolio || 0} portfolio files`;
  const maxWords = descriptionMaxFor(category.slug);
  if (wordCount(data.description) > maxWords) {
    return `Keep the description to ${maxWords} words or fewer`;
  }
  return null;
}

/** Required-field completion as a percentage, for the admin drafts view. */
export function completionPercent(listing, categorySlug, opts = {}) {
  const form = getListingForm(categorySlug);
  const total =
    10 +
    form.fields.filter((f) => f.required).length +
    (form.media.imagesRequired ? 1 : 0) +
    (form.media.documentsRequired ? 1 : 0);
  const missing = missingFields(listing, categorySlug, opts).length;
  return Math.max(0, Math.round(((total - missing) / total) * 100));
}

/**
 * Resolve the model for a listing from the approved pricing policy, honouring
 * the owner's choice only where the listing actually qualifies. Never trusts
 * the client's model, and never turns a Model A listing into a paid Model B
 * one without the owner choosing B explicitly.
 *
 * @returns {{ decision: object }|{ error: string }}
 */
export function resolveModel(data, category) {
  const eligibility = modelAEligibility({
    categorySlug: category.slug,
    transactionType: data.transactionType,
    price: data.price,
    quantity: data.quantity,
    structure: data.structure,
  });

  if (data.modelChoice === LISTING_MODELS.A && !eligibility.eligible) {
    return { error: `This listing does not qualify for Model A. ${eligibility.reason}` };
  }
  if (data.submit && eligibility.eligible && !data.modelChoice) {
    return { error: "Choose Model A or Model B before submitting" };
  }

  const model = eligibility.eligible && data.modelChoice ? data.modelChoice : eligibility.eligible ? LISTING_MODELS.A : LISTING_MODELS.B;
  return {
    decision: {
      model,
      eligibleForA: eligibility.eligible,
      reason: eligibility.reason,
    },
  };
}

/** Model B advertising fee from the approved policy (may be a custom-quote case). */
export function feeQuote(category, data) {
  return modelBFee({
    categorySlug: category.slug,
    transactionType: data.transactionType,
    price: data.price,
    quantity: data.quantity,
    months: data.durationMonths,
  });
}

/**
 * Why a Model B listing cannot be priced automatically, or null.
 * More than 20 units/positions, or a price above the upper reference.
 */
export function quoteReasonFor(decision, category, data) {
  if (decision.model !== LISTING_MODELS.B) return null;
  const fee = feeQuote(category, data);
  return fee.quote ? fee.quoteReason : null;
}

/** Model B listing-fee snapshot (with its calculation), or null for Model A or a quote. */
export function listingFeeFor(decision, category, data) {
  if (decision.model !== LISTING_MODELS.B) return null;
  const fee = feeQuote(category, data);
  if (!fee.ok) return null;
  return {
    total: fee.total,
    vatPortion: fee.vatPortion,
    discountRate: fee.discountRate,
    months: fee.months,
    baseMonthlyFee: fee.monthly,
    priceComponent: fee.priceComponent,
    quantityComponent: fee.quantityComponent,
    schedule: fee.schedule,
    pricingVersion: fee.pricingVersion,
  };
}

export function expiryFor(durationMonths) {
  return new Date(Date.now() + durationMonths * 30 * 24 * 3600 * 1000);
}

/** When a listing stops being live: its paid duration, or its exclusivity period. */
export function listingExpiry(decision, data) {
  if (decision.model === LISTING_MODELS.A && validExclusivityDays(data.exclusivityDays)) {
    const start = data.exclusivityStart ? new Date(`${data.exclusivityStart}T00:00:00Z`) : new Date();
    const from = Number.isNaN(start.getTime()) || start < new Date() ? new Date() : start;
    return new Date(from.getTime() + data.exclusivityDays * 24 * 3600 * 1000);
  }
  return expiryFor(data.durationMonths);
}

/**
 * The stored fields of a listing built from validated input, shared by
 * create (POST) and draft edit (PATCH) so both store exactly the same shape.
 */
export function listingFieldsFrom(data, { category, subcategory, decision, settings }) {
  const isA = decision.model === LISTING_MODELS.A;
  return {
    category: category._id,
    subcategory: data.subcategoryId || undefined,
    itemType: data.itemType,
    attributes: sanitizeAttributes(category.slug, data.attributes, {
      transactionType: data.transactionType,
      subcategorySlug: subcategory?.slug,
    }),
    transactionType: data.transactionType,
    ownerType: data.ownerType,
    representative: data.representative,
    quantity: data.quantity,
    price: data.price,
    location: sanitizeLocation(category.slug, data.location),
    contact: sanitizeContact(category.slug, data.contact),
    model: decision.model,
    eligibleForA: decision.eligibleForA,
    modelReason: decision.reason,
    durationMonths: data.durationMonths,
    structure: data.structure,
    contractMonths: isA && data.transactionType === "rent" ? data.contractMonths : undefined,
    pricingVersion: PRICING_VERSION,
    pricingSchedule: scheduleKeyFor(category.slug, data.transactionType),
    exclusivityDays: isA ? data.exclusivityDays : undefined,
    exclusivityStart: isA && data.exclusivityStart ? new Date(`${data.exclusivityStart}T00:00:00Z`) : undefined,
    expiresAt: listingExpiry(decision, data),
    title: data.title,
    description: data.description,
    features: data.features,
    images: data.images,
    documents: data.documents,
    portfolio: getListingForm(category.slug).media.portfolioLabel ? data.portfolio : [],
    adminNotes: data.adminNotes,
    ownershipProof: data.ownershipProof,
    listingFee: listingFeeFor(decision, category, data),
  };
}

/**
 * Resolve and validate the category -> subcategory -> itemType chain.
 * @returns {{ category, subcategory }|{ error: string, status: number }}
 */
export async function resolveCatalogChain(data) {
  const category = await Category.findOne({ slug: data.categorySlug });
  if (!category) return { error: "Unknown category", status: 404 };
  if (category.isActive === false) {
    return { error: `${category.name} is no longer offered. Choose another category, such as Vehicles & Motors.`, status: 422 };
  }
  if (!category.transactionTypes.includes(data.transactionType)) {
    return { error: `Category does not support transaction type "${data.transactionType}"`, status: 422 };
  }

  let subcategory = null;
  if (data.subcategoryId) {
    if (!/^[a-f\d]{24}$/i.test(data.subcategoryId)) {
      return { error: "Choose a valid subcategory for this category", status: 422 };
    }
    subcategory = await Subcategory.findOne({
      _id: data.subcategoryId,
      category: category._id,
      isActive: true,
    });
    if (!subcategory) return { error: "Choose a valid subcategory for this category", status: 422 };
    if (subcategory.transactionTypes?.length && !subcategory.transactionTypes.includes(data.transactionType)) {
      return { error: `"${subcategory.name}" is not offered ${data.transactionType === "rent" ? "for rent" : "for sale"}`, status: 422 };
    }
  }
  if (data.itemType && subcategory && subcategory.itemTypes?.length && !subcategory.itemTypes.includes(data.itemType)) {
    return { error: "Choose a valid item type for this subcategory", status: 422 };
  }

  return { category, subcategory };
}

/**
 * Owners with outstanding commission/penalty cannot open new exclusive
 * (Model A) listings until settled (spec Part 5 §5).
 * @returns {string|null} the blocking message, or null.
 */
export async function modelABlockedByDebt(decision, userId) {
  if (decision.model !== LISTING_MODELS.A) return null;
  const owner = await User.findById(userId).select("commissionDue penaltyBalance");
  const outstanding = (owner?.commissionDue || 0) + (owner?.penaltyBalance || 0);
  if (outstanding > 0) {
    return `You have ${outstanding} Rwf outstanding. Settle it before creating new exclusive (Model A) listings.`;
  }
  return null;
}

/**
 * Contact-channel gate (spec Part 12): a listing may not be submitted from an
 * account whose main contact details are unverified.
 *
 * A channel is only enforced once its codes can actually be delivered. Gating
 * on a channel with no provider behind it would make the gate impossible to
 * pass and would block every listing on the platform, so each one switches on
 * when its provider is configured:
 *   - email  -> RESEND_API_KEY
 *   - phone  -> SMS_PROVIDER (pindo | africastalking) with its credentials
 *
 * @returns {string|null} the blocking message, or null when the account is clear.
 */
export async function contactVerificationBlocker(userId) {
  const user = await User.findById(userId).select("emailVerifiedAt phoneVerifiedAt phone");
  if (!user) return "Account not found";

  if (emailConfigured() && !user.emailVerifiedAt) {
    return "Verify your email address before submitting a listing. You can do this from your profile.";
  }
  if (smsConfigured() && !user.phoneVerifiedAt) {
    return "Verify your phone number before submitting a listing. You can do this from your profile.";
  }
  return null;
}
