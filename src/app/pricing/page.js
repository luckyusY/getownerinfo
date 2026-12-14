import Link from "next/link";
import { Check } from "lucide-react";
import SiteHeader from "@/components/SiteHeader";
import SiteFooter from "@/components/SiteFooter";
import { connectDB } from "@/lib/db";
import PlatformSettings, { getSettings } from "@/models/PlatformSettings";
import { DEFAULT_SETTINGS } from "@/data/catalog";
import { formatRwf } from "@/lib/format";
import PricingCalculator, { ScheduleTable } from "./PricingCalculator";
import { PRICING_VERSION, SCHEDULES } from "@/lib/pricingPolicy";
import { PACK_OPTIONS, TOKEN_GROUPS } from "@/data/tokenPacks";

export const dynamic = "force-dynamic";
export const metadata = {
  title: "Pricing",
  description: "Transparent listing fees, token fees and marketing fees by category. No hidden costs.",
};

export default async function PricingPage() {
  await connectDB();
  const settings = await getSettings(PlatformSettings, DEFAULT_SETTINGS);

  return (
    <div className="min-h-screen">
      <SiteHeader />
      <main className="mx-auto max-w-7xl px-4 py-12">
        <div className="max-w-2xl">
          <p className="eyebrow">Pricing · Search . Verify . Transact</p>
          <h1 className="mt-2 font-display text-4xl font-bold text-ink">Find the right fee for your listing</h1>
          <p className="mt-3 text-ink-soft">
            Choose your category and enter a few details. GetOwnerInfo checks which model your listing qualifies
            for, calculates the approved fees and applies advertising discounts. 11 categories, VAT included,
            no location-based pricing.
          </p>
        </div>

        {/* The two models, in the approved wording. */}
        <div id="models" className="mt-8 grid scroll-mt-28 gap-5 md:grid-cols-2">
          <div className="card premium-hover">
            <span className="badge bg-brand-50 text-brand">Model A</span>
            <h2 className="mt-3 font-display text-xl font-bold text-ink">List first. Pay after success.</h2>
            <p className="mt-2 text-sm text-ink-soft">
              List an eligible item without paying upfront. A Marketing Fee is due only after a verified successful sale or rental.
            </p>
            <ul className="mt-4 space-y-2 text-sm text-ink-soft">
              {["No upfront fee", "Marketing Fee on the final verified value", "Eligible single assets only"].map((f) => (
                <li key={f} className="flex items-center gap-2"><Check className="h-4 w-4 text-brand" /> {f}</li>
              ))}
            </ul>
          </div>
          <div className="card premium-hover">
            <span className="badge bg-gold-50 text-gold-700">Model B</span>
            <h2 className="mt-3 font-display text-xl font-bold text-ink">Know your cost from day one.</h2>
            <p className="mt-2 text-sm text-ink-soft">
              Pay one clear advertising fee upfront, choose your duration and discounts, and owe no extra Marketing Fee after your deal.
            </p>
            <ul className="mt-4 space-y-2 text-sm text-ink-soft">
              {["Duration discounts up to 50%", "No Marketing Fee after the deal", "Over 20 units or above the top price: custom quote"].map((f) => (
                <li key={f} className="flex items-center gap-2"><Check className="h-4 w-4 text-brand" /> {f}</li>
              ))}
            </ul>
          </div>
        </div>
        <p className="mt-3 text-sm font-semibold text-ink-faint">
          Both models help you advertise with confidence. Neither guarantees a buyer, tenant or completed deal.
        </p>

        {/* The calculator runs the same approved policy the server charges by. */}
        <section id="calculator" className="mt-12 scroll-mt-28">
          <h2 className="font-display text-2xl font-bold text-ink">Fee calculator</h2>
          <p className="mt-1 text-sm text-ink-soft">Only the relevant fields appear for your category. Eligibility and amounts update instantly.</p>
          <div className="mt-4">
            <PricingCalculator />
          </div>
        </section>

        {/* Full approved schedules, collapsed until wanted. */}
        <details className="mt-10 rounded-xl border border-line bg-surface p-4 shadow-soft">
          <summary className="cursor-pointer font-display text-lg font-bold text-ink">
            All category pricing — view the 13 Model A and Model B schedules
          </summary>
          <p className="mt-2 text-sm text-ink-soft">
            Model A rates between the two reference points are applied to the fee amount, not by averaging percentages; above
            the upper point the lower rate applies. Model B is the average of the price-based and quantity-based monthly fees
            (Jobs: positions only), times the months, less the duration discount. Policy version {PRICING_VERSION}.
          </p>
          <ScheduleTable schedules={SCHEDULES} />
        </details>

        {/* Token packs: what buyers, tenants and clients pay to unlock contacts. */}
        <h2 className="mt-12 font-display text-2xl font-bold text-ink">Client access fees (token fee)</h2>
        <p className="mt-1 text-sm text-ink-soft">
          Owner contact and exact location stay locked until you pay a token fee. Buy a pack for the kind of listing you want:
          each unlock uses one credit. Non-refundable, VAT inclusive.
        </p>
        <ul className="mt-4 grid gap-3 md:grid-cols-2 xl:grid-cols-4">
          {Object.entries(TOKEN_GROUPS).map(([key, g]) => (
            <li key={key} className="card !p-4">
              <p className="font-semibold text-ink">{g.label}</p>
              <dl className="mt-2 space-y-1 text-sm">
                {Object.values(PACK_OPTIONS).map((p) => (
                  <div key={p.key} className="flex items-baseline justify-between gap-3">
                    <dt className="text-ink-soft">{p.label}</dt>
                    <dd className="font-bold tabular-nums text-ink">{formatRwf(g.prices[p.key])}</dd>
                  </div>
                ))}
              </dl>
            </li>
          ))}
        </ul>

        <div className="mt-6 grid gap-3 sm:grid-cols-3">
          <div className="rounded-xl border border-line bg-surface p-4 text-sm shadow-soft">
            <p className="font-semibold text-ink">Model B duration discounts (auto-applied)</p>
            <p className="mt-1 text-ink-soft">1 month no discount · 2 months 20% · 3 months 30% · 6 months 40% · 12 months 50%. Not applied to contact packages.</p>
          </div>
          <div className="rounded-xl border border-line bg-surface p-4 text-sm shadow-soft">
            <p className="font-semibold text-ink">VAT</p>
            <p className="mt-1 text-ink-soft">Every amount on this page includes 18% VAT. Listing fees are shown per month.</p>
          </div>
          <div className="rounded-xl border border-line bg-surface p-4 text-sm shadow-soft">
            <p className="font-semibold text-ink">Client requests</p>
            <p className="mt-1 text-ink-soft">Post a request for {formatRwf(settings.seeker?.postFee)} (non-refundable). Anyone unlocks the requester&apos;s contact for {formatRwf(settings.seeker?.viewToken)}.</p>
          </div>
        </div>

        <div className="mt-10 flex flex-wrap gap-3">
          <Link href="/register" className="btn-primary px-6 py-3 text-base">List your property</Link>
          <Link href="/listings" className="btn-outline px-6 py-3 text-base">Browse listings</Link>
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}
