import { redirect } from "next/navigation";
import { connectDB } from "@/lib/db";
import User from "@/models/User";
import Listing from "@/models/Listing";
import Favorite from "@/models/Favorite";
import TokenUnlock from "@/models/TokenUnlock";
import SeekerRequest from "@/models/SeekerRequest";
import Conversation from "@/models/Conversation";
import Notification from "@/models/Notification";
import Commission from "@/models/Commission";
import QuoteRequest from "@/models/QuoteRequest";
import Report from "@/models/Report";
import { getSession } from "@/lib/auth";
import { ROLES, LISTING_STATUS } from "@/lib/constants";
import DashboardShell from "@/components/dashboard/DashboardShell";

/**
 * Counts behind the sidebar badges. Staff see their assigned/queue scope;
 * everyone else sees their own account, since one account both sells and buys.
 */
async function loadCounts(session) {
  const isAdmin = session.role === ROLES.ADMIN;
  const isManager = session.role === ROLES.MANAGER;
  const listingScope = isAdmin
    ? {}
    : isManager
      ? { assignedManager: session.sub }
      : { owner: session.sub };

  const [
    listings, active, pending, drafts,
    saved, unlocks, requests, conversations, notifications, invoices,
  ] = await Promise.all([
    Listing.countDocuments(listingScope),
    Listing.countDocuments({ ...listingScope, status: LISTING_STATUS.ACTIVE }),
    Listing.countDocuments({ ...listingScope, status: LISTING_STATUS.PENDING_APPROVAL }),
    Listing.countDocuments({ ...listingScope, status: LISTING_STATUS.DRAFT }),
    Favorite.countDocuments({ user: session.sub }),
    TokenUnlock.countDocuments({ user: session.sub }),
    SeekerRequest.countDocuments({ seeker: session.sub }),
    Conversation.countDocuments({ $or: [{ buyer: session.sub }, { owner: session.sub }] }),
    Notification.countDocuments({ user: session.sub, read: false }),
    Commission.countDocuments({ owner: session.sub, status: { $ne: "paid" } }),
  ]);

  // Badges for the admin console sections. Only an admin sees these entries,
  // so there is no reason to make every other account pay for the queries.
  let adminCounts = {};
  if (isAdmin) {
    const [pendingKyc, openReports, pendingQuotes, dealsToVerify] = await Promise.all([
      User.countDocuments({ "kyc.status": "pending" }),
      Report.countDocuments({ status: "open" }),
      QuoteRequest.countDocuments({ status: "pending" }),
      Commission.countDocuments({ status: "pending_verification" }),
    ]);
    adminCounts = { pendingKyc, openReports, pendingQuotes, dealsToVerify };
  }

  return {
    listings, active, pending, drafts, saved, unlocks, requests,
    conversations, notifications, invoices, ...adminCounts,
  };
}

export default async function DashboardLayout({ children }) {
  const session = getSession();
  if (!session) redirect("/login");

  await connectDB();
  const user = await User.findById(session.sub).lean();
  if (!user) redirect("/login");

  // The cookie carries the role it was signed with and lives for a week. When
  // it has drifted from the account — demoted, promoted, suspended or
  // blacklisted — every page guard below would be judging a stale role, so
  // stop here and let the refresh route re-issue or revoke the cookie.
  if (user.isActive === false || user.isBlacklisted || user.role !== session.role) {
    redirect("/api/auth/refresh");
  }

  const counts = await loadCounts(session);

  return (
    <DashboardShell
      user={{
        name: user.name,
        email: user.email,
        role: user.role,
        avatarUrl: user.avatarUrl || null,
        isVerified: Boolean(user.isVerified),
      }}
      counts={{ ...counts, verified: Boolean(user.isVerified) }}
    >
      {children}
    </DashboardShell>
  );
}
