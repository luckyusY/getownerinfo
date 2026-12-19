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
  const rental = purpose === "rent";
  const priceEntered = isJobs || String(price).trim() !== "";
  const qtyEntered = String(quantity).trim() !== "";
  const ready = priceEntered && qtyEntered;
  const step = !qtyEntered && !priceEntered ? 1 : ready ? 3 : 2;

  // Which model the result box shows. Model A only when this listing qualifies.
  const [view, setView] = useState("A");
  const shown = view === "A" && a ? "A" : "B";
  const [copied, setCopied] = useState(false);

  const headline = !ready
    ? "— RWF"
    : shown === "A"
      ? rwf(a.fee)
      : b.ok
        ? rwf(b.total)
        : b.quote
          ? "Custom quote"
          : "—";
  const tag = !ready
    ? "Waiting for your details"
    : a
      ? "Eligible: Model A or B"
      : "Model B";
  const note = !ready
    ? `Enter the ${isJobs ? "number of positions" : `${s.priceName.toLowerCase()} and number of listings`} to calculate.`
    : shown === "A"
      ? `Marketing Fee estimate, payable only after a verified ${rental ? "rental" : "sale"}. VAT included.`
      : b.ok
        ? `Advertising fee for ${b.months} month${b.months === 1 ? "" : "s"}, paid upfront. VAT included.`
        : b.quote
          ? b.quoteReason
          : b.error;

  const rows = !ready
    ? []
    : shown === "A"
      ? [
          ["Calculation basis", a.basis],
          ["Effective Marketing Fee rate", pct(a.effectiveRate)],
          ...(rental ? [["Rental contract value", rwf(a.base)]] : []),
          ["When payable", "After a verified successful deal"],
          ["Upfront fee", "0 RWF"],
        ]
      : b.ok
        ? [
            ...(b.priceComponent != null ? [["Price-based monthly fee", rwf(b.priceComponent)]] : []),
            ["Quantity-based monthly fee", rwf(b.quantityComponent)],
            [b.priceComponent != null ? "Monthly advertising fee (average)" : "Monthly advertising fee", rwf(b.monthly)],
            [`Duration: ${b.months} month${b.months === 1 ? "" : "s"}`, rwf(b.grossBeforeDiscount)],
            ["Advertising duration discount", b.discountRate ? `−${Math.round(b.discountRate * 100)}% (−${rwf(b.grossBeforeDiscount - b.total)})` : "None"],
            ["VAT included (18%)", rwf(b.vatPortion)],
            ["When payable", "Upfront, before publishing"],
            ["Additional fee after deal", "0 RWF"],
          ]
        : [];

  function summaryText() {
    const lines = [`GetOwnerInfo fee estimate — ${cat.name}${cat.purposes.length > 1 ? ` (${rental ? "Rent" : "Sale"})` : ""}`];
    if (!isJobs) lines.push(`${s.priceName}: ${rwf(Number(price))}`);
    lines.push(`${isJobs ? "Positions" : "Listings / units"}: ${quantity}`);
    if (a) lines.push(`Model A: ${rwf(a.fee)} Marketing Fee after a verified deal (${pct(a.effectiveRate)})`);
    lines.push(`Model B: ${b.ok ? `${rwf(b.total)} for ${b.months} month(s), paid upfront` : b.quote ? "custom quote" : "—"}`);
    lines.push("All amounts RWF, 18% VAT included. Estimate only; confirmed on the server before payment.");
    return lines.join("\n");
  }
  async function copy() {
    try {
      await navigator.clipboard.writeText(summaryText());
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      /* clipboard blocked: nothing to do */
    }
  }

  function reset() {
    setQuery("");
    choose(CATEGORIES[0]);
    setPrice("");
    setQuantity("");
    setMonths(1);
    setContractMonths("");
    setView("A");
  }

  const stepper = (
    <ol className="flex items-center gap-2 text-xs font-bold text-ink-faint">
      {["Listing", "Price & details", "Estimate"].map((label, i) => (
        <li key={label} className="flex items-center gap-2">
          <span className={`grid h-6 w-6 place-items-center rounded-lg text-[11px] ${step > i ? "bg-brand text-white" : step === i + 1 ? "bg-brand-50 text-brand ring-1 ring-brand/40" : "bg-panel text-ink-faint"}`}>{i + 1}</span>
          <span className={step === i + 1 ? "text-ink" : ""}>{label}</span>
          {i < 2 && <span className="h-px w-5 bg-line sm:w-8" />}
        </li>
      ))}
    </ol>
  );

  return (
    <div className="grid gap-5 lg:grid-cols-[1.1fr_0.9fr] lg:items-start">
      <div className="card space-y-5">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 className="flex items-center gap-2 font-display text-xl font-bold text-ink">
              <Calculator className="h-5 w-5 text-brand" /> Your listing details
            </h3>
            <p className="mt-0.5 text-xs font-semibold text-ink-faint">Only the fields your category needs appear.</p>
          </div>
          <button type="button" onClick={reset} className="btn-outline min-h-9 px-3 py-1.5 text-xs">Reset</button>
        </div>
        {stepper}

        <StepTitle n={1}>Find your category</StepTitle>
        <div className="-mt-2">
          <label className="input-wrap">
            <Search className="h-4 w-4 shrink-0 text-ink-faint" />
            <input
              aria-label="Search a category"
              className="min-w-0 flex-1 bg-transparent text-base font-semibold text-ink outline-none placeholder:text-ink-faint lg:text-sm"
              placeholder="Try house, car, furniture, jobs…"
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
          {cat.purposes.length > 1 && (
            <div className="mt-3 flex gap-2">
              {cat.purposes.map(([v, l]) => (
                <button
                  key={v}
                  type="button"
                  aria-pressed={purpose === v}
                  onClick={() => setPurpose(v)}
                  className={`flex-1 rounded-xl border px-3 py-2.5 text-sm font-bold transition ${purpose === v ? "border-brand bg-brand-50 text-brand" : "border-line bg-surface text-ink-soft"}`}
                >
                  For {l.toLowerCase()}
                </button>
              ))}
            </div>
          )}
        </div>

        <StepTitle n={2}>Price and listing structure</StepTitle>
        <div className="-mt-2 grid gap-4 sm:grid-cols-2">
          {!isJobs && (
            <label className="block">
              <span className="label">{s.priceName} (RWF)</span>
              <input type="number" min="1" inputMode="numeric" className="input" placeholder="Type your price, e.g. 5000" value={price} onChange={(e) => setPrice(e.target.value)} />
            </label>
          )}
          <label className="block">
            <span className="label">{isJobs ? "Number of positions" : "Number of listings / units"}</span>
            <input type="number" min="1" step="1" inputMode="numeric" className="input" placeholder="e.g. 1" value={quantity} onChange={(e) => setQuantity(e.target.value)} />
            <span className="mt-1 block text-xs text-ink-faint">More than {MAX_AUTO_QUANTITY}? Ask for a custom quote.</span>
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
            <input type="number" min="1" className="input" placeholder="e.g. 12" value={contractMonths} onChange={(e) => setContractMonths(e.target.value)} />
            <span className="mt-1 block text-xs text-ink-faint">The Model A fee uses the full signed contract.</span>
          </label>
        )}
        <p className="rounded-lg bg-panel px-3 py-2 text-xs font-semibold text-ink-faint">Location is collected on your listing but never changes the fee.</p>
      </div>

      {/* The calculator's result box: always on screen, sticky beside the form. */}
      <div className="card space-y-4 lg:sticky lg:top-24" aria-live="polite">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 className="font-display text-xl font-bold text-ink">Your fee estimate</h3>
            <p className="mt-0.5 text-xs font-semibold text-ink-faint">Eligibility and amounts update instantly.</p>
          </div>
          <span className="shrink-0 whitespace-nowrap rounded-full bg-brand-50 px-2.5 py-1 text-[11px] font-black text-brand">MODEL {ready ? shown : "A / B"}</span>
        </div>

        <div className="grid grid-cols-2 gap-2">
          {[
            ["A", "Model A", "No upfront fee if eligible"],
            ["B", "Model B", "No extra fee after deal"],
          ].map(([id, title, sub]) => {
            const disabled = id === "A" && ready && !a;
            const active = ready && shown === id;
            return (
              <button
                key={id}
                type="button"
                disabled={disabled}
                aria-pressed={active}
                onClick={() => setView(id)}
                title={disabled ? result.eligibility.reason : undefined}
                className={`rounded-xl border px-3 py-2.5 text-left transition disabled:cursor-not-allowed disabled:opacity-45 ${active ? "border-brand bg-brand-50 ring-1 ring-brand/30" : "border-line bg-surface hover:border-brand/40"}`}
              >
                <span className="block text-sm font-black text-ink">{title}</span>
                <span className="block text-[11px] font-semibold text-ink-faint">{disabled ? "Not available for this listing" : sub}</span>
              </button>
            );
          })}
        </div>

        <div className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-[#12354d] to-[#14637a] p-5 text-white shadow-lift">
          <span className="pointer-events-none absolute -right-16 -top-24 h-48 w-48 rounded-full border-[40px] border-white/[0.05]" />
          <span className="relative inline-block rounded-full border border-cyan-200/30 bg-cyan-300/15 px-2.5 py-1 text-[11px] font-black text-cyan-50">{tag}</span>
          <p className="relative mt-3 text-[11px] font-bold uppercase tracking-wide text-cyan-100/80">
            {ready ? (shown === "A" ? "Model A · Marketing Fee estimate" : "Model B · Advertising fee") : "Estimated fee"}
          </p>
          <p className="relative mt-1 font-display text-3xl font-extrabold tabular-nums tracking-tight !text-white sm:text-4xl">{headline}</p>
          <p className="relative mt-1 text-xs font-semibold text-cyan-50/80">{note}</p>
          {ready && !a && s.a && <p className="relative mt-2 text-[11px] font-semibold text-cyan-50/70">Model A: {result.eligibility.reason}</p>}
        </div>

        {rows.length > 0 && (
          <dl className="divide-y divide-line overflow-hidden rounded-xl border border-line px-4 text-sm">
            {rows.map(([k, v]) => (
              <div key={k} className="flex items-baseline justify-between gap-3 py-2.5">
                <dt className="text-ink-soft">{k}</dt>
                <dd className="max-w-[60%] text-right font-bold tabular-nums text-ink">{v}</dd>
              </div>
            ))}
          </dl>
        )}

        {ready && (
          <details className="rounded-xl border border-line">
            <summary className="cursor-pointer px-4 py-3 text-sm font-bold text-ink">Compare both models</summary>
            <div className="grid grid-cols-2 gap-2 border-t border-line p-3">
              <div className="rounded-lg border border-line p-3">
                <p className="text-[11px] font-bold uppercase text-ink-faint">Model A</p>
                <p className="mt-1 font-bold text-ink">{a ? rwf(a.fee) : "Not available"}</p>
                <p className="text-[11px] text-ink-faint">{a ? "After a verified deal" : "Eligible sellers only"}</p>
              </div>
              <div className="rounded-lg border border-line p-3">
                <p className="text-[11px] font-bold uppercase text-ink-faint">Model B</p>
                <p className="mt-1 font-bold text-ink">{b.ok ? rwf(b.total) : b.quote ? "Custom quote" : "—"}</p>
                <p className="text-[11px] text-ink-faint">Upfront advertising</p>
              </div>
            </div>
          </details>
        )}

        <div className="grid grid-cols-2 gap-2">
          <button type="button" className="btn-primary" disabled={!ready} onClick={copy}>{copied ? "Copied" : "Copy fee estimate"}</button>
          <button type="button" className="btn-outline" disabled={!ready} onClick={() => window.print()}>Print</button>
        </div>
        <Link href="/dashboard/owner/listings/new" className="btn-outline w-full">List this item</Link>
        <p className="text-xs font-semibold text-ink-faint">
          Estimates in RWF, 18% VAT included. Checked again on our server before any payment. Neither model guarantees a buyer, tenant or completed deal.
        </p>
      </div>
    </div>
  );
}

function StepTitle({ n, children }) {
  return (
    <p className="flex items-center gap-2 text-sm font-black text-ink">
      <span className="grid h-6 w-6 place-items-center rounded-lg bg-brand-50 text-[11px] text-brand">{n}</span>
      {children}
    </p>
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
