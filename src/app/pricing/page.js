import Link from "next/link";
import { Check } from "lucide-react";
import SiteHeader from "@/components/SiteHeader";
import SiteFooter from "@/components/SiteFooter";
import { connectDB } from "@/lib/db";
import Category from "@/models/Category";
import PlatformSettings, { getSettings } from "@/models/PlatformSettings";
import { DEFAULT_SETTINGS } from "@/data/catalog";
import { formatRwf } from "@/lib/format";
import { feeTiersFor, getListingForm, RENT_COMMISSION_PLANS } from "@/data/listingForms";
import { PACK_OPTIONS, TOKEN_GROUPS } from "@/data/tokenPacks";

export const dynamic = "force-dynamic";
export const metadata = {
  title: "Pricing",
  description: "Transparent listing fees, token fees and marketing fees by category. No hidden costs.",
};

export default async function PricingPage() {
  await connectDB();
  const [categories, settings] = await Promise.all([
    Category.find({ isActive: true }).sort({ sortOrder: 1 }).lean(),
    getSettings(PlatformSettings, DEFAULT_SETTINGS),
  ]);

  return (
    <div className="min-h-screen">
      <SiteHeader />
      <main className="mx-auto max-w-7xl px-4 py-12">
        <div className="max-w-2xl">
          <p className="eyebrow">Pricing</p>
          <h1 className="mt-2 font-display text-4xl font-bold text-ink">Transparent, pay-as-you-go</h1>
          <p className="mt-3 text-ink-soft">
            Listing is free for eligible exclusive (Model A) owners — you only pay a marketing fee when
            a deal closes. Everything else is a simple paid listing. Buyers buy a token pack to
            unlock owner contacts. All amounts include 18% VAT.
          </p>
        </div>

        {/* Two models */}
        <div id="models" className="mt-8 grid scroll-mt-28 gap-5 md:grid-cols-2">
          <div className="card premium-hover">
            <span className="badge bg-brand-50 text-brand">Model A · Exclusive</span>
            <h2 className="mt-3 font-display text-xl font-bold text-ink">List free, pay on success</h2>
            <p className="mt-2 text-sm text-ink-soft">For eligible high-value, single-unit listings. No upfront fee — a marketing fee applies only when you sell or rent.</p>
            <ul className="mt-4 space-y-2 text-sm text-ink-soft">
              {["No listing fee", "Marketing Fee only on a closed deal", "Exclusive for 30–180+ days"].map((f) => (
                <li key={f} className="flex items-center gap-2"><Check className="h-4 w-4 text-brand" /> {f}</li>
              ))}
            </ul>
          </div>
          <div className="card premium-hover">
            <span className="badge bg-gold-50 text-gold-700">Model B · Standard</span>
            <h2 className="mt-3 font-display text-xl font-bold text-ink">Simple paid listing</h2>
            <p className="mt-2 text-sm text-ink-soft">For multi-unit, resellers, and items below the exclusive threshold. Pay a monthly posting fee for the period you choose.</p>
            <ul className="mt-4 space-y-2 text-sm text-ink-soft">
              {["Monthly posting fee by number of listings", "Duration discounts up to 50%", "No marketing fee on sale"].map((f) => (
                <li key={f} className="flex items-center gap-2"><Check className="h-4 w-4 text-brand" /> {f}</li>
              ))}
            </ul>
          </div>
        </div>

        {/* Per-category posting fees, exactly as the listing forms set them. */}
        {/* Who qualifies for which model ("A & B Models with Pricing Plan", Part One). */}
        <h2 className="mt-12 font-display text-2xl font-bold text-ink">Model A and Model B rules</h2>
        <div className="mt-4 grid gap-5 lg:grid-cols-2">
          <div className="card">
            <p className="font-display text-lg font-bold text-ink">Model A — list free, pay a marketing fee when sold or rented</p>
            <p className="mt-1 text-sm text-ink-soft">Sellers who qualify may choose Model A or Model B. Model A applies only to:</p>
            <ul className="mt-3 space-y-2 text-sm text-ink-soft">
              {[
                ["Real Estate", "One unit only, rent from 1.5M Rwf a month or sale from 50M Rwf, regardless of location. A single available unit in a multi-unit building, or a whole apartment block, may also choose."],
                ["Vehicles for sale", "From 10M Rwf."],
                ["Home & Office Furniture, Made in Rwanda, Home Appliances", "From 3M Rwf, with no multiple similar units."],
                ["Business & Industry", "From 3M Rwf."],
              ].map(([k, v]) => (
                <li key={k} className="flex gap-2">
                  <Check className="mt-0.5 h-4 w-4 shrink-0 text-brand" />
                  <span><strong className="text-ink">{k}:</strong> {v}</span>
                </li>
              ))}
            </ul>
          </div>
          <div className="card">
            <p className="font-display text-lg font-bold text-ink">Model B — pay a listing fee to publish</p>
            <p className="mt-1 text-sm text-ink-soft">A non-refundable advertising fee publishes the listing for the period chosen. Model B applies to:</p>
            <ul className="mt-3 space-y-2 text-sm text-ink-soft">
              {[
                "All categories and subcategories not named under Model A.",
                "Multi-unit products and resellers.",
                "Furniture, Made in Rwanda and Home Appliances below 3M Rwf.",
                "Real estate with more than one unit, or below the Model A prices.",
                "Business & Industry below 3M Rwf.",
              ].map((t) => (
                <li key={t} className="flex gap-2">
                  <Check className="mt-0.5 h-4 w-4 shrink-0 text-brand" />
                  <span>{t}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>

        <h2 className="mt-12 font-display text-2xl font-bold text-ink">Fees by category</h2>
        <p className="mt-1 text-sm text-ink-soft">Monthly posting fees (Model B), VAT 18% inclusive. The option is picked from how many listings or units one posting covers.</p>
        <ul className="mt-4 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {categories.map((c) => {
            const form = getListingForm(c.slug);
            const commission = form.commission || {};
            return (
              <li key={c._id.toString()} className="card !p-5">
                <div className="flex items-start justify-between gap-3">
                  <p className="font-display text-lg font-bold text-ink">{c.name}</p>
                  <span className={`badge shrink-0 ${form.models.includes("A") ? "bg-brand-50 text-brand" : "bg-gold-50 text-gold-700"}`}>
                    {form.models.includes("A") ? "Model A & B" : "Model B only"}
                  </span>
                </div>
                {c.transactionTypes.map((t) => (
                  <div key={t} className="mt-3">
                    {c.transactionTypes.length > 1 && (
                      <p className="text-xs font-black uppercase tracking-wide text-ink-faint">{t === "rent" ? "Rentals" : "Sales"}</p>
                    )}
                    <dl className="mt-1 space-y-1 text-sm">
                      {feeTiersFor(c.slug, t).map((tier) => (
                        <div key={tier.label} className="flex items-baseline justify-between gap-3">
                          <dt className="text-ink-soft">{tier.label}</dt>
                          <dd className="font-bold tabular-nums text-ink">{formatRwf(tier.monthly)}<span className="text-xs font-semibold text-ink-faint"> /mo</span></dd>
                        </div>
                      ))}
                    </dl>
                  </div>
                ))}
                <dl className="mt-3 space-y-1 border-t border-line pt-3 text-sm">
                  <div className="flex items-baseline justify-between gap-3">
                    <dt className="text-ink-soft">Marketing Fee (Model A)</dt>
                    <dd className="text-right font-bold text-ink">
                      {!form.models.includes("A")
                        ? "Not offered"
                        : `${Math.round((commission.sale ?? c.commissionPercent ?? 0) * 1000) / 10}% of sale`}
                    </dd>
                  </div>
                  {commission.rentPlans && (
                    <p className="text-xs font-semibold text-ink-faint">
                      Rentals: {RENT_COMMISSION_PLANS.one_time.lines.join("; ").toLowerCase()} — or {RENT_COMMISSION_PLANS.ongoing.lines[0].toLowerCase()}.
                    </p>
                  )}
                </dl>
              </li>
            );
          })}
        </ul>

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
            <p className="font-semibold text-ink">Duration discounts (auto-applied)</p>
            <p className="mt-1 text-ink-soft">2 months 20% · 3 months 30% · 6 months 40% · 12 months 50%.</p>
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
