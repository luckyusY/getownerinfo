"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Calculator, Check, Search } from "lucide-react";
import {
  DURATIONS,
  DURATION_DISCOUNTS,
  MAX_AUTO_QUANTITY,
  STRUCTURES,
  priceListing,
  structuresFor,
} from "@/lib/pricingPolicy";

const CATEGORIES = [
  { slug: "real-estate", name: "Real Estate", purposes: [["rent", "Rent"], ["sale", "Sale"]] },
  { slug: "vehicles", name: "Vehicles & Motors", purposes: [["rent", "Rent"], ["sale", "Sale"]] },
  { slug: "home-office-furniture", name: "Home & Office Furniture", purposes: [["sale", "Sale"]] },
  { slug: "electronics", name: "Electronics", purposes: [["sale", "Sale"]] },
  { slug: "home-appliances", name: "Home Appliances", purposes: [["sale", "Sale"]] },
  { slug: "jobs", name: "Jobs & Recruitment", purposes: [["sale", "Advertise positions"]] },
  { slug: "services", name: "Services & Professional Solutions", purposes: [["sale", "Advertise service"]] },
  { slug: "business-industry", name: "Business & Industry", purposes: [["sale", "Sale"]] },
  { slug: "fashion-beauty", name: "Fashion & Beauty", purposes: [["sale", "Sale"]] },
  { slug: "made-in-rwanda", name: "Made in Rwanda", purposes: [["sale", "Sale"]] },
  { slug: "others", name: "Other Categories", purposes: [["sale", "Sale"]] },
];

const rwf = (n) => (Number.isFinite(n) ? `${Math.round(n).toLocaleString("en-US")} RWF` : "—");
const pct = (n) => (Number.isFinite(n) ? `${(Math.round(n * 10000) / 100).toString()}%` : "—");

/**
 * The pricing page's fee estimator. It runs the same approved pricing policy
 * the server uses (src/lib/pricingPolicy.js), so the estimate here is what the
 * Add Listing checkout will charge — which the server still recomputes.
 */
export default function PricingCalculator() {
  const [query, setQuery] = useState("");
  const [slug, setSlug] = useState("real-estate");
  const [purpose, setPurpose] = useState("rent");
  const [price, setPrice] = useState("");
  const [quantity, setQuantity] = useState("");
  const [structure, setStructure] = useState("single");
  const [months, setMonths] = useState(1);
  const [contractMonths, setContractMonths] = useState("");

  // Arriving from the "Pricing" menu link (/pricing#calculator): the page
  // streams in after a loading screen, so the browser's own jump to the
  // anchor happens before this section exists. Go to it once it does.
  useEffect(() => {
    if (window.location.hash !== "#calculator") return;
    const t = setTimeout(() => document.getElementById("calculator")?.scrollIntoView({ block: "start" }), 60);
    return () => clearTimeout(t);
  }, []);

  const cat = CATEGORIES.find((c) => c.slug === slug);
  const matches = CATEGORIES.filter((c) => c.name.toLowerCase().includes(query.trim().toLowerCase()));
  const isJobs = slug === "jobs";

  function choose(c) {
    setSlug(c.slug);
    setPurpose(c.purposes[0][0]);
    setStructure("single");
  }

  const result = useMemo(
    () =>
      priceListing({
        categorySlug: slug,
        transactionType: purpose,
        price: isJobs ? 0 : price,
        quantity,
        structure,
        months,
        contractMonths: contractMonths || 12,
      }),
    [slug, purpose, price, quantity, structure, months, contractMonths, isJobs]
  );
  const s = result.schedule;
  const b = result.modelB;
  const a = result.modelA;
  const ready = String(quantity).trim() !== "" && (isJobs || String(price).trim() !== "");
  const rental = purpose === "rent";

  return (
    <div className="grid gap-5 lg:grid-cols-[1.1fr_0.9fr]">
      <div className="card space-y-5">
        <div className="flex items-center gap-2">
          <Calculator className="h-5 w-5 text-brand" />
          <h3 className="font-display text-xl font-bold text-ink">Your listing details</h3>
        </div>

        <div>
          <label className="label" htmlFor="calc-search">Find your category</label>
          <label className="input-wrap">
            <Search className="h-4 w-4 shrink-0 text-ink-faint" />
            <input
              id="calc-search"
              className="min-w-0 flex-1 bg-transparent text-base font-semibold text-ink outline-none placeholder:text-ink-faint lg:text-sm"
              placeholder="Search a category"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </label>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {matches.map((c) => (
              <button
                key={c.slug}
                type="button"
                aria-pressed={slug === c.slug}
                onClick={() => choose(c)}
                className={`rounded-full border px-3 py-1.5 text-xs font-bold transition ${slug === c.slug ? "border-brand bg-brand text-white" : "border-line bg-surface text-ink-soft hover:border-brand/40 hover:text-brand"}`}
              >
                {c.name}
              </button>
            ))}
            {matches.length === 0 && <p className="text-xs font-semibold text-ink-faint">No category matches “{query}”.</p>}
          </div>
        </div>

        {cat.purposes.length > 1 && (
          <div>
            <span className="label">Listing purpose</span>
            <div className="flex gap-2">
              {cat.purposes.map(([v, l]) => (
                <button
                  key={v}
                  type="button"
                  aria-pressed={purpose === v}
                  onClick={() => setPurpose(v)}
                  className={`flex-1 rounded-xl border px-3 py-2.5 text-sm font-bold transition ${purpose === v ? "border-brand bg-brand-50 text-brand" : "border-line bg-surface text-ink-soft"}`}
                >
                  {l}
                </button>
              ))}
            </div>
          </div>
        )}

        <div className="grid gap-4 sm:grid-cols-2">
          {!isJobs && (
            <label className="block">
              <span className="label">{s.priceName} (RWF)</span>
              <input
                type="number"
                min="1"
                inputMode="numeric"
                className="input"
                placeholder="Type your price, e.g. 5000"
                value={price}
                onChange={(e) => setPrice(e.target.value)}
              />
            </label>
          )}
          <label className="block">
            <span className="label">{isJobs ? "Number of positions" : "Number of listings / units"}</span>
            <input
              type="number"
              min="1"
              step="1"
              inputMode="numeric"
              className="input"
              placeholder="e.g. 1"
              value={quantity}
              onChange={(e) => setQuantity(e.target.value)}
            />
            <span className="mt-1 block text-xs text-ink-faint">More than {MAX_AUTO_QUANTITY}? That is a custom quote.</span>
          </label>
        </div>

        {s.a && (
          <div>
            <span className="label">Seller / listing structure</span>
            <div className="grid gap-2 sm:grid-cols-2">
              {structuresFor(slug).map((k) => (
                <button
                  key={k}
                  type="button"
                  aria-pressed={structure === k}
                  onClick={() => setStructure(k)}
                  className={`rounded-xl border px-3 py-2.5 text-left text-sm font-bold transition ${structure === k ? "border-brand bg-brand-50 text-brand" : "border-line bg-surface text-ink-soft"}`}
                >
                  {STRUCTURES[k]}
                </button>
              ))}
            </div>
          </div>
        )}

        <div>
          <span className="label">Model B advertising duration</span>
          <div className="flex flex-wrap gap-1.5">
            {DURATIONS.map((m) => (
              <button
                key={m}
                type="button"
                aria-pressed={months === m}
                onClick={() => setMonths(m)}
                className={`rounded-lg border px-3 py-1.5 text-xs font-bold transition ${months === m ? "border-brand bg-brand text-white" : "border-line bg-surface text-ink-soft hover:border-brand/40"}`}
              >
                {m} month{m === 1 ? "" : "s"}
                {DURATION_DISCOUNTS[m] > 0 ? `, ${Math.round(DURATION_DISCOUNTS[m] * 100)}% off` : ", no discount"}
              </button>
            ))}
          </div>
        </div>

        {rental && s.a && (
          <label className="block max-w-xs">
            <span className="label">Rental contract length (months)</span>
            <input
              type="number"
              min="1"
              className="input"
              placeholder="e.g. 12"
              value={contractMonths}
              onChange={(e) => setContractMonths(e.target.value)}
            />
            <span className="mt-1 block text-xs text-ink-faint">The Model A fee uses the full signed contract.</span>
          </label>
        )}
        <p className="text-xs font-semibold text-ink-faint">Location is collected on your listing but never changes the fee.</p>
      </div>

      <div className="card space-y-4" aria-live="polite">
        <h3 className="font-display text-xl font-bold text-ink">Your fee estimate</h3>
        {!ready ? (
          <p className="text-sm font-semibold text-ink-faint">Complete the fields to see your estimate.</p>
        ) : (
          <>
            <div className={`rounded-xl border p-4 ${a ? "border-emerald-200 bg-emerald-50" : "border-line bg-panel/60"}`}>
              <p className="text-xs font-black uppercase tracking-wide text-ink-faint">Model A · List first. Pay after success.</p>
              {a ? (
                <>
                  <p className="mt-1 font-display text-2xl font-bold text-emerald-700">{rwf(a.fee)}</p>
                  <p className="text-xs font-semibold text-ink-soft">
                    No upfront fee. Marketing Fee after a verified {rental ? "rental" : "sale"}: {pct(a.effectiveRate)} of the {a.basis}.
                  </p>
                </>
              ) : (
                <p className="mt-1 text-sm font-semibold text-ink-soft">{result.eligibility.reason}</p>
              )}
            </div>

            <div className="rounded-xl border border-brand/30 bg-brand-50 p-4">
              <p className="text-xs font-black uppercase tracking-wide text-brand">Model B · Know your cost from day one</p>
              {b.ok ? (
                <>
                  <p className="mt-1 font-display text-2xl font-bold text-brand">{rwf(b.total)}</p>
                  <dl className="mt-2 grid gap-1 text-xs font-semibold text-ink-soft">
                    {b.priceComponent != null && <Line k="Price-based monthly fee" v={rwf(b.priceComponent)} />}
                    <Line k="Quantity-based monthly fee" v={rwf(b.quantityComponent)} />
                    <Line k={b.priceComponent != null ? "Monthly advertising fee (average)" : "Monthly advertising fee"} v={rwf(b.monthly)} />
                    <Line k={`× ${b.months} month${b.months === 1 ? "" : "s"}`} v={rwf(b.grossBeforeDiscount)} />
                    <Line k="Duration discount" v={b.discountRate ? `−${Math.round(b.discountRate * 100)}%` : "None"} />
                    <Line k="Additional fee after deal" v="0 RWF" />
                  </dl>
                </>
              ) : b.quote ? (
                <>
                  <p className="mt-1 font-display text-2xl font-bold text-amber-700">Custom quote</p>
                  <p className="text-xs font-semibold text-ink-soft">{b.quoteReason} Submit your listing and our team will price it.</p>
                </>
              ) : (
                <p className="mt-1 text-sm font-semibold text-ink-soft">{b.error}</p>
              )}
            </div>
            <p className="text-xs font-semibold text-ink-faint">
              Estimates in RWF, 18% VAT included. The amount is checked again on our server before any payment. Neither model guarantees a buyer, tenant or completed deal.
            </p>
            <Link href="/dashboard/owner/listings/new" className="btn-primary w-full">
              List this item
            </Link>
          </>
        )}
      </div>
    </div>
  );
}

function Line({ k, v }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <dt>{k}</dt>
      <dd className="font-bold tabular-nums text-ink">{v}</dd>
    </div>
  );
}

/** The 13 approved schedules, for the expandable full rate table. */
export function ScheduleTable({ schedules }) {
  return (
    <ul className="mt-4 grid gap-3 md:grid-cols-2">
      {Object.entries(schedules).map(([key, s]) => (
        <li key={key} className="card !p-4 text-sm">
          <p className="font-display text-base font-bold text-ink">{s.label}</p>
          <dl className="mt-2 space-y-1 text-ink-soft">
            <div className="flex gap-2">
              <Check className="mt-0.5 h-4 w-4 shrink-0 text-brand" />
              <span>
                <strong className="text-ink">Model A:</strong>{" "}
                {s.a
                  ? `${s.a.strict ? "above" : "from"} ${rwf(s.a.min)}${s.a.contract ? " monthly rent" : ""}, single asset. Marketing Fee ${pct(s.a.r0)} at ${rwf(s.a.p0)} down to ${pct(s.a.r1)} at ${rwf(s.a.p1)}${s.a.contract ? ", on the full signed contract" : ""}.`
                  : "not offered (Model B only)."}
              </span>
            </div>
            <div className="flex gap-2">
              <Check className="mt-0.5 h-4 w-4 shrink-0 text-brand" />
              <span>
                <strong className="text-ink">Model B price fee / month:</strong>{" "}
                {s.b.quantityOnly
                  ? "not used — positions only."
                  : `${rwf(s.b.f0)} up to ${rwf(s.b.p0)}, rising to ${rwf(s.b.f1)} at ${rwf(s.b.p1)}; above that, custom quote.`}
              </span>
            </div>
            <div className="flex gap-2">
              <Check className="mt-0.5 h-4 w-4 shrink-0 text-brand" />
              <span>
                <strong className="text-ink">Model B quantity fee / month:</strong> {rwf(s.b.g0)} for 1, {rwf(s.b.g1)} for 20; more than 20, custom quote.
              </span>
            </div>
          </dl>
        </li>
      ))}
    </ul>
  );
}
