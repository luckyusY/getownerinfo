import mongoose from "mongoose";

const { Schema } = mongoose;

/**
 * A token-fee pack: a number of contact unlocks, for one group of listings,
 * valid for a period (src/data/tokenPacks.js). Created once per paid payment;
 * `used` only ever goes up, by one per unlock, under an atomic guard.
 */
const TokenPackSchema = new Schema(
  {
    user: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    group: { type: String, required: true },
    pack: { type: String, required: true }, // monthly | bimonthly
    credits: { type: Number, required: true },
    used: { type: Number, default: 0 },
    amountPaid: { type: Number, required: true },
    payment: { type: Schema.Types.ObjectId, ref: "Payment", required: true },
    startsAt: { type: Date, default: Date.now },
    expiresAt: { type: Date, required: true, index: true },
  },
  { timestamps: true }
);

// One pack per payment: the webhook and the buyer's own confirmation can both
// try to create it.
TokenPackSchema.index({ payment: 1 }, { unique: true });
TokenPackSchema.index({ user: 1, group: 1, expiresAt: -1 });

export default mongoose.models.TokenPack || mongoose.model("TokenPack", TokenPackSchema);
