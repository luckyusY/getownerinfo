"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { CheckCircle2, ExternalLink, LockKeyhole } from "lucide-react";
import { useToast } from "@/components/ui/Toast";
import { CONTACT_FIELD_LABELS } from "@/data/listingForms";

function money(n) {
  return n == null ? "-" : new Intl.NumberFormat("en-RW").format(n) + " Rwf";
}

function RevealedContact({ revealed, unlockId }) {
  const c = revealed.contact || {};
  const loc = revealed.exactLocation || {};
  return (
    <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 shadow-soft">
      <div className="mb-3 inline-flex items-center gap-1.5 rounded-full bg-emerald-600 px-2.5 py-1 text-xs font-bold text-white">
        <CheckCircle2 className="h-3.5 w-3.5" /> Access unlocked
      </div>
      <dl className="space-y-1 text-sm">
        {REVEAL_ORDER.filter((key) => c[key]).map((key) => (
          <Field key={key} k={CONTACT_FIELD_LABELS[key] || key} v={c[key]} link={key === "applicationLink" || key === "portfolioLinks"} />
        ))}
        {revealed.representative && (
          <Field
            k={`Representative (${revealed.representative.role})`}
            v={[revealed.representative.name, revealed.representative.phone, revealed.representative.email].filter(Boolean).join(" · ")}
          />
        )}
        {(loc.upi || loc.street || loc.houseNumber) && (
          <Field
            k="Exact location"
            v={[loc.street, loc.houseNumber && `No. ${loc.houseNumber}`, loc.upi && `UPI ${loc.upi}`].filter(Boolean).join(", ")}
          />
        )}
        {loc.yardAddress && <Field k="Parking / yard address" v={loc.yardAddress} />}
        {loc.exactLocation && <Field k="Exact location" v={loc.exactLocation} />}
        {loc.mapsLink && <Field k="Map / location" v={loc.mapsLink} link />}
        {(revealed.portfolio || []).map((d, i) => (
          <Field key={d.url} k={i === 0 ? "Portfolio" : ""} v={d.url} link />
        ))}
        {loc.mapsPin?.lat && <Field k="Map pin" v={`${loc.mapsPin.lat}, ${loc.mapsPin.lng}`} />}
      </dl>

      {/* The listing page refuses anything that is not ACTIVE, so this panel
          disappears the moment the listing sells or expires. The contact sheet
          is where the purchase actually lives. */}
      <Link
        href={unlockId ? `/documents/unlock/${unlockId}` : "/dashboard/unlocks"}
        className="mt-3 inline-flex min-h-11 items-center text-xs font-bold text-emerald-900 underline"
      >
        Save your contact sheet
      </Link>

      {revealed.watermark && (
        <p className="mt-2 select-none text-[11px] italic text-emerald-700/70">
          Issued to {revealed.watermark}. Sharing is logged and prohibited.
        </p>
      )}
    </div>
  );
}

// Owner first, then the other people to call, then the free-text extras.
const REVEAL_ORDER = [
  "ownerName", "ownerPhone", "ownerEmail", "whatsapp", "ownerPhone2", "companyName", "tin", "managerName",
  "keysManagerName", "keysManagerPhone", "keysManagerEmail", "driverName", "driverPhone",
  "thirdPartyName", "thirdPartyPhone", "thirdPartyEmail", "thirdPartyContact",
  "applicationMethod", "applicationLink", "recruiterIntro", "portfolioLinks", "portfolioDescription",
];

function Field({ k, v, link }) {
  const href = link && /^https?:\/\//i.test(String(v).trim()) ? String(v).trim() : null;
  return (
    <div className="flex justify-between gap-3 border-b border-emerald-200/70 py-1.5 last:border-0">
      <dt className="shrink-0 text-emerald-700">{k}</dt>
      <dd className="min-w-0 break-words text-right font-semibold text-emerald-950">
        {href ? <a href={href} target="_blank" rel="noopener noreferrer nofollow" className="underline">{v}</a> : v}
      </dd>
    </div>
  );
}

export default function UnlockPanel({ listingId, loggedIn, area, initialRevealed, initialUnlockId, offers = [], activePack = null }) {
  const { toast } = useToast();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [revealed, setRevealed] = useState(initialRevealed || null);
  const [unlockId, setUnlockId] = useState(initialUnlockId || null);
  // The pack to buy (token fees are sold as packs of unlocks per kind of listing).
  const [packKey, setPackKey] = useState(offers[0]?.key || "monthly");
  const [credits, setCredits] = useState(activePack);
  const [stage, setStage] = useState("idle"); // idle | otp | pending
  const [paymentId, setPaymentId] = useState(null);
  const [redirectUrl, setRedirectUrl] = useState(null);
  const [otp, setOtp] = useState("");
  const [devOtp, setDevOtp] = useState(null);
  const [loading, setLoading] = useState(false);

  const offer = offers.find((o) => o.key === packKey);
  const fee = offer?.amount;
  // Nobody should be asked to approve a price the page cannot state.
  const priceKnown = Number.isFinite(fee);
  const hasCredits = Boolean(credits && credits.remaining > 0);

  // Read through a ref so settling the payment does not re-create the poll and
  // restart its interval.
  const paymentRef = useRef(null);
  paymentRef.current = paymentId;

  // Back from the payment page: AfriPay returns the buyer here with
  // ?payment=<id>. Resume waiting for that payment instead of offering to start
  // (and charge) a second one. The parameter is then dropped from the address
  // so a reload does not keep re-entering this state.
  useEffect(() => {
    const returned = searchParams.get("payment");
    if (!returned || revealed || !/^[a-f\d]{24}$/i.test(returned)) return;
    setPaymentId(returned);
    setStage("pending");
    // History API rather than router.replace: the router treated a same-path
    // replace as a no-op and the parameter stayed in the address bar.
    window.history.replaceState(window.history.state, "", pathname);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function reset() {
    setStage("idle");
    setPaymentId(null);
    setRedirectUrl(null);
    setOtp("");
    setDevOtp(null);
  }

  function accept(data) {
    setRevealed(data);
    if (data.unlockId) setUnlockId(data.unlockId);
    reset();
  }

  async function initiate() {
    setLoading(true);
    try {
      const res = await fetch(`/api/listings/${listingId}/unlock`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(hasCredits ? {} : { pack: packKey }),
      });
      const j = await res.json();
      if (!j.success) throw new Error(j.error);

      if (j.data.alreadyUnlocked || j.data.unlocked) {
        accept(j.data);
        if (j.data.pack) setCredits((c) => ({ ...(c || {}), remaining: j.data.pack.remaining, expiresAt: j.data.pack.expiresAt }));
        toast(j.data.pack ? `Contact unlocked · ${j.data.pack.remaining} unlock(s) left in your pack` : "Contact unlocked", { type: "success" });
      } else if (j.data.needsPack) {
        // The pack ran out (or expired) since the page loaded: offer one.
        setCredits(null);
        toast("Your pack has no unlocks left. Choose a new pack.", { type: "info" });
      } else if (j.data.needsOtp) {
        toast("Verification code sent to your email", { type: "info" });
        setPaymentId(j.data.paymentId);
        setRedirectUrl(j.data.redirectUrl || null);
        setDevOtp(j.data.devOtp || null);
        setStage("otp");
      } else if (j.data.needsVerify) {
        // The provider has not settled yet and has handed back a page for the
        // buyer to pay on. This used to call verify() immediately with an
        // empty code, which could only answer "Payment still pending" — so
        // against a real provider the unlock could never complete and the
        // payment page was never shown at all.
        setPaymentId(j.data.paymentId);
        setRedirectUrl(j.data.redirectUrl || null);
        setStage("pending");
        if (j.data.redirectUrl) {
          toast("Taking you to AfriPay to pay…", { type: "info" });
          window.location.assign(j.data.redirectUrl);
          return;
        }
        toast("Payment started. Complete it to reveal the contact.", { type: "info" });
      }
    } catch (err) {
      toast(err.message, { type: "error" });
    } finally {
      setLoading(false);
    }
  }

  /**
   * One attempt at settling. Reports rather than toasts, because the
   * background check below treats "still pending" as the expected answer.
   */
  const attemptVerify = useCallback(
    async (code = "") => {
      const pid = paymentRef.current;
      if (!pid) return { done: false };
      const res = await fetch(`/api/payments/${pid}/verify`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ otp: code }),
      });
      const j = await res.json();
      if (!j.success) {
        return {
          done: false,
          status: res.status,
          error: j.error,
          needsPayment: Boolean(j.needsPayment),
          redirectUrl: j.redirectUrl || null,
        };
      }
      return { done: true, data: j.data };
    },
    []
  );

  async function verify() {
    setLoading(true);
    try {
      const result = await attemptVerify(otp);
      if (result.done) {
        accept(result.data);
        toast("Contact unlocked", { type: "success" });
        return;
      }
      // Right code, money not in yet: the normal next step with a hosted
      // checkout. Move on to paying rather than reporting it as an error.
      if (result.needsPayment) {
        const payUrl = result.redirectUrl || redirectUrl;
        setOtp("");
        setStage("pending");
        if (payUrl) {
          // Go straight to the payment page. Stopping on another panel with a
          // second "Pay" button read as yet one more confirmation, and buyers
          // never found where the money was actually taken.
          setRedirectUrl(payUrl);
          toast("Code confirmed. Taking you to AfriPay to pay…", { type: "success" });
          window.location.assign(payUrl);
          return;
        }
        toast("Code confirmed. Now complete the payment.", { type: "success" });
        return;
      }
      // 410 expired, 429 too many attempts. Both told the buyer to "restart the
      // unlock" from a panel with no restart control, so only a page reload
      // recovered. Put them back where they can start again.
      if (result.status === 410 || result.status === 429) {
        reset();
      }
      throw new Error(result.error || "The code could not be confirmed.");
    } catch (err) {
      toast(err.message, { type: "error" });
    } finally {
      setLoading(false);
    }
  }

  async function checkPaymentNow() {
    setLoading(true);
    try {
      const result = await attemptVerify("");
      if (!result.done) throw new Error(result.error || "The payment has not settled yet.");
      accept(result.data);
      toast("Contact unlocked", { type: "success" });
    } catch (err) {
      toast(err.message, { type: "error" });
    } finally {
      setLoading(false);
    }
  }

  /**
   * While a payment is outstanding, check for it rather than waiting to be
   * asked. Mobile money settles seconds to minutes after the buyer approves it
   * on their handset, by which point they are looking at this panel.
   * Background tabs are skipped and the checking stops after five minutes.
   */
  useEffect(() => {
    if (stage !== "pending" || !paymentId) return;
    let stopped = false;
    const until = Date.now() + 5 * 60 * 1000;

    async function check() {
      if (stopped || document.hidden || Date.now() > until) return;
      try {
        const result = await attemptVerify("");
        if (result.done && !stopped) {
          accept(result.data);
          toast("Payment confirmed — contact unlocked", { type: "success" });
        }
      } catch {
        // Expected while the provider is still working. The next tick retries,
        // and the manual button is there either way.
      }
    }

    const timer = setInterval(check, 8000);
    document.addEventListener("visibilitychange", check);
    return () => {
      stopped = true;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", check);
    };
  }, [stage, paymentId, attemptVerify, toast]);

  if (revealed) return <RevealedContact revealed={revealed} unlockId={unlockId} />;

  return (
    <div className="rounded-xl border border-dashed border-line bg-panel p-4 text-center">
      <p className="inline-flex items-center justify-center gap-2 text-sm font-semibold text-ink">
        <LockKeyhole className="h-4 w-4 text-brand" /> Contact &amp; exact location locked
      </p>
      <p className="mt-1 text-xs text-ink-faint">Approximate area: {area || "-"}</p>

      {!loggedIn ? (
        <Link
          href={`/login?next=${encodeURIComponent(pathname)}`}
          className="btn-primary mt-3 inline-flex w-full justify-center"
        >
          Log in to unlock
        </Link>
      ) : stage === "otp" ? (
        <div className="mt-3 space-y-2">
          <p className="text-xs text-ink-soft">
            Step 1 of 2: enter the 6-digit code we emailed you. Then you pay, and the contact
            appears here.
          </p>
          {devOtp && <p className="text-xs text-clay">Dev code: <strong>{devOtp}</strong></p>}
          <input
            className="input text-center tracking-widest"
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={6}
            value={otp}
            onChange={(e) => setOtp(e.target.value.replace(/\D/g, ""))}
            placeholder="000000"
          />
          <button className="btn-primary w-full" disabled={loading || otp.length !== 6} onClick={verify}>
            {loading ? "Checking code..." : "Confirm code"}
          </button>
          {/* There must always be a way out of this step. */}
          <button className="btn-ghost w-full" disabled={loading} onClick={reset}>
            Start again
          </button>
          <p className="text-[11px] text-ink-faint">
            Nothing is charged until you pay in the next step. After five wrong codes, or once
            the code expires after 10 minutes, start again.
          </p>
        </div>
      ) : stage === "pending" ? (
        <div className="mt-3 space-y-2">
          <p className="text-xs font-semibold leading-5 text-ink-soft">
            {redirectUrl
              ? <>Step 2 of 2: pay {Number.isFinite(fee) ? money(fee) : "for your token pack"} with AfriPay (mobile money or card). You come back here afterwards.</>
              : "Waiting for your payment to be confirmed."}
          </p>
          {/* Same tab: AfriPay returns the buyer to this listing, where the
              panel resumes waiting. A new tab left two copies of the page
              open, one of which never learned the payment had gone through. */}
          {redirectUrl && (
            <a href={redirectUrl} className="btn-primary w-full">
              <ExternalLink className="h-4 w-4" /> Pay with AfriPay
            </a>
          )}
          <button className="btn-outline w-full" disabled={loading} onClick={checkPaymentNow}>
            {loading ? "Checking..." : "I have paid — check now"}
          </button>
          <button className="btn-ghost w-full" disabled={loading} onClick={reset}>
            Cancel
          </button>
          <p className="text-[11px] text-ink-faint">
            Keep this page open: it checks every few seconds and the contact appears here on
            its own once the payment lands.
          </p>
        </div>
      ) : (
        <div className="mt-3 space-y-2">
          {hasCredits ? (
            <>
              <p className="rounded-lg bg-emerald-50 px-3 py-2 text-left text-xs font-semibold text-emerald-800">
                Your {credits.groupLabel || "token"} pack has <strong>{credits.remaining}</strong> unlock{credits.remaining === 1 ? "" : "s"} left
                {credits.expiresAt ? `, until ${new Date(credits.expiresAt).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}` : ""}.
              </p>
              <button className="btn-primary w-full" disabled={loading} onClick={initiate}>
                {loading ? "Unlocking..." : "Unlock with 1 credit"}
              </button>
            </>
          ) : (
            <>
              <p className="text-left text-[11px] font-bold uppercase tracking-wide text-ink-faint">
                Token pack · {offers[0]?.groupLabel || "this listing"}
              </p>
              <div className="grid gap-2" role="radiogroup" aria-label="Token pack">
                {offers.map((o) => (
                  <label
                    key={o.key}
                    className={`flex cursor-pointer items-center justify-between gap-3 rounded-lg border px-3 py-2.5 text-left text-sm ${packKey === o.key ? "border-brand bg-brand-50" : "border-line bg-surface"}`}
                  >
                    <span className="flex items-center gap-2">
                      <input type="radio" name="token-pack" className="accent-brand" checked={packKey === o.key} onChange={() => setPackKey(o.key)} />
                      <span className="font-bold text-ink">{o.label}</span>
                    </span>
                    <span className="font-display font-bold text-ink">{money(o.amount)}</span>
                  </label>
                ))}
              </div>
              <p className="text-left text-[11px] text-ink-faint">
                Unlocks this listing now. The rest stay in your pack for other {offers[0]?.groupLabel || "similar"} listings until it expires.
              </p>
              <button className="btn-primary w-full" disabled={loading || !priceKnown} onClick={initiate}>
                {loading ? "Processing..." : priceKnown ? `Pay ${money(fee)} & unlock` : "Price unavailable"}
              </button>
            </>
          )}
          {!priceKnown && (
            <p className="text-[11px] font-semibold text-red-700">
              We cannot show a price for this listing right now, so it cannot be unlocked.
              Please try again later.
            </p>
          )}
          {/* "Non-refundable" on its own reads as "no recourse". Say what
              actually happens, and that the purchase is kept. */}
          <p className="text-[11px] leading-5 text-ink-faint">
            Non-refundable token pack, up to 20 unlocks a day. You keep a contact sheet for
            every unlock — it stays in your dashboard even if the listing comes down. If the
            contact does not work, report it from that sheet: we check it ourselves, remove
            the listing if it is wrong, and tell you the outcome.
          </p>
        </div>
      )}
    </div>
  );
}
