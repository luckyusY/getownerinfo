"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  Archive, BadgeCheck, Banknote, Bell, Bookmark, Clock, Coins, FileText,
  Handshake, Home, Inbox, LayoutDashboard, ListChecks, ListPlus, LogOut,
  MessageSquareText, Receipt, Search, Settings, ShieldCheck, Store, Unlock,
  UserCircle,
} from "lucide-react";
import { dashboardNavGroups } from "@/lib/dashboardNav";

export default function DashboardSidebar({ role, counts = {} }) {
  const pathname = usePathname();
  const router = useRouter();
  const searchParams = useSearchParams();
  const status = searchParams.get("status");

  async function logout() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/login");
    router.refresh();
  }

  // Compare against the full path+query so "Active Listings" and "Drafts" can
  // both point at /dashboard/listings and still highlight independently.
  const current = status ? `${pathname}?status=${status}` : pathname;

  const groups = dashboardNavGroups(role, counts);

  return (
    <nav aria-label="Dashboard" className="dash-nav">
      <NavItem
        href="/dashboard"
        icon={LayoutDashboard}
        label="Dashboard"
        active={pathname === "/dashboard"}
      />

      {groups.map((group) => (
        <div key={group.title}>
          <p className="px-3 pb-1.5 font-display text-[10px] font-semibold uppercase tracking-[0.18em] text-white/45">
            {group.title}
          </p>
          <div className="grid gap-0.5">
            {group.items.map((item) => (
              <NavItem
                key={item.label}
                {...item}
                active={current === item.href || (item.href !== "/listings" && current === item.href.split("#")[0] && !status)}
              />
            ))}
          </div>
        </div>
      ))}

      <div className="border-t border-white/10 pt-3">
        <button
          type="button"
          onClick={logout}
          className="flex min-h-11 w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-semibold text-red-300 transition hover:bg-red-500/15 hover:text-red-200 active:scale-[0.98]"
        >
          <LogOut className="h-[18px] w-[18px]" />
          Logout
        </button>
      </div>
    </nav>
  );
}

/**
 * One sidebar row.
 *
 * The rail is dark, so the rows rest in dimmed white at semibold and only the
 * current page is lit: a raised brand key, the brightest thing in the rail.
 * With every row bold, as they once were, the page you were on was merely the
 * loudest of twenty.
 *
 * A `sub` row is a filtered view of the row above it: no icon, indented along
 * a hairline, and a little smaller — but still a full 44px target on touch.
 */
function NavItem({ href, icon: Icon, label, count, verified, active, sub = false }) {
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={`group relative flex min-h-11 items-center gap-3 rounded-lg transition active:scale-[0.98] lg:min-h-0 ${
        sub ? "ml-[21px] border-l border-white/15 py-2 pl-[18px] pr-3 text-[13px] lg:py-1.5" : "px-3 py-2.5 text-sm lg:py-2"
      } ${sub ? "rounded-l-none" : ""} ${
        active
          ? `font-bold text-white ${sub ? "bg-white/10" : "dash-nav-active"}`
          : "font-semibold text-white/70 hover:bg-white/10 hover:text-white"
      }`}
    >
      {/* Leading-edge rule: says "you are here" without filling the row. */}
      {active && sub && (
        <span
          aria-hidden="true"
          className="absolute -left-[2px] top-1/2 h-5 w-[3px] -translate-y-1/2 rounded-full bg-sky"
        />
      )}
      {!sub && (
        <Icon
          className={`h-[18px] w-[18px] shrink-0 transition-colors ${
            active ? "text-white" : "text-white/50 group-hover:text-white"
          }`}
        />
      )}
      <span className="min-w-0 flex-1 truncate">{label}</span>
      {count > 0 && (
        <span
          className={`stat-figure inline-flex h-5 min-w-5 items-center justify-center rounded-full px-1.5 text-[11px] font-bold ${
            active ? "bg-white/25 text-white" : "bg-white/10 text-white/80"
          }`}
        >
          {count > 99 ? "99+" : count}
        </span>
      )}
      {verified && !count && <BadgeCheck className="h-4 w-4 shrink-0 text-emerald-400" />}
    </Link>
  );
}
