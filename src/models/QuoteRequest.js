import mongoose from "mongoose";

const { Schema } = mongoose;

/**
 * A custom quote for a Model B listing the published schedule cannot price
 * automatically: more than 20 units/positions, or a price above the upper
 * reference. No amount is ever charged until an administrator approves one;
 * the owner then pays that exact amount through the normal checkout.
 */
export const QUOTE_STATUS = {
  PENDING: "pending",
  APPROVED: "approved",
  DECLINED: "declined",
  PAID: "paid",
};

const QuoteRequestSchema = new Schema(
  {
    listing: { type: Schema.Types.ObjectId, ref: "Listing", required: true, index: true },
    owner: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    // The inputs exactly as priced, so the admin quotes what the owner saw.
    inputs: {
      categorySlug: String,
      transactionType: String,
      price: Number,
      quantity: Number,
      months: Number,
      structure: String,
    },
    schedule: String,
    pricingVersion: String,
    reason: { type: String, required: true },
    status: { type: String, enum: Object.values(QUOTE_STATUS), default: QUOTE_STATUS.PENDING, index: true },

    approvedAmount: { type: Number, default: null }, // RWF, VAT inclusive
    adminNote: { type: String, default: "" },
    decidedBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
    decidedAt: { type: Date, default: null },
    expiresAt: { type: Date, default: null },
    payment: { type: Schema.Types.ObjectId, ref: "Payment", default: null },
  },
  { timestamps: true }
);

export default mongoose.models.QuoteRequest || mongoose.model("QuoteRequest", QuoteRequestSchema);
