import Listing, { contactOf } from "@/models/Listing";
import TokenUnlock from "@/models/TokenUnlock";
import TokenPack from "@/models/TokenPack";
import { PACK_OPTIONS, TOKEN_GROUPS } from "@/data/tokenPacks";
import { audit } from "@/models/AuditLog";
import { notifyUser } from "@/models/Notification";
import { PAYMENT_STATUS } from "@/lib/constants";
import { dispatch } from "@/lib/notificationService";

// Fields a token unlock reveals (spec). National ID / ownership docs are NEVER here.
export const UNLOCKED_FIELDS = [
  "ownerName",
  "ownerPhone",
  "keysManagerName",
  "keysManagerPhone",
  "thirdPartyContact",
  "exactLocation",
];

/**
 * Finalize an unlock after a verified payment. Idempotent: if a TokenUnlock
 * already exists for (user, listing) it is returned without double-charging.
 */
export async function finalizeUnlock({ payment, listing, user }) {
  payment.status = PAYMENT_STATUS.PAID;
  await payment.save();

  // A pack purchase: the pack comes into being with this payment, and the
  // listing it was bought from is its first unlock.
  const packKey = payment.meta?.pack;
  if (packKey && PACK_OPTIONS[packKey]) {
    const option = PACK_OPTIONS[packKey];
    try {
      await TokenPack.create({
        user: user._id,
        group: payment.meta.group,
        pack: packKey,
        credits: option.credits,
        used: 1,
        amountPaid: payment.amount,
        payment: payment._id,
        expiresAt: new Date(Date.now() + option.days * 24 * 3600 * 1000),
      });
    } catch (err) {
      // Created already by the webhook or verify that got here first.
      if (err?.code !== 11000) throw err;
    }
  }

  return createUnlock({ payment, listing, user, amountPaid: payment.amount });
}

/** The user's pack for this group that still has credits, if any. */
export async function activePackFor(userId, group) {
  return TokenPack.findOne({
    user: userId,
    group,
    expiresAt: { $gt: new Date() },
    $expr: { $lt: ["$used", "$credits"] },
  }).sort({ expiresAt: 1 });
}

/**
 * Spend one credit of a pack on a listing. The credit is taken atomically, so
 * two unlocks at once cannot overdraw the pack; it is given back if this
 * listing turns out to be unlocked already.
 * @returns {Promise<object|null>} the unlock, or null when the pack ran out.
 */
export async function unlockWithPack({ pack, listing, user }) {
  const spent = await TokenPack.findOneAndUpdate(
    { _id: pack._id, expiresAt: { $gt: new Date() }, $expr: { $lt: ["$used", "$credits"] } },
    { $inc: { used: 1 } },
    { new: true }
  );
  if (!spent) return null;
  const before = await TokenUnlock.findOne({ user: user._id, listing: listing._id });
  if (before) {
    await TokenPack.updateOne({ _id: spent._id }, { $inc: { used: -1 } });
    return before;
  }
  const payment = { _id: spent.payment, tier: packTierLabel(spent), amount: 0 };
  return createUnlock({ payment, listing, user, amountPaid: 0, pack: spent });
}

/** "Real Estate – Buyers · 10 unlocks · 1 month", for receipts and history. */
export function packTierLabel(pack) {
  return `${TOKEN_GROUPS[pack.group]?.label || pack.group} · ${PACK_OPTIONS[pack.pack]?.label || pack.pack}`;
}

async function createUnlock({ payment, listing, user, amountPaid, pack = null }) {
  let unlock = await TokenUnlock.findOne({ user: user._id, listing: listing._id });
  if (!unlock) {
    const watermark = `${user.name} · ${user._id.toString().slice(-6)}`;
    try {
      unlock = await TokenUnlock.create({
        user: user._id,
        listing: listing._id,
        owner: listing.owner,
        payment: payment._id,
        tier: payment.tier,
        amountPaid,
        fieldsUnlocked: UNLOCKED_FIELDS,
        watermark,
      });
    } catch (err) {
      // The webhook and the buyer's own "I have paid" can land together. The
      // unique (user, listing) index lets exactly one of them create the
      // record; the other used to crash with a 500 on a payment that had in
      // fact succeeded. Whoever lost the race returns the winner's unlock and
      // skips the counters and notifications the winner already raised.
      if (err?.code !== 11000) throw err;
      return TokenUnlock.findOne({ user: user._id, listing: listing._id });
    }

    // Mark the listing as under negotiation (flag only — stays browsable).
    const update = { $inc: { unlockCount: 1 }, $set: { underNegotiation: true } };
    if (!listing.firstUnlockAt) update.$set.firstUnlockAt = new Date();
    await Listing.updateOne({ _id: listing._id }, update);

    await audit({
      actor: user._id,
      actorRole: "buyer",
      action: "listing.unlock",
      targetType: "Listing",
      targetId: listing._id,
      meta: { paymentId: payment._id.toString(), tier: payment.tier, amount: amountPaid, packId: pack?._id?.toString() || null },
    });

    await dispatch("unlock_received", {
      userId: listing.owner,
      data: { listing, buyerName: user.name },
    });
    // The buyer gets their own confirmation: they just paid for this. The
    // unlock id goes with it so the link lands on their contact sheet.
    await dispatch("unlock_confirmed", {
      userId: user._id,
      data: { listing, unlockId: unlock._id.toString() },
    });
    // A credit spent from a pack is not a payment; only a purchase gets a receipt.
    if (!pack) {
      await dispatch("payment_successful", {
        userId: user._id,
        data: { payment, what: `a token pack, unlocking “${listing.title}”` },
      });
    }
  }
  return unlock;
}

/** Build the revealed contact + exact location payload, stamped with a watermark. */
export function buildRevealedContact(listing, watermark) {
  return {
    watermark,
    contact: contactOf(listing),
    // The person listing on the owner's behalf, when it is not the owner.
    representative:
      listing.ownerType && listing.ownerType !== "owner" && listing.representative?.name
        ? {
            role: listing.ownerType === "manager" ? "Manager" : "Third party",
            name: listing.representative.name,
            phone: listing.representative.phone,
            email: listing.representative.email,
          }
        : null,
    portfolio: (listing.portfolio || []).map((d) => ({ url: d.url, name: d.name || "Portfolio file" })),
    exactLocation: {
      area: listing.location?.area,
      upi: listing.location?.upi,
      street: listing.location?.street,
      houseNumber: listing.location?.houseNumber,
      mapsLink: listing.location?.mapsLink,
      yardAddress: listing.location?.yardAddress,
      exactLocation: listing.location?.exactLocation,
      mapsPin: listing.location?.mapsPin,
    },
  };
}
