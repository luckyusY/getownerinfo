import mongoose from "mongoose";

const { Schema } = mongoose;

// Model A commission invoice. Created automatically when an owner reports a
// completed (sold/rented) deal. Amount derived by the pricing engine from the
// final deal value and the category commission rate.
const CommissionSchema = new Schema(
  {
    listing: { type: Schema.Types.ObjectId, ref: "Listing", required: true, index: true },
    owner: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    dealOutcome: { type: String, enum: ["sold", "rented"], required: true },

    finalAmount: { type: Number, required: true }, // sale price, or monthly rent (Rwf)
    contractMonths: { type: Number, default: null }, // rentals: full signed contract
    effectiveRate: { type: Number, default: null },
    pricingVersion: { type: String, default: null },
    // Signed sale or rental documents, private (admin-only) like ownership proof.
    proof: { type: [{ publicId: String, resourceType: String, _id: false }], default: [] },
    verifiedBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
    verifiedAt: { type: Date, default: null },
    adminNote: { type: String, default: "" },
    commissionPercent: { type: Number, required: true },
    total: { type: Number, required: true }, // commission due, VAT-inclusive
    vatPortion: { type: Number, default: 0 },

    status: {
      type: String,
      // pending_verification: reported by the owner, not yet a charge.
      // An administrator checks the final value and the signed contract
      // before it becomes an invoice; unverified claims are never billed.
      enum: ["pending_verification", "invoiced", "overdue", "paid", "waived", "rejected"],
      default: "pending_verification",
      index: true,
    },
    dueDate: { type: Date },
    // Set once the overdue penalty has been raised, so the daily sweep never
    // penalises the same invoice twice.
    penaltyApplied: { type: Boolean, default: false },
    payment: { type: Schema.Types.ObjectId, ref: "Payment", default: null },
    paidAt: { type: Date, default: null },
  },
  { timestamps: true }
);

export default mongoose.models.Commission ||
  mongoose.model("Commission", CommissionSchema);
