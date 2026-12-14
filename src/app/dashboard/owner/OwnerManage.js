"use client";

import { useEffect, useState } from "react";
import { formatRwf } from "@/lib/format";
import { useToast } from "@/components/ui/Toast";
import { StatusBadge } from "@/components/ui/Badge";
import { SectionHeading, Table, Tr, Td } from "@/components/ui/Dashboard";
import EmptyState from "@/components/ui/EmptyState";
import { fileToUploadDataUrl } from "@/lib/uploadFile";

// Only a verified Marketing Fee is a bill; a reported deal is checked first.
const PAYABLE_FEE = ["invoiced", "overdue"];
import { AlertTriangle, Banknote, Eye, FileText, MessageSquareText, Pencil, Plus, ShieldCheck, Trash2 } from "lucide-react";

const REPORTABLE = ["active", "under_negotiation"];
// A draft (or a rejected listing) is still a form the owner can reopen.
const EDITABLE = ["draft", "rejected"];

/**
 * Seller workspace list.
 *
 * @param {object} props
 *   - status: only show listings in this status ("sold" also covers "rented")
 *   - showListings / showFinance: which sections this page is responsible for,
 *     so /dashboard/listings and /dashboard/invoices can each render one half.
 */
export default function OwnerManage({ status = null, showListings = true, showFinance = true }) {
  const { toast } = useToast();
  const [listings, setListings] = useState([]);
  const [commissions, setCommissions] = useState([]);
  const [penalties, setPenalties] = useState([]);
  const [loading, setLoading] = useState(true);
  const [reportFor, setReportFor] = useState(null);
  const [outcome, setOutcome] = useState("sold");
  const [finalAmount, setFinalAmount] = useState("");
  const [contractMonths, setContractMonths] = useState("12");
  // Signed sale / rental documents for a Model A deal report (private uploads).
  const [dealProof, setDealProof] = useState([]);
  const [uploadingProof, setUploadingProof] = useState(false);
  const [busy, setBusy] = useState(false);

  async function load() {
    setLoading(true);
    const [l, c, p] = await Promise.all([
      fetch("/api/listings/mine").then((r) => r.json()),
      fetch("/api/commissions/mine").then((r) => r.json()),
      fetch("/api/penalties/mine").then((r) => r.json()),
    ]);
    setListings(l.data?.listings || []);
    setCommissions(c.data?.commissions || []);
    setPenalties(p.data?.penalties || []);
    setLoading(false);
  }
  useEffect(() => { load(); }, []);

  async function submitOutcome(id) {
    setBusy(true);
    try {
      const body = { outcome };
      if (outcome !== "not_concluded") body.finalAmount = Number(finalAmount);
      if (outcome === "rented" && contractMonths) body.contractMonths = Number(contractMonths);
      if (dealProof.length) body.proof = dealProof;
      const res = await fetch(`/api/listings/${id}/outcome`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const j = await res.json();
      if (!j.success) throw new Error(j.error);
      toast(j.data?.commission ? "Deal reported — we will verify it before the Marketing Fee is invoiced" : "Deal outcome recorded", { type: "success" });
      setReportFor(null);
      setFinalAmount("");
      setDealProof([]);
      await load();
    } catch (err) {
      toast(err.message, { type: "error" });
    } finally {
      setBusy(false);
    }
  }

  async function uploadDealProof(e) {
    const files = Array.from(e.target.files || []);
    e.target.value = "";
    if (!files.length) return;
    setUploadingProof(true);
    try {
      const added = [];
      for (const file of files) {
        const res = await fetch("/api/upload", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ file: await fileToUploadDataUrl(file), kind: "proof" }),
        });
        const j = await res.json().catch(() => null);
        if (!j?.success) throw new Error(j?.error || "Upload failed");
        added.push({ publicId: j.data.publicId, resourceType: j.data.resourceType || "image" });
      }
      setDealProof((p) => [...p, ...added].slice(0, 5));
    } catch (err) {
      toast(err.message, { type: "error" });
    } finally {
      setUploadingProof(false);
    }
  }

  // Pay an administrator-approved custom quote through AfriPay. The server
  // takes the amount from the approved quote, not from this page.
  async function payQuote(listing) {
    setBusy(true);
    try {
      const res = await fetch(`/api/listings/${listing.id}/pay-quote`, { method: "POST" });
      const j = await res.json();
      if (!j.success) throw new Error(j.error);
      if (j.data?.redirectUrl) {
        window.location.assign(j.data.redirectUrl);
        return;
      }
      toast(j.data?.paid ? "Quote paid — your listing is now in review" : "Payment started", { type: "success" });
      await load();
    } catch (err) {
      toast(err.message, { type: "error" });
    } finally {
      setBusy(false);
    }
  }

  async function deleteDraft(listing) {
    if (!window.confirm(`Delete “${listing.title}”? This cannot be undone.`)) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/listings/${listing.id}`, { method: "DELETE" });
      const j = await res.json();
      if (!j.success) throw new Error(j.error);
      toast("Draft deleted", { type: "success" });
      await load();
    } catch (err) {
      toast(err.message, { type: "error" });
    } finally {
      setBusy(false);
    }
  }

  async function payCommission(id) { await payEndpoint(`/api/commissions/${id}/pay`); }
  async function payPenalty(id) { await payEndpoint(`/api/penalties/${id}/pay`); }
  async function payEndpoint(url) {
    setBusy(true);
    try {
      const res = await fetch(url, { method: "POST" });
      const j = await res.json();
      if (!j.success) throw new Error(j.error);
      toast("Payment successful", { type: "success" });
      await load();
    } catch (err) {
      toast(err.message, { type: "error" });
    } finally {
      setBusy(false);
    }
  }

  if (loading) return <p className="mt-8 text-sm font-semibold text-ink-soft">Loading workspace...</p>;

  // "Sold / Rented" is one section in the sidebar but two statuses in the data.
  const visible = !status
    ? listings
    : listings.filter((l) => (status === "sold" ? l.status === "sold" || l.status === "rented" : l.status === status));

  return (
    <div className="mt-8 space-y-8">
      {showFinance && penalties.length > 0 && (
        <section>
          <SectionHeading title="Penalties" />
          {/* Pay is the fifth column of five at 680px, so on a phone the one
              thing the owner opened this for sat off the right edge. Cards
              below md, table above. */}
          <ul className="grid gap-3 md:hidden">
            {penalties.map((p) => (
              <li key={p.id} className="card !p-4">
                <div className="flex items-start justify-between gap-3">
                  <p className="font-semibold capitalize leading-snug text-ink">
                    {p.offenseType.replace(/_/g, " ")}
                  </p>
                  <StatusBadge status={p.status} />
                </div>
                <p className="mt-1 text-sm text-ink-soft">{p.reason}</p>
                <p className="mt-3 font-display text-xl font-bold text-ink">{formatRwf(p.total)}</p>
                {p.status === "active" && (
                  <button className="btn-primary mt-3 w-full" disabled={busy} onClick={() => payPenalty(p.id)}>
                    Pay
                  </button>
                )}
              </li>
            ))}
          </ul>

          <div className="hidden md:block">
            <Table head={["Offense", "Reason", { label: "Amount", numeric: true }, "Status", ""]}>
              {penalties.map((p) => (
                <Tr key={p.id}>
                  <Td className="capitalize text-ink">{p.offenseType.replace(/_/g, " ")}</Td>
                  <Td className="text-ink-soft">{p.reason}</Td>
                  <Td numeric className="font-semibold text-ink">{formatRwf(p.total)}</Td>
                  <Td><StatusBadge status={p.status} /></Td>
                  <Td>{p.status === "active" && <button className="btn-primary" disabled={busy} onClick={() => payPenalty(p.id)}>Pay</button>}</Td>
                </Tr>
              ))}
            </Table>
          </div>
        </section>
      )}

      {showFinance && commissions.length > 0 && (
        <section>
          <SectionHeading title="Marketing Fees (Model A)" />
          {/* Six columns at 680px put both the invoice and the Pay button
              past a phone's right edge — the whole point of the section. */}
          <ul className="grid gap-3 md:hidden">
            {commissions.map((c) => (
              <li key={c.id} className="card !p-4">
                <div className="flex items-start justify-between gap-3">
                  <p className="font-semibold leading-snug text-ink">{c.listingTitle}</p>
                  <StatusBadge status={c.status} />
                </div>
                <p className="mt-1 text-sm capitalize text-ink-soft">
                  {c.dealOutcome} - {formatRwf(c.finalAmount)}
                </p>
                <p className="mt-3 font-display text-xl font-bold text-ink">{formatRwf(c.total)}</p>
                <a
                  href={`/documents/invoice/${c.id}`}
                  className="mt-2 inline-flex min-h-11 items-center gap-1.5 text-xs font-bold text-brand hover:underline"
                >
                  <FileText className="h-3.5 w-3.5" /> Invoice
                </a>
                {PAYABLE_FEE.includes(c.status) && (
                  <button className="btn-primary mt-2 w-full" disabled={busy} onClick={() => payCommission(c.id)}>
                    Pay
                  </button>
                )}
                {c.status === "pending_verification" && (
                  <p className="mt-2 text-xs font-semibold text-ink-soft">Estimate — we verify the final value before invoicing.</p>
                )}
              </li>
            ))}
          </ul>

          <div className="hidden md:block">
            <Table head={["Listing", "Deal", { label: "Due", numeric: true }, "Status", "", ""]}>
              {commissions.map((c) => (
                <Tr key={c.id}>
                  <Td className="font-semibold text-ink">{c.listingTitle}</Td>
                  <Td className="capitalize text-ink-soft">{c.dealOutcome} - {formatRwf(c.finalAmount)}</Td>
                  <Td numeric className="font-semibold text-ink">{formatRwf(c.total)}</Td>
                  <Td><StatusBadge status={c.status} /></Td>
                  <Td>
                    <a
                      href={`/documents/invoice/${c.id}`}
                      className="inline-flex min-h-11 items-center gap-1.5 whitespace-nowrap text-xs font-bold text-brand hover:underline"
                    >
                      <FileText className="h-3.5 w-3.5" /> Invoice
                    </a>
                  </Td>
                  <Td>
                    {PAYABLE_FEE.includes(c.status) ? (
                      <button className="btn-primary" disabled={busy} onClick={() => payCommission(c.id)}>Pay</button>
                    ) : c.status === "pending_verification" ? (
                      <span className="text-xs font-semibold text-ink-soft">Being verified</span>
                    ) : null}
                  </Td>
                </Tr>
              ))}
            </Table>
          </div>
        </section>
      )}

      {showListings && (
      <section>
        <SectionHeading title="Listings" description="Track listing status, unlock activity, and Model A outcome reporting." />
        {visible.length === 0 ? (
          <EmptyState
            title="No listings yet"
            hint="Create your first listing to start receiving unlocks."
            action={<a href="/dashboard/owner/listings/new" className="btn-primary"><Plus className="h-4 w-4" /> New listing</a>}
          />
        ) : (
          <div className="space-y-3">
            {visible.map((l) => (
              <div key={l.id} className="card premium-hover !p-4">
                <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="font-display text-lg font-semibold text-ink">{l.title}</p>
                      <StatusBadge status={l.status} />
                    </div>
                    <div className="mt-2 flex flex-wrap gap-2 text-xs font-bold text-ink-soft">
                      <span className="inline-flex items-center gap-1 rounded-full bg-panel px-2.5 py-1">
                        <ShieldCheck className="h-3.5 w-3.5 text-brand" /> Model {l.model}
                      </span>
                      <span className="inline-flex items-center gap-1 rounded-full bg-panel px-2.5 py-1">
                        <Banknote className="h-3.5 w-3.5 text-clay" /> {formatRwf(l.price)}
                      </span>
                      <span className="inline-flex items-center gap-1 rounded-full bg-panel px-2.5 py-1 capitalize">
                        <FileText className="h-3.5 w-3.5" /> {l.transactionType}
                      </span>
                      <span className="inline-flex items-center gap-1 rounded-full bg-panel px-2.5 py-1">
                        <MessageSquareText className="h-3.5 w-3.5" /> {l.unlockCount ?? 0} unlocks
                      </span>
                    </div>
                    {l.status === "rejected" && l.rejectionReason && (
                      <p className="mt-2 text-xs font-semibold text-red-700">Rejected: {l.rejectionReason}</p>
                    )}
                    {l.status === "draft" && l.paymentStatus === "quote_requested" && (
                      <p className="mt-2 text-xs font-semibold text-amber-800">Custom quote requested — our team will send you a price. Nothing is charged until you accept it.</p>
                    )}
                    {l.status === "draft" && l.paymentStatus === "quote_approved" && (
                      <p className="mt-2 text-xs font-semibold text-emerald-800">
                        Your custom quote is ready: {formatRwf(l.listingFee?.total)} (VAT included). Pay it to send the listing for review.
                      </p>
                    )}
                    {l.status === "draft" && !["quote_requested", "quote_approved"].includes(l.paymentStatus) && (
                      <p className="mt-2 text-xs font-semibold text-ink-soft">Draft — not visible to buyers until you submit it.</p>
                    )}
                    {l.reviewFlag && (
                      <p className="mt-2 inline-flex items-center gap-1.5 text-xs font-semibold text-red-600">
                        <AlertTriangle className="h-3.5 w-3.5" /> Flagged: {l.reviewReason}
                      </p>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {l.status === "draft" && l.paymentStatus === "quote_approved" && (
                      <button className="btn-primary" disabled={busy} onClick={() => payQuote(l)}>
                        <Banknote className="h-4 w-4" /> Pay quote {formatRwf(l.listingFee?.total)}
                      </button>
                    )}
                    {EDITABLE.includes(l.status) && (
                      <>
                        <a className="btn-primary" href={`/dashboard/owner/listings/new?draft=${l.id}`}>
                          <Pencil className="h-4 w-4" /> {l.status === "rejected" ? "Fix & resubmit" : "Continue"}
                        </a>
                        <a className="btn-outline" href={`/listings/${l.id}`}>
                          <Eye className="h-4 w-4" /> Preview
                        </a>
                        <button className="btn-outline text-red-700" disabled={busy} onClick={() => deleteDraft(l)}>
                          <Trash2 className="h-4 w-4" /> Delete
                        </button>
                      </>
                    )}
                    {REPORTABLE.includes(l.status) && (
                      <button className="btn-outline" onClick={() => { setReportFor(reportFor === l.id ? null : l.id); setOutcome("sold"); setFinalAmount(""); }}>
                        Report deal
                      </button>
                    )}
                    {/* The signed agreement was only ever sent as an email.
                        This is the owner's way back to it. */}
                    {l.hasAgreement && (
                      <a className="btn-outline" href={`/documents/agreement/${l.id}`}>
                        <FileText className="h-4 w-4" /> Agreement
                      </a>
                    )}
                  </div>
                </div>

                {reportFor === l.id && (
                  <div className="mt-4 grid gap-3 rounded-xl border border-line bg-panel/70 p-4 sm:grid-cols-3">
                    <div>
                      <label className="label">Outcome</label>
                      <select className="input" value={outcome} onChange={(e) => setOutcome(e.target.value)}>
                        <option value="sold">Sold</option>
                        <option value="rented">Rented</option>
                        <option value="not_concluded">Not concluded</option>
                      </select>
                    </div>
                    {outcome !== "not_concluded" && (
                      <div>
                        <label className="label">{outcome === "rented" ? "Monthly rent agreed (Rwf)" : "Final amount (Rwf)"}</label>
                        <input type="number" className="input" value={finalAmount} onChange={(e) => setFinalAmount(e.target.value)} />
                      </div>
                    )}
                    {outcome === "rented" && (
                      <div>
                        <label className="label">Contract length (months)</label>
                        <input type="number" min="1" className="input" value={contractMonths} onChange={(e) => setContractMonths(e.target.value)} />
                      </div>
                    )}
                    <div className="flex items-end">
                      <button className="btn-primary w-full" disabled={busy || (outcome !== "not_concluded" && !finalAmount)} onClick={() => submitOutcome(l.id)}>
                        {busy ? "Submitting..." : "Submit outcome"}
                      </button>
                    </div>
                    {l.model === "A" && outcome !== "not_concluded" && (
                      <>
                        <label className="file-upload-box sm:col-span-3">
                          <input type="file" accept="image/*,application/pdf" multiple className="sr-only" onChange={uploadDealProof} />
                          <FileText className="h-5 w-5 text-brand" />
                          <span>
                            <span className="block font-bold text-ink">Signed {outcome === "rented" ? "rental contract" : "sale agreement"}</span>
                            <span className="block text-xs text-ink-faint">{uploadingProof ? "Uploading…" : "Private — seen only by our verification team"}</span>
                          </span>
                          <span className="ml-auto rounded-full bg-brand-50 px-2.5 py-1 text-xs font-bold text-brand">{dealProof.length}</span>
                        </label>
                        <p className="text-xs text-ink-soft sm:col-span-3">
                          We verify the final {outcome === "rented" ? "rent and the full signed contract" : "sale price"} first. The Marketing Fee is then calculated on the verified value and invoiced to you.
                        </p>
                      </>
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </section>
      )}
    </div>
  );
}
