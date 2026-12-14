"use client";

import { Banknote, BadgeCheck, CalendarDays, Check, Info, Lock, ShieldCheck } from "lucide-react";
import { EXCLUSIVITY_DAY_OPTIONS, MAX_EXCLUSIVITY_DAYS, MIN_CUSTOM_EXCLUSIVITY_DAYS } from "@/data/listingForms";

function money(n) {
  return n == null ? "—" : `${new Intl.NumberFormat("en-RW").format(n)} Rwf`;
}

function percent(n) {
  if (n == null) return "—";
  const v = n * 100;
  return `${Number.isInteger(Math.round(v * 100) / 100) ? Math.round(v) : (Math.round(v * 100) / 100).toFixed(2)}%`;
}

function addDays(isoDate, days) {
  if (!isoDate || !days) return null;
  const d = new Date(`${isoDate}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return null;
  d.setUTCDate(d.getUTCDate() + Number(days));
  return d.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
}

/**
 * Model & fee step (approved pricing, version 2026-12-14).
 *
 * - Eligible single assets: the owner picks Model A or Model B; nothing is
 *   pre-selected. Everyone else gets Model B, and Model A is hidden.
 * - Model B: duration with its discount, and the full calculation (price-based
 *   and quantity-based monthly fees, their average, months, discount). Above
 *   the automatic limits it is a custom quote — no amount is shown or charged.
 * - Model A: the estimated Marketing Fee (paid only after a verified deal),
 *   the rental contract length, and the exclusivity period.
 * All figures come from the server's estimate and are recalculated on submit.
 */
export const MODEL_A_LINE = "Model A: List first. Pay after success. List without paying upfront, and pay a Marketing Fee only after a verified successful sale or rental.";
export const MODEL_B_LINE = "Model B: Know your cost from day one. Choose your advertising duration, pay upfront with any duration discount, and owe no Marketing Fee when the deal closes.";

export default function ModelSelection({
  decision,
  comparison,
  durations = [1, 2, 3, 6, 12],
  durationDiscounts = {},
  categoryName,
  form,
  set,
}) {
  if (!decision || !comparison) {
    return (
      <p className="text-sm font-semibold text-ink-faint">
        Enter the price and the number of listings on the "Filters & location" step to see your options.
      </p>
    );
  }

  const { modelA, modelB, choiceRequired } = comparison;
  const fee = modelB.fee || {};
  const estimate = modelA.estimate;
  const value = form.modelChoice;
  const confirmB = !choiceRequired && form.modelLost && value !== "B";
  const effective = choiceRequired ? value : confirmB ? null : decision.model;
  const showB = effective === "B";
  const showA = effective === "A";
  const rental = form.transactionType === "rent";

  return (
    <div className="space-y-5">
      {/* The two model definitions, side by side, as the blueprint asks. */}
      <div className="grid gap-2 rounded-xl border border-line bg-panel/60 p-4 text-xs font-semibold leading-relaxed text-ink-soft sm:grid-cols-2">
        <p><strong className="text-ink">Model A · List first. Pay after success.</strong> List without paying upfront. Pay a Marketing Fee only after a verified successful sale or rental.</p>
        <p><strong className="text-ink">Model B · Know your cost from day one.</strong> Pay upfront for the duration you choose, with duration discounts, and owe no Marketing Fee when the deal closes.</p>
        <p className="sm:col-span-2 text-ink-faint">Model A is offered only to eligible owners. Neither model guarantees a buyer, tenant, sale or rental. All amounts are in RWF and include 18% VAT.</p>
      </div>

      {choiceRequired ? (
        <>
          <div className="flex items-start gap-3 rounded-xl border border-brand/30 bg-brand-50 px-4 py-3">
            <Info className="mt-0.5 h-5 w-5 shrink-0 text-brand" />
            <div>
              <p className="text-sm font-bold text-ink">This listing qualifies for both Model A and Model B.</p>
              <p className="mt-0.5 text-xs font-semibold text-ink-soft">
                {decision.eligibilityReason} Choose one before any payment is requested.
              </p>
            </div>
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <ModelCard
              id="A"
              selected={value === "A"}
              onSelect={() => set({ modelChoice: "A", modelLost: false })}
              icon={ShieldCheck}
              title="Model A · List first"
              subtitle="Pay after success"
              headline="No upfront fee"
              points={[
                estimate
                  ? `Marketing Fee about ${money(estimate.fee)} (${percent(estimate.effectiveRate)}) after a verified ${rental ? "rental" : "sale"}.`
                  : "Marketing Fee after a verified sale or rental.",
                "Calculated on the final verified value, not the asking price.",
                "Exclusive marketing rights for the period you choose.",
                "Listing activates after admin approval.",
              ]}
            />
            <ModelCard
              id="B"
              selected={value === "B"}
              onSelect={() => set({ modelChoice: "B", modelLost: false })}
              icon={Banknote}
              title="Model B · Know your cost"
              subtitle="Pay upfront, no fee after the deal"
              headline={fee.ok ? money(fee.total) : fee.quote ? "Custom quote" : "—"}
              points={[
                fee.ok ? `${fee.months} month${fee.months === 1 ? "" : "s"}${fee.discountRate ? `, ${percent(fee.discountRate)} off` : ""}.` : fee.quoteReason || fee.error || "",
                "No Marketing Fee when the deal closes.",
                "Listing activates after payment and admin approval.",
              ].filter(Boolean)}
            />
          </div>
        </>
      ) : (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-4">
          <p className="inline-flex items-center gap-1.5 text-xs font-black uppercase tracking-wide text-amber-800">
            <Lock className="h-3.5 w-3.5" /> Model B for this listing
          </p>
          <p className="mt-2 font-display text-xl font-bold text-ink">Model B — Know your cost from day one</p>
          <p className="mt-1 text-sm font-semibold text-ink-soft">{decision.eligibilityReason}</p>
          {confirmB && (
            <div className="mt-3 rounded-lg border border-amber-300 bg-white p-3">
              <p className="text-sm font-bold text-ink">Your changes took this listing out of Model A.</p>
              <p className="mt-0.5 text-xs font-semibold text-ink-soft">
                Model A had no upfront fee; Model B is paid upfront. Review the fee below and confirm to continue.
              </p>
              <button type="button" className="btn-primary mt-2" onClick={() => set({ modelChoice: "B", modelLost: false })}>
                Continue with Model B
              </button>
            </div>
          )}
        </div>
      )}

      {(showB || confirmB) && (
        <div className="space-y-4 rounded-xl border border-line bg-surface p-4">
          <div>
            <p className="text-xs font-black uppercase tracking-wide text-brand">Model B advertising fee (VAT 18% included)</p>
            <p className="mt-1 text-xs font-semibold text-ink-faint">{MODEL_B_LINE}</p>
          </div>

          <div>
            <p className="text-sm font-bold text-ink">Advertising duration <span className="text-red-600">*</span></p>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {durations.map((m) => {
                const discount = durationDiscounts[m] ?? durationDiscounts[String(m)] ?? 0;
                const active = Number(form.durationMonths) === m;
                return (
                  <button
                    key={m}
                    type="button"
                    onClick={() => set({ durationMonths: m })}
                    aria-pressed={active}
                    className={`rounded-lg border px-3 py-1.5 text-xs font-bold transition ${
                      active ? "border-brand bg-brand text-white" : "border-line bg-surface text-ink-soft hover:border-brand/40 hover:text-brand"
                    }`}
                  >
                    {m} month{m === 1 ? "" : "s"}
                    <span className={active ? "ml-1 text-white/80" : discount > 0 ? "ml-1 text-emerald-600" : "ml-1 text-ink-faint"}>
                      {discount > 0 ? `−${percent(discount)}` : "(no discount)"}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {fee.quote ? (
            <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
              <p className="font-bold">Custom quote</p>
              <p className="mt-1">{fee.quoteReason} Submit the listing and our team will send you a price. Nothing is charged until you accept it.</p>
            </div>
          ) : fee.ok ? (
            <dl className="grid gap-2 border-t border-line pt-3 text-sm">
              {fee.priceComponent != null && <Line label="Price-based monthly fee" value={money(fee.priceComponent)} />}
              <Line label="Quantity-based monthly fee" value={money(fee.quantityComponent)} />
              <Line label={fee.priceComponent != null ? "Monthly advertising fee (average)" : "Monthly advertising fee (positions)"} value={money(fee.monthly)} />
              <Line label={`× ${fee.months} month${fee.months === 1 ? "" : "s"}`} value={money(fee.grossBeforeDiscount)} />
              <Line
                label="Duration discount (auto-applied)"
                value={fee.discountRate > 0 ? `−${percent(fee.discountRate)} (−${money(fee.grossBeforeDiscount - fee.total)})` : "None"}
                tone={fee.discountRate > 0 ? "good" : undefined}
              />
              <Line label="VAT included (18%)" value={money(fee.vatPortion)} muted />
              <div className="flex items-center justify-between border-t border-line pt-2">
                <dt className="font-display text-base font-bold text-ink">Amount payable</dt>
                <dd className="font-display text-xl font-bold text-brand">{money(fee.total)}</dd>
              </div>
            </dl>
          ) : (
            <p className="text-sm font-semibold text-red-700">{fee.error}</p>
          )}
          {fee.ok && (
            <p className="text-xs font-semibold text-ink-faint">
              After you sign the declaration you are taken to AfriPay to pay. The listing then waits for admin review (within 24 hours).
            </p>
          )}
        </div>
      )}

      {showA && (
        <div className="space-y-4 rounded-xl border border-emerald-200 bg-emerald-50/60 p-4">
          <div>
            <p className="text-xs font-black uppercase tracking-wide text-emerald-800">Model A Marketing Fee (VAT 18% included)</p>
            <p className="mt-1 text-xs font-semibold text-ink-soft">{MODEL_A_LINE}</p>
          </div>

          {rental && (
            <label className="block max-w-xs">
              <span className="label">Expected rental contract length (months)</span>
              <input
                type="number"
                min="1"
                max="120"
                className="input"
                placeholder="e.g. 12"
                value={form.contractMonths}
                onChange={(e) => set({ contractMonths: e.target.value === "" ? "" : Number(e.target.value) })}
              />
              <span className="mt-1 block text-xs text-ink-faint">The Marketing Fee uses the full signed contract. This is an estimate only.</span>
            </label>
          )}

          {estimate && (
            <dl className="grid gap-2 rounded-lg border border-emerald-200 bg-white p-3 text-sm">
              <Line label="Calculation basis" value={estimate.basis} />
              <Line label="Effective Marketing Fee rate" value={percent(estimate.effectiveRate)} />
              <div className="flex items-center justify-between border-t border-line pt-2">
                <dt className="font-display text-base font-bold text-ink">Estimated Marketing Fee</dt>
                <dd className="font-display text-xl font-bold text-emerald-700">{money(estimate.fee)}</dd>
              </div>
              <p className="text-xs font-semibold text-ink-faint">
                Payable only after a verified {rental ? "rental" : "sale"}, on the final verified {rental ? "contract" : "sale price"} — not the asking price. Nothing is charged now.
              </p>
            </dl>
          )}

          <div>
            <p className="text-sm font-bold text-ink">Exclusivity duration = GetOwnerInfo rights <span className="text-red-600">*</span></p>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {EXCLUSIVITY_DAY_OPTIONS.map((d) => {
                const active = !form.exclusivityCustom && Number(form.exclusivityDays) === d;
                return (
                  <button
                    key={d}
                    type="button"
                    onClick={() => set({ exclusivityDays: d, exclusivityCustom: false })}
                    aria-pressed={active}
                    className={`rounded-lg border px-3 py-1.5 text-xs font-bold transition ${active ? "border-brand bg-brand text-white" : "border-line bg-surface text-ink-soft hover:border-brand/40"}`}
                  >
                    {d} days
                  </button>
                );
              })}
              <button
                type="button"
                onClick={() => set({ exclusivityCustom: true, exclusivityDays: "" })}
                aria-pressed={form.exclusivityCustom}
                className={`rounded-lg border px-3 py-1.5 text-xs font-bold transition ${form.exclusivityCustom ? "border-brand bg-brand text-white" : "border-line bg-surface text-ink-soft hover:border-brand/40"}`}
              >
                Custom (more than 180 days)
              </button>
            </div>
            {form.exclusivityCustom && (
              <label className="mt-3 flex max-w-xs items-center gap-2 text-sm font-semibold text-ink-soft">
                <input
                  type="number"
                  min={MIN_CUSTOM_EXCLUSIVITY_DAYS}
                  max={MAX_EXCLUSIVITY_DAYS}
                  className="input"
                  value={form.exclusivityDays}
                  aria-invalid={Boolean(form.exclusivityDays) && (form.exclusivityDays < MIN_CUSTOM_EXCLUSIVITY_DAYS || form.exclusivityDays > MAX_EXCLUSIVITY_DAYS)}
                  onChange={(e) => set({ exclusivityDays: e.target.value === "" ? "" : Number(e.target.value) })}
                />
                days
              </label>
            )}
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block">
              <span className="label">Start date <span className="text-red-600">*</span></span>
              <span className="input-wrap">
                <CalendarDays className="h-4 w-4 shrink-0 text-ink-faint" />
                <input
                  type="date"
                  className="min-w-0 flex-1 bg-transparent text-base font-semibold text-ink outline-none lg:text-sm"
                  min={new Date().toISOString().slice(0, 10)}
                  value={form.exclusivityStart}
                  onChange={(e) => set({ exclusivityStart: e.target.value })}
                />
              </span>
            </label>
            <div>
              <span className="label">End date</span>
              <p className="rounded-xl border border-line bg-panel/60 px-3 py-2.5 text-sm font-bold text-ink">
                {addDays(form.exclusivityStart, form.exclusivityDays) || "Calculated by the system"}
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function Line({ label, value, muted, tone }) {
  return (
    <div className="flex items-center justify-between gap-4">
      <dt className={muted ? "text-ink-faint" : "text-ink-soft"}>{label}</dt>
      <dd className={`font-bold ${tone === "good" ? "text-emerald-700" : muted ? "text-ink-faint" : "text-ink"}`}>{value}</dd>
    </div>
  );
}

function ModelCard({ id, selected, onSelect, icon: Icon, title, subtitle, headline, points }) {
  return (
    <button
      type="button"
      onClick={onSelect}
      aria-pressed={selected}
      className={`flex h-full flex-col rounded-2xl border-2 p-5 text-left transition ${
        selected ? "border-brand bg-brand-50 shadow-soft" : "border-line bg-surface hover:-translate-y-0.5 hover:border-brand/40 hover:shadow-soft"
      }`}
    >
      <div className="flex items-start justify-between gap-3">
        <span className={`grid h-11 w-11 shrink-0 place-items-center rounded-xl ${selected ? "bg-brand text-white" : "bg-brand-50 text-brand"}`}>
          <Icon className="h-5 w-5" />
        </span>
        <span className={`grid h-6 w-6 shrink-0 place-items-center rounded-full border-2 ${selected ? "border-brand bg-brand text-white" : "border-line"}`}>
          {selected && <Check className="h-3.5 w-3.5" />}
        </span>
      </div>
      <p className="mt-3 font-display text-lg font-bold text-ink">{title}</p>
      <p className="text-xs font-semibold text-ink-soft">{subtitle}</p>
      <p className="mt-3 font-display text-2xl font-bold text-brand">{headline}</p>
      <ul className="mt-3 grid gap-1.5 border-t border-line pt-3 text-xs font-semibold text-ink-soft">
        {points.map((p) => (
          <li key={p} className="flex gap-1.5">
            <BadgeCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-brand" />
            {p}
          </li>
        ))}
      </ul>
      <span className={`mt-4 block rounded-lg px-3 py-2 text-center text-xs font-black ${selected ? "bg-brand text-white" : "bg-panel text-ink-soft"}`}>
        {selected ? `Model ${id} selected` : `Choose Model ${id}`}
      </span>
    </button>
  );
}
