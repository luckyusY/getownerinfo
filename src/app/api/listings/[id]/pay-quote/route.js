import { connectDB } from "@/lib/db";
import Listing from "@/models/Listing";
import QuoteRequest, { QUOTE_STATUS } from "@/models/QuoteRequest";
import { startListingFeeCheckout } from "@/lib/listingCheckout";
import { audit } from "@/models/AuditLog";
import { ok, fail, requireAuth } from "@/lib/api";
import { LISTING_STATUS, PAYMENT_STATUS, ROLES, SELLER_ROLES } from "@/lib/constants";

// POST /api/listings/:id/pay-quote — pay an administrator-approved custom quote
// through the hosted AfriPay checkout. The amount comes from the approved
// quote on the server, never from the browser.
export async function POST(_req, { params }) {
  const guard = await requireAuth([...SELLER_ROLES, ROLES.ADMIN]);
  if (guard.error) return guard.error;
  if (!/^[a-f\d]{24}$/i.test(params.id)) return fail("Listing not found", 404);

  await connectDB();
  const listing = await Listing.findById(params.id);
  if (!listing) return fail("Listing not found", 404);
  if (listing.owner.toString() !== guard.session.sub && guard.session.role !== ROLES.ADMIN) {
    return fail("Forbidden: this listing belongs to another account", 403);
  }
  if (listing.paymentStatus !== "quote_approved" || !listing.quoteRequest) {
    return fail("This listing has no approved quote to pay", 409);
  }
  const quote = await QuoteRequest.findById(listing.quoteRequest);
  if (!quote || quote.status !== QUOTE_STATUS.APPROVED) return fail("This quote is no longer open", 409);
  if (quote.expiresAt && quote.expiresAt < new Date()) {
    return fail("This quote has expired. Submit the listing again to request a new one.", 410);
  }
  if (listing.listingFee?.total !== quote.approvedAmount) {
    return fail("The quote and listing fee do not match. Contact support.", 409);
  }

  listing.paymentStatus = PAYMENT_STATUS.PENDING;
  listing.status = LISTING_STATUS.DRAFT;
  await listing.save();

  const checkout = await startListingFeeCheckout({ listing, userId: listing.owner });
  if (!checkout.ok) {
    listing.paymentStatus = "quote_approved";
    await listing.save();
    return fail("Checkout could not be started. Please try again later.", 502);
  }
  quote.payment = checkout.payment._id;
  await quote.save();

  await audit({
    actor: guard.session.sub,
    actorRole: guard.session.role,
    action: "quote.checkout_started",
    targetType: "QuoteRequest",
    targetId: quote._id,
    meta: { listingId: listing._id.toString(), amount: quote.approvedAmount, paymentId: checkout.payment._id.toString() },
  });

  if (checkout.settled) {
    quote.status = QUOTE_STATUS.PAID;
    await quote.save();
    return ok({ paid: true });
  }
  return ok({ needsPayment: true, redirectUrl: checkout.redirectUrl, paymentId: checkout.payment._id.toString() });
}
