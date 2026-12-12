import { z } from "zod";
import { connectDB } from "@/lib/db";
import Listing from "@/models/Listing";
import Category from "@/models/Category";
import User from "@/models/User";
import Payment from "@/models/Payment";
import TokenUnlock from "@/models/TokenUnlock";
import PlatformSettings, { getSettings } from "@/models/PlatformSettings";
import { DEFAULT_SETTINGS } from "@/data/catalog";
import { safeInitiate } from "@/lib/payments";
import { finalizeUnlock, buildRevealedContact, activePackFor, unlockWithPack } from "@/lib/unlockService";
import TokenPack from "@/models/TokenPack";
import { PACK_OPTIONS, packOffersFor, tokenGroupFor } from "@/data/tokenPacks";
import { notify, generateOtp, hashOtp, emailConfigured } from "@/lib/notify";
import { ok, fail, requireAuth } from "@/lib/api";
import { enforceRateLimit } from "@/lib/rateLimit";
import { audit } from "@/models/AuditLog";
import {
  ROLES,
  LISTING_STATUS,
  PAYMENT_TYPES,
  PAYMENT_STATUS,
  VAT_RATE,
  SELLER_ROLES,
} from "@/lib/constants";

// Which pack to buy when the buyer has no credits left for this kind of listing.
const schema = z.object({ pack: z.enum(Object.keys(PACK_OPTIONS)).optional() });

// POST /api/listings/:id/unlock — begin (and possibly complete) a token unlock.
export async function POST(req, { params }) {
  const guard = await requireAuth([ROLES.BUYER, ...SELLER_ROLES, ROLES.ADMIN]);
  if (guard.error) return guard.error;

  // Per-account throttle on top of the daily unlock cap below — this one also
  // covers repeated OTP restarts, which the daily cap does not see.
  const limited = await enforceRateLimit(req, {
    name: "unlock",
    limit: 15,
    windowMs: 10 * 60 * 1000,
    identifier: guard.session.sub,
  });
  if (limited) return limited;

  let body = {};
  try {
    body = await req.json();
  } catch {
    /* no pack chosen yet */
  }
  const parsedBody = schema.safeParse({ pack: body?.pack ?? undefined });
  if (!parsedBody.success) return fail("Choose a token pack", 422);
  const { pack: packKey } = parsedBody.data;
  if (!/^[a-f\d]{24}$/i.test(params.id)) return fail("Listing not found", 404);

  await connectDB();
  const listing = await Listing.findById(params.id);
  if (!listing) return fail("Listing not found", 404);
  if (listing.status !== LISTING_STATUS.ACTIVE) return fail("Listing is not available", 409);
  // The expiry cron runs once a day. Until it does, a lapsed listing still says
  // ACTIVE — and nobody should pay to unlock one the owner has stopped paying for.
  if (listing.expiresAt && listing.expiresAt < new Date()) {
    return fail("Listing is not available", 409);
  }
  if (listing.owner.toString() === guard.session.sub) {
    return fail("You cannot unlock your own listing", 400);
  }

  const user = await User.findById(guard.session.sub);

  // Already unlocked? Return the revealed data (idempotent, no new charge).
  const existing = await TokenUnlock.findOne({ user: user._id, listing: listing._id });
  if (existing) {
    return ok({
      alreadyUnlocked: true,
      unlockId: existing._id.toString(),
      ...buildRevealedContact(listing, existing.watermark),
    });
  }

  const settings = await getSettings(PlatformSettings, DEFAULT_SETTINGS);

  // Anti-abuse: daily unlock cap per user.
  const since = new Date(Date.now() - 24 * 3600 * 1000);
  const todayCount = await TokenUnlock.countDocuments({ user: user._id, at: { $gte: since } });
  if (todayCount >= (settings.tokenAccess?.maxUnlocksPerUserPerDay ?? 20)) {
    return fail("Daily unlock limit reached. Try again later.", 429);
  }

  const category = await Category.findById(listing.category).select("slug").lean();
  const group = tokenGroupFor(category?.slug, listing.transactionType);

  // Credits left in a pack for this kind of listing: spend one, no payment.
  const activePack = await activePackFor(user._id, group);
  if (activePack) {
    const unlock = await unlockWithPack({ pack: activePack, listing, user });
    if (unlock) {
      const fresh = await TokenPack.findById(activePack._id).lean();
      return ok({
        unlocked: true,
        unlockId: unlock._id.toString(),
        pack: { group, remaining: fresh.credits - fresh.used, expiresAt: fresh.expiresAt },
        ...buildRevealedContact(listing, unlock.watermark),
      });
    }
  }

  // No credits: the buyer chooses a pack first.
  const offers = packOffersFor(group);
  if (!packKey) {
    return ok({ needsPack: true, group, offers });
  }
  const offer = offers.find((o) => o.key === packKey);
  const amount = Number(offer?.amount);
  if (!Number.isFinite(amount) || amount <= 0) {
    return fail("Unlock is temporarily unavailable for this listing. Please try again shortly.", 503);
  }
  const tier = `${offer.groupLabel} · ${offer.label}`;

  // An OTP gate we cannot actually deliver would take the buyer's money and then
  // strand them at a code prompt. Refuse before initiating any payment.
  const otpRequired = settings.tokenAccess?.otpRequired ?? true;
  if (otpRequired && !emailConfigured() && process.env.NODE_ENV === "production") {
    console.error("unlock blocked: OTP required but no email provider configured");
    return fail("Unlock is temporarily unavailable. Please try again shortly.", 503);
  }

  const vatPortion = Math.round(amount - amount / (1 + (settings.vatRate ?? VAT_RATE)));

  // Create the payment record and initiate with the provider.
  const init = await safeInitiate({
    amount,
    currency: settings.currency || "Rwf",
    type: PAYMENT_TYPES.TOKEN_FEE,
    reference: `${listing._id.toString()}:${user._id.toString()}`,
    metadata: { listingId: listing._id.toString(), userId: user._id.toString(), pack: packKey, group },
  });
  if (!init.ok) {
    return fail("Payment could not be processed right now. Please try again later.", 502);
  }

  const payment = await Payment.create({
    user: user._id,
    listing: listing._id,
    type: PAYMENT_TYPES.TOKEN_FEE,
    amount,
    vatPortion,
    tier,
    meta: { pack: packKey, group, credits: offer.credits, days: offer.days },
    status: PAYMENT_STATUS.PENDING,
    provider: init.provider.name,
    providerRef: init.providerRef,
  });

  await audit({
    actor: user._id,
    actorRole: guard.session.role,
    action: "payment.initiate",
    targetType: "Payment",
    targetId: payment._id,
    meta: { type: "token_fee", amount, listingId: listing._id.toString(), pack: packKey, group },
  });

  // OTP gate (configurable). Generate, send, and require it on verify. Only the
  // HMAC is stored, so the raw code exists solely in the email.
  if (otpRequired) {
    const otp = generateOtp();
    payment.otp = hashOtp(otp);
    payment.otpExpiresAt = new Date(Date.now() + 10 * 60 * 1000);
    await payment.save();
    const sent = await notify({
      to: user.email,
      channel: "email",
      subject: "Your getownerinfo unlock code",
      message: `Your verification code is ${otp}. It expires in 10 minutes.`,
    });
    // A code that never left is a gate nobody can pass. Stop before the buyer
    // is sent to pay for an unlock they could not then confirm.
    if (!sent.ok) {
      payment.status = PAYMENT_STATUS.FAILED;
      await payment.save();
      return fail("We could not send your verification code. Please try again shortly.", 502);
    }
    return ok({
      needsOtp: true,
      paymentId: payment._id.toString(),
      amount,
      redirectUrl: init.redirectUrl,
      // Outside production only, surface the OTP so the flow is testable without
      // an email provider. This must never be keyed off payment mode.
      ...(process.env.NODE_ENV !== "production" ? { devOtp: otp } : {}),
    });
  }

  // No OTP: if the provider already settled (stub), finalize now.
  if (init.status === "paid") {
    await finalizeUnlock({ payment, listing, user });
    const unlock = await TokenUnlock.findOne({ user: user._id, listing: listing._id });
    return ok({
      unlocked: true,
      unlockId: unlock._id.toString(),
      ...buildRevealedContact(listing, unlock.watermark),
    });
  }

  return ok({ needsVerify: true, paymentId: payment._id.toString(), redirectUrl: init.redirectUrl });
}
