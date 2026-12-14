// Custom quotes: Model B listings the published schedule cannot price
// automatically (more than 20 units/positions, or a price above the upper
// reference). The owner submits, an administrator sets the amount, and only
// then can the owner pay — no amount is ever invented by the system.

import QuoteRequest, { QUOTE_STATUS } from "@/models/QuoteRequest";
import User from "@/models/User";
import { notifyUser } from "@/models/Notification";
import { audit } from "@/models/AuditLog";
import { ROLES } from "@/lib/constants";
import { PRICING_VERSION, scheduleKeyFor } from "@/lib/pricingPolicy";

/** Open (or reuse) the quote request for a listing and tell the admins. */
export async function requestQuote({ listing, category, data, reason, actor }) {
  // One open request per listing: resubmitting updates it rather than piling up.
  let quote = await QuoteRequest.findOne({ listing: listing._id, status: QUOTE_STATUS.PENDING });
  const fields = {
    listing: listing._id,
    owner: listing.owner,
    inputs: {
      categorySlug: category.slug,
      transactionType: data.transactionType,
      price: data.price,
      quantity: data.quantity,
      months: data.durationMonths,
      structure: data.structure,
    },
    schedule: scheduleKeyFor(category.slug, data.transactionType),
    pricingVersion: PRICING_VERSION,
    reason,
  };
  if (quote) {
    quote.set(fields);
    await quote.save();
  } else {
    quote = await QuoteRequest.create(fields);
  }

  listing.quoteRequest = quote._id;
  listing.paymentStatus = "quote_requested";
  await listing.save();

  const admins = await User.find({ role: ROLES.ADMIN }).select("_id").lean();
  await Promise.all(
    admins.map((a) =>
      notifyUser({
        user: a._id,
        type: "quote_requested",
        title: "Custom quote requested",
        body: `“${listing.title}”: ${reason}`,
        link: "/dashboard/admin/quotes",
      })
    )
  );
  await notifyUser({
    user: listing.owner,
    type: "quote_requested",
    title: "Custom quote requested",
    body: `We will review “${listing.title}” and send you a price. Nothing is charged until you accept it.`,
    link: "/dashboard/listings",
  });
  await audit({
    actor: actor?.sub || listing.owner,
    actorRole: actor?.role,
    action: "quote.request",
    targetType: "QuoteRequest",
    targetId: quote._id,
    meta: { listingId: listing._id.toString(), reason },
  });
  return quote;
}
