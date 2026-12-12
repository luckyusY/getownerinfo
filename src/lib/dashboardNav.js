// Dashboard navigation, per role. Shared by the dashboard sidebar (the menu
// on a phone) and the "My Dashboard" account menu in the header, so both list
// the same places and respect the same permissions.

import {
  Archive, BadgeCheck, Banknote, Bell, Bookmark, Clock, Coins, FileText,
  Handshake, Home, Inbox, LayoutDashboard, ListChecks, ListPlus,
  MessageSquareText, Receipt, Search, Settings, ShieldCheck, Store, Unlock,
  UserCircle,
} from "lucide-react";
import { ROLES } from "@/lib/constants";
import { ADMIN_SECTIONS, adminHref } from "@/lib/adminSections";

/**
 * Grouped dashboard navigation: one account, separate workspaces for selling,
 * buying, messages, payments and the account itself.
 *
 * `counts` is supplied by the dashboard layout so each entry can carry its own
 * live badge; a count of 0 renders no badge rather than a "0" pill.
 */
function sellerGroups(counts) {
  return [
    {
      title: "Listings (sell / let)",
      // The status entries are views of "My Listings", not destinations of
      // their own, so they are marked `sub` and drawn as a quieter, indented
      // list hanging off it. Flat, they were six of the sidebar's twenty-one
      // equally loud rows and pushed Messages and Payments below the fold.
      items: [
        { label: "New Listing", href: "/dashboard/owner/listings/new", icon: ListPlus },
        { label: "My Listings", href: "/dashboard/listings", icon: Home, count: counts.listings },
        { sub: true, label: "Active", href: "/dashboard/listings?status=active", icon: BadgeCheck, count: counts.active },
        { sub: true, label: "Pending approval", href: "/dashboard/listings?status=pending_approval", icon: Clock, count: counts.pending },
        { sub: true, label: "Drafts", href: "/dashboard/listings?status=draft", icon: FileText, count: counts.drafts },
        { sub: true, label: "Under negotiation", href: "/dashboard/listings?status=under_negotiation", icon: Handshake },
        { sub: true, label: "Sold / Rented", href: "/dashboard/listings?status=sold", icon: Store },
        { sub: true, label: "Expired", href: "/dashboard/listings?status=expired", icon: Archive },
      ],
    },
  ];
}

function buyerGroups(counts) {
  return [
    {
      title: "Buy / rent",
      items: [
        { label: "Browse Listings", href: "/listings", icon: Search },
        { label: "Saved Listings", href: "/dashboard/saved", icon: Bookmark, count: counts.saved },
        { label: "Contact Unlocks", href: "/dashboard/unlocks", icon: Unlock, count: counts.unlocks },
        { label: "My Requests", href: "/dashboard/requests", icon: ListChecks, count: counts.requests },
      ],
    },
  ];
}

function commonGroups(counts) {
  return [
    {
      title: "Messages",
      items: [
        { label: "Conversations", href: "/dashboard/messages", icon: MessageSquareText, count: counts.conversations },
        { label: "Notifications", href: "/dashboard/notifications", icon: Bell, count: counts.notifications },
      ],
    },
    {
      title: "Payments",
      items: [
        { label: "Payment History", href: "/dashboard/payments", icon: Banknote },
        { label: "My Tokens", href: "/dashboard/unlocks", icon: Coins, count: counts.unlocks },
        { label: "Invoices", href: "/dashboard/invoices", icon: Receipt, count: counts.invoices },
        { label: "Marketing Fees", href: "/dashboard/invoices#commissions", icon: Handshake },
      ],
    },
    {
      title: "Account",
      items: [
        { label: "My Profile", href: "/dashboard/profile", icon: UserCircle },
        { label: "Verification", href: "/dashboard/profile#verification", icon: ShieldCheck, verified: counts.verified },
        { label: "Settings", href: "/dashboard/settings", icon: Settings },
      ],
    },
  ];
}

function staffGroups(role, counts) {
  if (role === ROLES.ADMIN) {
    return [
      {
        // Every admin section is a route of its own, so the console is reachable
        // from the sidebar rather than by scrolling one long page.
        title: "Administration",
        items: [
          { label: "Overview", href: "/dashboard/admin", icon: ShieldCheck },
          ...ADMIN_SECTIONS.map(({ slug, label, icon, countKey }) => ({
            label,
            href: adminHref(slug),
            icon,
            count: countKey ? counts[countKey] : undefined,
          })),
        ],
      },
      {
        title: "Platform",
        items: [
          { label: "All Listings", href: "/listings", icon: Home },
          { label: "Seeker Requests", href: "/seekers", icon: Inbox },
        ],
      },
    ];
  }
  return [
    {
      title: "Assigned work",
      items: [
        { label: "Overview", href: "/dashboard/manager", icon: LayoutDashboard },
        { label: "Assigned Listings", href: "/dashboard/listings", icon: Home },
        { label: "Browse Listings", href: "/listings", icon: Search },
      ],
    },
  ];
}

/**
 * What staff keep from the shared groups. Admins and managers do not sell or
 * buy through their staff account, so the token, invoice and commission
 * entries that dominate an owner's sidebar would only be noise here — they
 * were what made a staff sidebar read almost exactly like a normal user's.
 */
function staffCommonGroups(counts) {
  return [
    {
      title: "Messages",
      items: [
        { label: "Conversations", href: "/dashboard/messages", icon: MessageSquareText, count: counts.conversations },
        { label: "Notifications", href: "/dashboard/notifications", icon: Bell, count: counts.notifications },
      ],
    },
    {
      title: "Account",
      items: [
        { label: "My Profile", href: "/dashboard/profile", icon: UserCircle },
        { label: "Settings", href: "/dashboard/settings", icon: Settings },
      ],
    },
  ];
}

/** The groups a role sees. `counts` adds live badges where known. */
export function dashboardNavGroups(role, counts = {}) {
  const isStaff = role === ROLES.ADMIN || role === ROLES.MANAGER;
  return isStaff
    ? [...staffGroups(role, counts), ...staffCommonGroups(counts)]
    : [...sellerGroups(counts), ...buyerGroups(counts), ...commonGroups(counts)];
}
