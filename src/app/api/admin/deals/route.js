import { connectDB } from "@/lib/db";
import Commission from "@/models/Commission";
import Listing from "@/models/Listing";
import User from "@/models/User";
import { ok, requireAuth } from "@/lib/api";
import { ROLES } from "@/lib/constants";

export const dynamic = "force-dynamic";

// GET /api/admin/deals — Model A deals reported by owners; ones awaiting
// verification first.
export async function GET() {
  const guard = await requireAuth([ROLES.ADMIN]);
  if (guard.error) return guard.error;
  await connectDB();
  const deals = await Commission.find({})
    .sort({ createdAt: -1 })
    .limit(200)
    .populate({ path: "listing", model: Listing, select: "title price transactionType contractMonths category" })
    .populate({ path: "owner", model: User, select: "name email phone" })
    .lean();
  const order = { pending_verification: 0, invoiced: 1, overdue: 2 };
  deals.sort((a, b) => (order[a.status] ?? 9) - (order[b.status] ?? 9));
  return ok({
    deals: deals.map((d) => ({
      id: d._id.toString(),
      status: d.status,
      dealOutcome: d.dealOutcome,
      finalAmount: d.finalAmount,
      contractMonths: d.contractMonths,
      total: d.total,
      effectiveRate: d.effectiveRate ?? d.commissionPercent,
      proof: (d.proof || []).map((p) => ({ publicId: p.publicId, resourceType: p.resourceType || "image" })),
      adminNote: d.adminNote,
      createdAt: d.createdAt,
      listing: d.listing
        ? { id: d.listing._id.toString(), title: d.listing.title, askingPrice: d.listing.price, transactionType: d.listing.transactionType }
        : null,
      owner: d.owner ? { name: d.owner.name, email: d.owner.email, phone: d.owner.phone } : null,
    })),
  });
}
