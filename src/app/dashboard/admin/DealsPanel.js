"use client";

import { useEffect, useState } from "react";
import { formatRwf, formatDate } from "@/lib/format";
import { useToast } from "@/components/ui/Toast";
import { StatusBadge } from "@/components/ui/Badge";
import { SectionHeading } from "@/components/ui/Dashboard";
import EmptyState from "@/components/ui/EmptyState";

/**
 * Model A deals reported by owners. A report is not a charge: the admin checks
 * the final value (and the signed contract for rentals) here, and only then is
 * the Marketing Fee invoiced — calculated on the server from the verified values.
 */
export default function DealsPanel() {
  const { toast } = useToast();
  const [deals, setDeals] = useState(null);
  const [busy, setBusy] = useState("");
  const [drafts, setDrafts] = useState({});

  async function load() {
    const res = await fetch("/api/admin/deals");
    const j = await res.json();
    setDeals(j.data?.deals || []);
  }
  useEffect(() => {
    load();
  }, []);

  const draftFor = (d) => drafts[d.id] || { finalAmount: d.finalAmount ?? "", contractMonths: d.contractMonths ?? "", note: "" };
  const setDraft = (d, patch) => setDrafts((all) => ({ ...all, [d.id]: { ...draftFor(d), ...patch } }));

  async function openProof(p) {
    const res = await fetch(`/api/admin/media/signed?publicId=${encodeURIComponent(p.publicId)}&resourceType=${encodeURIComponent(p.resourceType)}`);
    const j = await res.json();
    if (j.success && j.data?.url) window.open(j.data.url, "_blank", "noopener,noreferrer");
    else toast(j.error || "Could not open the document", { type: "error" });
  }

  async function decide(d, action) {
    const f = draftFor(d);
    setBusy(d.id);
    try {
      const body =
        action === "verify"
          ? {
              action,
              finalAmount: Number(f.finalAmount),
              ...(d.dealOutcome === "rented" ? { contractMonths: Number(f.contractMonths) } : {}),
              note: f.note,
            }
          : { action, note: f.note };
      const res = await fetch(`/api/admin/deals/${d.id}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const j = await res.json();
      if (!j.success) throw new Error(j.error || Object.values(j.issues || {}).flat().join(", "));
      toast(action === "verify" ? `Verified — ${formatRwf(j.data.deal.total)} invoiced` : "Report rejected", { type: "success" });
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
        title="Deals to verify"
        description="Check the final sale price, or the monthly rent and full signed contract length, before the Marketing Fee is invoiced."
      />
      {deals === null ? (
        <p className="text-sm text-ink-faint">Loading…</p>
      ) : deals.length === 0 ? (
        <EmptyState title="No reported deals" hint="Model A deals appear here when an owner reports a sale or rental." />
      ) : (
        <ul className="grid gap-3">
          {deals.map((d) => {
            const f = draftFor(d);
            const pending = d.status === "pending_verification";
            const rental = d.dealOutcome === "rented";
            return (
              <li key={d.id} className="card !p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-semibold text-ink">{d.listing?.title || "(listing removed)"}</p>
                    <p className="text-xs text-ink-faint">
                      {d.owner?.name} · {d.owner?.email} {d.owner?.phone ? `· ${d.owner.phone}` : ""}
                    </p>
                  </div>
                  <StatusBadge status={d.status} />
                </div>
                <dl className="mt-2 grid gap-x-6 gap-y-1 text-sm sm:grid-cols-4">
                  <Item k="Outcome" v={rental ? "Rented" : "Sold"} />
                  <Item k={rental ? "Reported monthly rent" : "Reported final price"} v={formatRwf(d.finalAmount)} />
                  {rental && <Item k="Contract" v={`${d.contractMonths || "—"} months`} />}
                  <Item k="Asking price" v={d.listing?.askingPrice ? formatRwf(d.listing.askingPrice) : "—"} />
                  <Item k={pending ? "Estimated fee" : "Marketing Fee"} v={`${formatRwf(d.total)} (${((d.effectiveRate || 0) * 100).toFixed(2)}%)`} />
                  <Item k="Reported" v={formatDate(d.createdAt)} />
                </dl>
                {d.proof.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-2">
                    {d.proof.map((p, i) => (
                      <button key={p.publicId} className="btn-outline min-h-9 px-3 py-1 text-xs" onClick={() => openProof(p)}>
                        Signed document {i + 1}
                      </button>
                    ))}
                  </div>
                )}
                {pending && (
                  <div className={`mt-3 grid gap-2 border-t border-line pt-3 sm:items-end ${rental ? "sm:grid-cols-[1fr_8rem_1.5fr_auto_auto]" : "sm:grid-cols-[1fr_1.5fr_auto_auto]"}`}>
                    <label className="block">
                      <span className="label">{rental ? "Verified monthly rent" : "Verified final price"}</span>
                      <input type="number" min="1" className="input" value={f.finalAmount} onChange={(e) => setDraft(d, { finalAmount: e.target.value })} />
                    </label>
                    {rental && (
                      <label className="block">
                        <span className="label">Contract months</span>
                        <input type="number" min="1" className="input" value={f.contractMonths} onChange={(e) => setDraft(d, { contractMonths: e.target.value })} />
                      </label>
                    )}
                    <label className="block">
                      <span className="label">Note</span>
                      <input className="input" value={f.note} onChange={(e) => setDraft(d, { note: e.target.value })} />
                    </label>
                    <button
                      className="btn-primary"
                      disabled={busy === d.id || !(Number(f.finalAmount) > 0) || (rental && !(Number(f.contractMonths) > 0))}
                      onClick={() => decide(d, "verify")}
                    >
                      Verify & invoice
                    </button>
                    <button className="btn-outline" disabled={busy === d.id || f.note.trim().length < 3} onClick={() => decide(d, "reject")}>
                      Reject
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
