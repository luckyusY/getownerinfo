import { connectDB } from "@/lib/db";
import QuoteRequest from "@/models/QuoteRequest";
import Listing from "@/models/Listing";
import User from "@/models/User";
import { ok, requireAuth } from "@/lib/api";
import { ROLES } from "@/lib/constants";

export const dynamic = "force-dynamic";

// GET /api/admin/quotes — custom quote requests, open ones first.
export async function GET(req) {
  const guard = await requireAuth([ROLES.ADMIN]);
  if (guard.error) return guard.error;
  await connectDB();
  const status = new URL(req.url).searchParams.get("status");
  const filter = status ? { status } : {};
  const quotes = await QuoteRequest.find(filter)
    .sort({ status: 1, createdAt: -1 })
    .limit(200)
    .populate({ path: "listing", model: Listing, select: "title status" })
    .populate({ path: "owner", model: User, select: "name email phone" })
    .lean();
  return ok({
    quotes: quotes.map((q) => ({
      id: q._id.toString(),
      status: q.status,
      reason: q.reason,
      inputs: q.inputs,
      schedule: q.schedule,
      pricingVersion: q.pricingVersion,
      approvedAmount: q.approvedAmount,
      adminNote: q.adminNote,
      expiresAt: q.expiresAt,
      createdAt: q.createdAt,
      listing: q.listing ? { id: q.listing._id.toString(), title: q.listing.title, status: q.listing.status } : null,
      owner: q.owner ? { name: q.owner.name, email: q.owner.email, phone: q.owner.phone } : null,
    })),
  });
}
