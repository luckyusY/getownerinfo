import mongoose from "mongoose";
import { LISTING_STATUS, LISTING_MODELS } from "@/lib/constants";

const { Schema } = mongoose;

const MediaSchema = new Schema(
  // `url` is empty for private (authenticated) assets such as ownership proof —
  // those are resolved to a short-lived signed URL by an admin-only route.
  { url: String, publicId: String, resourceType: { type: String, default: "image" } },
  { _id: false }
);

// GATED fields (revealed only after a valid TokenUnlock — Phase 4).
// Which of these a listing carries depends on its category's form
// (src/data/listingForms.js); all of them stay gated.
export const CONTACT_KEYS = [
  "ownerName",
  "companyName",
  "tin",
  "managerName",
  "whatsapp",
  "ownerPhone",
  "ownerPhone2",
  "ownerEmail",
  "keysManagerName",
  "keysManagerPhone",
  "keysManagerEmail",
  "thirdPartyContact",
  "thirdPartyName",
  "thirdPartyPhone",
  "thirdPartyEmail",
  "driverName",
  "driverPhone",
  "applicationMethod",
  "applicationLink",
  "recruiterIntro",
  "portfolioLinks",
  "portfolioDescription",
];

const ContactSchema = new Schema(
  Object.fromEntries(CONTACT_KEYS.map((key) => [key, String])),
  { _id: false }
);

/** Every gated contact field the listing actually has, as a plain object. */
export function contactOf(listing) {
  return Object.fromEntries(
    CONTACT_KEYS.map((key) => [key, listing.contact?.[key]]).filter(([, v]) => v != null && v !== "")
  );
}

const LocationSchema = new Schema(
  {
    country: { type: String, default: "Rwanda" },
    province: String,
    district: String,
    sector: String,
    area: String, // PUBLIC approximate area (e.g. "Kicukiro, Kigali")
    famousPlace: String,
    // --- gated exact location ---
    upi: String,
    street: String,
    houseNumber: String,
    // Google Maps pin or WhatsApp location link, as the owner pasted it.
    mapsLink: String,
    // Vehicles: where the vehicle is parked / viewed. Electronics: free-text exact location.
    yardAddress: String,
    exactLocation: String,
    mapsPin: { lat: Number, lng: Number },
  },
  { _id: false }
);

const ListingSchema = new Schema(
  {
    owner: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    assignedManager: { type: Schema.Types.ObjectId, ref: "User", default: null },

    category: { type: Schema.Types.ObjectId, ref: "Category", required: true },
    subcategory: { type: Schema.Types.ObjectId, ref: "Subcategory" },
    itemType: String,
    // Category-specific public form fields (e.g. real-estate room/amenity data).
    attributes: { type: Schema.Types.Mixed, default: () => ({}) },
    transactionType: { type: String, enum: ["rent", "sale"], default: "sale" },

    ownerType: {
      type: String,
      enum: ["owner", "manager", "third_party"],
      default: "owner",
    },
    representative: { name: String, phone: String, email: String, relationship: String },

    quantity: { type: Number, default: 1, min: 1 },
    price: { type: Number, required: true, min: 0 },
    location: { type: LocationSchema, default: () => ({}) },
    contact: { type: ContactSchema, default: () => ({}) },

    model: { type: String, enum: Object.values(LISTING_MODELS), required: true },
    eligibleForA: { type: Boolean, default: false },
    modelReason: String,

    durationMonths: { type: Number, default: 1 },
    // How the listing is offered: single | whole_building | multiple_units | reseller.
    structure: { type: String, default: "single" },
    // Model A rentals: expected contract length, for the Marketing Fee estimate.
    contractMonths: { type: Number, default: undefined },
    // The approved pricing policy this listing was priced under, kept so a
    // later policy change never re-prices a paid or signed listing.
    pricingVersion: { type: String, default: undefined },
    pricingSchedule: { type: String, default: undefined },
    // Model B above the automatic limits: the custom quote it is waiting on.
    quoteRequest: { type: Schema.Types.ObjectId, ref: "QuoteRequest", default: null },
    // Model B: the posting-fee option chosen on the form (where it is a choice).
    feeTierIndex: { type: Number, default: undefined },
    // Model A: exclusivity period granted to getownerinfo, and when it starts.
    exclusivityDays: { type: Number, default: undefined },
    exclusivityStart: { type: Date, default: undefined },
    // Model A real-estate rentals: "one_time" | "ongoing" commission.
    commissionPlan: { type: String, default: undefined },
    expiresAt: { type: Date, index: true },
    // Set once the "expiring soon" warning has been sent, so the daily job
    // doesn't re-notify the owner every run.
    expiryWarnedAt: { type: Date, default: null },

    title: { type: String, required: true },
    description: String,
    features: { type: [String], default: [] },
    images: { type: [MediaSchema], default: [] },
    // Public attachments: manuals, floor plans, job postings, certificates.
    documents: {
      type: [new Schema({ url: String, publicId: String, name: String, resourceType: String }, { _id: false })],
      default: [],
    },
    // Portfolio files (business, services, others, Made in Rwanda): gated
    // like the contact, shown only after the token payment.
    portfolio: {
      type: [new Schema({ url: String, publicId: String, name: String, resourceType: String }, { _id: false })],
      default: [],
    },
    // "Notes / comments for admin" from the form. Never shown to buyers.
    adminNotes: { type: String, default: "" },
    ownershipProof: { type: [MediaSchema], default: [] }, // admin-only

    // Pricing snapshot for Model B paid listings
    listingFee: {
      total: Number,
      vatPortion: Number,
      discountRate: Number,
      months: Number,
      baseMonthlyFee: Number,
      tierLabel: String,
      priceComponent: Number,
      quantityComponent: Number,
      schedule: String,
      pricingVersion: String,
      // Set when the amount is an administrator-approved custom quote.
      quoteRequest: { type: Schema.Types.ObjectId, ref: "QuoteRequest" },
    },
    paymentStatus: {
      type: String,
      enum: ["not_required", "pending", "paid", "quote_requested", "quote_approved"],
      default: "not_required",
    },

    status: {
      type: String,
      enum: Object.values(LISTING_STATUS),
      default: LISTING_STATUS.DRAFT,
      index: true,
    },
    rejectionReason: String,

    // Set when a buyer first unlocks contact (spec: "marked under negotiation").
    // Kept as a flag so the listing stays browsable by other buyers.
    underNegotiation: { type: Boolean, default: false },
    firstUnlockAt: { type: Date, default: null },
    unlockCount: { type: Number, default: 0 },
    // Detail-page views by anyone other than the listing's own owner.
    viewCount: { type: Number, default: 0 },

    // Deal outcome (Model A) — populated in Phase 5
    dealOutcome: { type: String, default: null }, // sold | rented | not_concluded
    finalAmount: { type: Number, default: null },
    dealCompletedAt: { type: Date, default: null },

    // Anti-cheating: flagged when an outcome looks suspicious (e.g. "not concluded"
    // despite contact unlocks). Reviewed by admin; penalties handled in Phase 7.
    reviewFlag: { type: Boolean, default: false },
    reviewReason: { type: String, default: null },
  },
  { timestamps: true }
);

ListingSchema.index({ status: 1, category: 1 });

// Public browse and the "similar listings" block both filter on status and
// sort by createdAt. With only the single-field status index, that sort was
// done in memory over every active listing.
ListingSchema.index({ status: 1, createdAt: -1 });

// Managers see the listings assigned to them, which the dashboard layout, the
// manager page, /api/listings/mine and /api/conversations/mine all filter on.
ListingSchema.index({ assignedManager: 1 });

// PUBLIC view: no contact, no exact location, no ownership proof.
ListingSchema.methods.toPublicJSON = function () {
  return {
    id: this._id.toString(),
    title: this.title,
    description: this.description,
    features: this.features,
    images: this.images.map((m) => m.url),
    documents: (this.documents || []).map((d) => ({ url: d.url, name: d.name || "Attachment" })),
    category: this.category?.toString?.() || this.category,
    subcategory: this.subcategory?.toString?.() || this.subcategory,
    itemType: this.itemType,
    transactionType: this.transactionType,
    price: this.price,
    quantity: this.quantity,
    model: this.model,
    status: this.status,
    location: {
      area: this.location?.area || null,
      country: this.location?.country || "Rwanda",
      province: this.location?.province,
      district: this.location?.district,
      sector: this.location?.sector,
      famousPlace: this.location?.famousPlace,
    }, // approximate only; street, UPI, house number and map pin remain gated
    attributes: this.attributes || {},
    contactLocked: true,
    createdAt: this.createdAt,
  };
};

// FULL view: includes gated contact + exact location. For owner/admin/manager,
// or a buyer who has unlocked (Phase 4). Ownership proof only when includeProof.
ListingSchema.methods.toFullJSON = function ({ includeProof = false } = {}) {
  const pub = this.toPublicJSON();
  return {
    ...pub,
    contactLocked: false,
    contact: contactOf(this),
    location: {
      country: this.location?.country || "Rwanda",
      province: this.location?.province,
      district: this.location?.district,
      sector: this.location?.sector,
      area: this.location?.area || null,
      famousPlace: this.location?.famousPlace,
      upi: this.location?.upi,
      street: this.location?.street,
      houseNumber: this.location?.houseNumber,
      mapsLink: this.location?.mapsLink,
      yardAddress: this.location?.yardAddress,
      exactLocation: this.location?.exactLocation,
      // Only a pin with real coordinates; an empty subdocument would be echoed
      // straight back on an edit and fail validation.
      mapsPin:
        Number.isFinite(this.location?.mapsPin?.lat) && Number.isFinite(this.location?.mapsPin?.lng)
          ? { lat: this.location.mapsPin.lat, lng: this.location.mapsPin.lng }
          : undefined,
    },
    portfolio: (this.portfolio || []).map((d) => ({ url: d.url, name: d.name || "Portfolio file" })),
    ownerType: this.ownerType,
    representative: this.representative,
    durationMonths: this.durationMonths,
    structure: this.structure,
    contractMonths: this.contractMonths,
    pricingVersion: this.pricingVersion,
    quoteRequest: this.quoteRequest?.toString?.() || null,
    feeTierIndex: this.feeTierIndex,
    exclusivityDays: this.exclusivityDays,
    exclusivityStart: this.exclusivityStart,
    commissionPlan: this.commissionPlan,
    expiresAt: this.expiresAt,
    listingFee: this.listingFee,
    paymentStatus: this.paymentStatus,
    // Needed by the owner dashboard so a rejected listing can be fixed.
    rejectionReason: this.rejectionReason,
    unlockCount: this.unlockCount,
    viewCount: this.viewCount,
    underNegotiation: this.underNegotiation,
    dealOutcome: this.dealOutcome,
    finalAmount: this.finalAmount,
    reviewFlag: this.reviewFlag,
    reviewReason: this.reviewReason,
    // Proof assets are private: hand back identifiers, not URLs. Admin UI trades
    // these for a short-lived signed URL via /api/admin/media/signed.
    ...(includeProof
      ? {
          adminNotes: this.adminNotes || "",
          ownershipProof: this.ownershipProof.map((m) => ({
            publicId: m.publicId,
            resourceType: m.resourceType || "image",
          })),
        }
      : {}),
  };
};

export default mongoose.models.Listing || mongoose.model("Listing", ListingSchema);
