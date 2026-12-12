"use client";

import { Banknote, BadgeCheck, CalendarDays, Check, Info, Lock, ShieldCheck } from "lucide-react";
import { EXCLUSIVITY_DAY_OPTIONS, MAX_EXCLUSIVITY_DAYS, MIN_CUSTOM_EXCLUSIVITY_DAYS } from "@/data/listingForms";

function money(n) {
  return n == null ? "—" : `${new Intl.NumberFormat("en-RW").format(n)} Rwf`;
}

function percent(n) {
  return n == null ? "—" : `${(n * 100).toFixed(n * 100 % 1 === 0 ? 0 : 1)}%`;
}

function addDays(isoDate, days) {
  if (!isoDate || !days) return null;
  const d = new Date(`${isoDate}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return null;
  d.setUTCDate(d.getUTCDate() + Number(days));
  return d.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
}

/**
 * Model selection, posting fee and Model A terms (forms: "System Task 1 / 2").
 *
 * - Model B only: the posting-fee option and duration, with the auto-applied
 *   duration discount.
 * - Both models: the owner must actively choose — nothing is pre-selected.
 * - Model A: the exclusivity period ("GetOwnerInfo rights") in days with a
 *   start date, and for real-estate rentals the commission option.
 */
export default function ModelSelection({
  decision,
  comparison,
  durations = [1, 2, 3, 6, 12],
  durationDiscounts = {},
  quantity,
  categoryName,
  form,
  set,
}) {
  if (!decision || !comparison) {
    return (
      <p className="text-sm font-semibold text-ink-faint">
        Enter a price on the "Filters & location" step to see which model applies.
      </p>
    );
  }

  const { modelA, modelB, choiceRequired, forcedModel } = comparison;
  const fee = modelB.fee;
  const value = form.modelChoice;
  const effective = choiceRequired ? value : decision.model;
  const showB = effective === "B";
  const showA = effective === "A";

  return (
    <div className="space-y-5">
      {choiceRequired ? (
        <>
          <div className="flex items-start gap-3 rounded-xl border border-brand/30 bg-brand-50 px-4 py-3">
            <Info className="mt-0.5 h-5 w-5 shrink-0 text-brand" />
            <div>
              <p className="text-sm font-bold text-ink">This listing qualifies for both Model A and Model B.</p>
              <p className="mt-0.5 text-xs font-semibold text-ink-soft">
                {decision.eligibilityReason} Choose one before any payment is requested — you cannot continue until you pick.
              </p>
            </div>
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <ModelCard
              id="B"
              selected={value === "B"}
              onSelect={() => set({ modelChoice: "B" })}
              icon={Banknote}
              title="Model B — Paid listing"
              subtitle="No marketing fee"
              headline={money(fee?.total)}
              points={[
                "Pay a listing fee upfront.",
                "No marketing fee is charged on closed deals.",
                "Non-exclusive.",
                "Listing activates after payment and admin approval.",
              ]}
            />
            <ModelCard
              id="A"
              selected={value === "A"}
              onSelect={() => set({ modelChoice: "A" })}
              icon={ShieldCheck}
              title="Model A — Marketing Fee only"
              subtitle="Exclusive"
              headline="No listing fee"
              points={[
                "No listing fee.",
                modelA.rentPlans ? "Marketing Fee on a closed deal (two options for rentals)." : `Marketing Fee on a closed deal: ${percent(modelA.commissionPercent)} of the final sale price.`,
                "Exclusive marketing rights granted to GetOwnerInfo.",
                "Listing activates after admin approval.",
              ]}
            />
          </div>
        </>
      ) : (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-4">
          <p className="inline-flex items-center gap-1.5 text-xs font-black uppercase tracking-wide text-amber-800">
            <Lock className="h-3.5 w-3.5" /> Automatically determined
          </p>
          <p className="mt-2 font-display text-xl font-bold text-ink">
            Model {decision.model} — {decision.model === "A" ? "Marketing Fee only, exclusive" : "Paid listing, no marketing fee"}
          </p>
          <p className="mt-1 text-sm font-semibold text-ink-soft">{decision.eligibilityReason}</p>
          {forcedModel && (
            <p className="mt-1 text-xs font-semibold text-ink-faint">
              {categoryName} listings only use Model {forcedModel}, so no model selection is shown.
            </p>
          )}
        </div>
      )}

      {showB && fee && (
        <div className="space-y-4 rounded-xl border border-line bg-surface p-4">
          <div>
            <p className="text-xs font-black uppercase tracking-wide text-brand">Listing fee (VAT 18% inclusive)</p>
            <p className="mt-1 text-xs font-semibold text-ink-faint">Prices shown are per month.</p>
          </div>

          <div className="grid gap-2">
            {modelB.tiers.map((tier, i) => {
              const auto = modelB.tierMode !== "choice";
              const active = auto ? fee.tierIndex === i : form.feeTierIndex === i;
              return (
                <button
                  key={tier.label}
                  type="button"
                  disabled={auto}
                  onClick={() => set({ feeTierIndex: i })}
                  aria-pressed={active}
                  className={`flex items-center justify-between gap-3 rounded-xl border px-4 py-3 text-left text-sm transition ${
                    active ? "border-brand bg-brand-50" : "border-line bg-surface"
                  } ${auto ? "cursor-default" : "hover:border-brand/40"} ${auto && !active ? "opacity-60" : ""}`}
                >
                  <span className="flex items-center gap-2.5">
                    <span className={`grid h-5 w-5 place-items-center rounded-full border-2 ${active ? "border-brand bg-brand text-white" : "border-line"}`}>
                      {active && <Check className="h-3 w-3" />}
                    </span>
                    <span className="font-bold text-ink">{tier.label}</span>
                  </span>
                  <span className="font-display font-bold text-ink">{money(tier.monthly)}</span>
                </button>
              );
            })}
            {modelB.tierMode !== "choice" && (
              <p className="text-xs font-semibold text-ink-faint">
                Selected automatically from the {quantity || 1} unit(s) / listing(s) you entered.
              </p>
            )}
          </div>

          <div>
            <p className="text-sm font-bold text-ink">Listing duration <span className="text-red-600">*</span></p>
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

          <dl className="grid gap-2 border-t border-line pt-3 text-sm">
            <Line label="Monthly rate" value={money(fee.baseMonthlyFee)} />
            <Line label={`Duration (${fee.months} month${fee.months === 1 ? "" : "s"})`} value={money(fee.grossBeforeDiscount)} />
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
          <p className="text-xs font-semibold text-ink-faint">
            After you sign the declaration you are taken to AfriPay to pay. The listing then waits for admin review (within 24 hours).
          </p>
        </div>
      )}

      {showA && (
        <div className="space-y-4 rounded-xl border border-emerald-200 bg-emerald-50/60 p-4">
          <div>
            <p className="text-xs font-black uppercase tracking-wide text-emerald-800">Model A — marketing fee on closed deal (VAT 18% inclusive)</p>
            {modelA.rentPlans ? (
              <p className="mt-1 text-xs font-semibold text-ink-soft">For rent — choose one option.</p>
            ) : (
              <p className="mt-1 font-display text-lg font-bold text-ink">{percent(modelA.commissionPercent)} of the final sale price</p>
            )}
          </div>

          {modelA.rentPlans && (
            <div className="grid gap-3 sm:grid-cols-2">
              {Object.entries(modelA.rentPlans).map(([key, plan]) => {
                const active = form.commissionPlan === key;
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => set({ commissionPlan: key })}
                    aria-pressed={active}
                    className={`rounded-xl border-2 p-4 text-left transition ${active ? "border-brand bg-surface shadow-soft" : "border-line bg-surface hover:border-brand/40"}`}
                  >
                    <p className="flex items-center gap-2 text-sm font-bold text-ink">
                      <span className={`grid h-5 w-5 place-items-center rounded-full border-2 ${active ? "border-brand bg-brand text-white" : "border-line"}`}>
                        {active && <Check className="h-3 w-3" />}
                      </span>
                      {plan.label}
                    </p>
                    <ul className="mt-2 grid gap-1 text-xs font-semibold text-ink-soft">
                      {plan.lines.map((line) => <li key={line}>• {line}</li>)}
                    </ul>
                  </button>
                );
              })}
            </div>
          )}
          <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink-faint">
            <Lock className="h-3.5 w-3.5" /> The marketing fee option is locked after admin approval.
          </p>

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
