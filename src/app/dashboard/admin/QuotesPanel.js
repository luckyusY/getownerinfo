"use client";

import { useEffect, useState } from "react";
import { formatRwf, formatDate } from "@/lib/format";
import { useToast } from "@/components/ui/Toast";
import { StatusBadge } from "@/components/ui/Badge";
import { SectionHeading } from "@/components/ui/Dashboard";
import EmptyState from "@/components/ui/EmptyState";
import { SCHEDULES } from "@/lib/pricingPolicy";

/**
 * Custom quotes: Model B listings above the published limits. Nothing is
 * charged until an amount is approved here; the owner then pays exactly that
 * amount through the normal AfriPay checkout.
 */
export default function QuotesPanel() {
  const { toast } = useToast();
  const [quotes, setQuotes] = useState(null);
  const [busy, setBusy] = useState("");
  const [drafts, setDrafts] = useState({}); // id -> { amount, validDays, note }

  async function load() {
    const res = await fetch("/api/admin/quotes");
    const j = await res.json();
    setQuotes(j.data?.quotes || []);
  }
  useEffect(() => {
    load();
  }, []);

  const draft = (id) => drafts[id] || { amount: "", validDays: 14, note: "" };
  const setDraft = (id, patch) => setDrafts((d) => ({ ...d, [id]: { ...draft(id), ...patch } }));

  async function decide(id, action) {
    const d = draft(id);
    setBusy(id);
    try {
      const body =
        action === "approve"
          ? { action, amount: Math.round(Number(d.amount)), validDays: Number(d.validDays) || 14, note: d.note }
          : { action, note: d.note };
      const res = await fetch(`/api/admin/quotes/${id}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const j = await res.json();
      if (!j.success) throw new Error(j.error || Object.values(j.issues || {}).flat().join(", "));
      toast(action === "approve" ? "Quote approved and sent to the owner" : "Quote declined", { type: "success" });
      await load();
    } catch (err) {
      toast(err.message, { type: "error" });
    } finally {
      setBusy("");
    }
  }

  return (
    <section className="mt-10">
      <SectionHeading
        title="Custom quotes"
        description="Listings with more than 20 units or positions, or a price above the top published reference. Approve a VAT-inclusive amount; the owner pays it at checkout."
      />
      {quotes === null ? (
        <p className="text-sm text-ink-faint">Loading…</p>
      ) : quotes.length === 0 ? (
        <EmptyState title="No quote requests" hint="Requests appear here when a listing is above the automatic pricing limits." />
      ) : (
        <ul className="grid gap-3">
          {quotes.map((q) => {
            const d = draft(q.id);
            const pending = q.status === "pending";
            return (
              <li key={q.id} className="card !p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-semibold text-ink">{q.listing?.title || "(listing removed)"}</p>
                    <p className="text-xs text-ink-faint">
                      {q.owner?.name} · {q.owner?.email} {q.owner?.phone ? `· ${q.owner.phone}` : ""}
                    </p>
                  </div>
                  <StatusBadge status={q.status} />
                </div>
                <p className="mt-2 text-sm font-semibold text-amber-800">{q.reason}</p>
                <dl className="mt-2 grid gap-x-6 gap-y-1 text-sm sm:grid-cols-4">
                  <Item k="Schedule" v={SCHEDULES[q.schedule]?.label || q.schedule} />
                  <Item k="Price" v={q.inputs?.price ? formatRwf(q.inputs.price) : "—"} />
                  <Item k="Units / positions" v={q.inputs?.quantity} />
                  <Item k="Months" v={q.inputs?.months} />
                  <Item k="Requested" v={formatDate(q.createdAt)} />
                  {q.approvedAmount != null && <Item k="Approved" v={formatRwf(q.approvedAmount)} />}
                  {q.expiresAt && <Item k="Valid until" v={formatDate(q.expiresAt)} />}
                  {q.adminNote && <Item k="Note" v={q.adminNote} />}
                </dl>
                {pending && (
                  <div className="mt-3 grid gap-2 border-t border-line pt-3 sm:grid-cols-[1fr_8rem_1.5fr_auto_auto] sm:items-end">
                    <label className="block">
                      <span className="label">Amount (RWF, VAT incl.)</span>
                      <input type="number" min="1" className="input" value={d.amount} onChange={(e) => setDraft(q.id, { amount: e.target.value })} />
                    </label>
                    <label className="block">
                      <span className="label">Valid (days)</span>
                      <input type="number" min="1" max="90" className="input" value={d.validDays} onChange={(e) => setDraft(q.id, { validDays: e.target.value })} />
                    </label>
                    <label className="block">
                      <span className="label">Note to owner</span>
                      <input className="input" value={d.note} onChange={(e) => setDraft(q.id, { note: e.target.value })} />
                    </label>
                    <button className="btn-primary" disabled={busy === q.id || !(Number(d.amount) > 0)} onClick={() => decide(q.id, "approve")}>
                      Approve
                    </button>
                    <button className="btn-outline" disabled={busy === q.id || d.note.trim().length < 3} onClick={() => decide(q.id, "decline")}>
                      Decline
                    </button>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

function Item({ k, v }) {
  return (
    <div>
      <dt className="text-[11px] font-black uppercase tracking-wide text-ink-faint">{k}</dt>
      <dd className="font-semibold text-ink">{v ?? "—"}</dd>
    </div>
  );
}
