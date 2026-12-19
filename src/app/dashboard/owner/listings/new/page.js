"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useToast } from "@/components/ui/Toast";
import { fileToUploadDataUrl } from "@/lib/uploadFile";
import {
  Banknote,
  CheckCircle2,
  FileCheck2,
  FileText,
  ImagePlus,
  ListChecks,
  Lock,
  Mail,
  MapPin,
  Phone,
  ShieldCheck,
  Tags,
  User,
  X,
} from "lucide-react";
import {
  FileUploadBox,
  FormField,
  FormSection,
  FormStepper,
  SegmentedControl,
  SelectInput,
  SubmitButton,
  TextareaInput,
  TextInput,
} from "@/components/ui/Form";
import administrativeUnits from "@/data/rwandaAdministrativeUnits.json";
import { KIGALI_FAMOUS_PLACES } from "@/data/locations";
import {
  AGREEMENT_VERSION,
  descriptionMaxFor,
  PHONE_CONTACT_FIELDS,
  EMAIL_CONTACT_FIELDS,
  isEmail,
  isIntlPhone,
  LOCATION_CONTACT_FIELDS,
  agreementTermsFor,
  contactLabel,
  fieldVisible,
  getListingForm,
  subcategoryAllowed,
  priceInWords,
  wordCount,
} from "@/data/listingForms";
import { isValidRwandaLocation, missingFields, validExclusivityDays } from "@/lib/listingRules";
import ModelSelection from "@/components/listing/ModelSelection";
import { scheduleFor, STRUCTURES, structuresFor } from "@/lib/pricingPolicy";

// The forms' order: category → filters & location → details & media →
// info after token payment → admin-only verification → model & fee →
// declaration → pay.
const STEPS = [
  { label: "Category", icon: Tags },
  { label: "Filters & location", icon: MapPin },
  { label: "Details & media", icon: ImagePlus },
  { label: "After token payment", icon: Lock },
  { label: "Verification", icon: ShieldCheck },
  { label: "Model & fee", icon: Banknote },
  { label: "Declaration", icon: FileCheck2 },
  { label: "Review", icon: CheckCircle2 },
];

const today = () => new Date().toISOString().slice(0, 10);

// The "missing" items that belong to the contact step.
const CONTACT_MISSING = /^(Owner (full name|phone|email)|Representative |Third-party |Caretaker )/;

const EMPTY_FORM = {
  categorySlug: "",
  subcategoryId: "",
  itemType: "",
  transactionType: "sale",
  ownerType: "owner",
  representative: { name: "", phone: "", email: "", relationship: "" },
  // Money and count inputs start blank, as the approved forms ask.
  quantity: "",
  price: "",
  structure: "single",
  contractMonths: "",
  durationMonths: 1,
  // Set when an edit took the listing out of Model A: the owner must then
  // choose Model B explicitly — a free listing never turns paid silently.
  modelLost: false,
  exclusivityDays: "",
  exclusivityCustom: false,
  exclusivityStart: today(),
  modelChoice: "",
  location: { country: "Rwanda", province: "", district: "", sector: "", area: "", famousPlace: "", upi: "", street: "", houseNumber: "", mapsLink: "" },
  contact: {},
  title: "",
  description: "",
  attributes: {},
  features: [],
  images: [],
  documents: [],
  portfolio: [],
  adminNotes: "",
  ownershipProof: [],
  agreement: { checked: [], signatoryName: "", signature: "" },
};

// Merge a saved listing onto EMPTY_FORM so every input stays controlled even
// when the draft was saved before that field existed.
function hydrateForm(listing) {
  const days = listing.exclusivityDays ?? "";
  return {
    ...EMPTY_FORM,
    categorySlug: listing.categorySlug || "",
    subcategoryId: listing.subcategoryId || "",
    itemType: listing.itemType || "",
    transactionType: listing.transactionType || "sale",
    ownerType: listing.ownerType || "owner",
    representative: { ...EMPTY_FORM.representative, ...(listing.representative || {}) },
    quantity: listing.quantity ?? "",
    price: listing.price || "",
    structure: listing.structure || "single",
    contractMonths: listing.contractMonths ?? "",
    durationMonths: listing.durationMonths ?? 1,
    exclusivityDays: days,
    exclusivityCustom: Boolean(days) && ![30, 60, 90, 180].includes(days),
    exclusivityStart: listing.exclusivityStart || today(),
    // Only a listing that qualifies for both models carries a real choice.
    modelChoice: listing.eligibleForA ? listing.model || "" : "",
    location: { ...EMPTY_FORM.location, ...(listing.location || {}) },
    contact: { ...(listing.contact || {}) },
    title: listing.title || "",
    description: listing.description || "",
    attributes: listing.attributes || {},
    features: listing.features || [],
    images: (listing.images || []).filter((m) => m && m.url && m.publicId),
    documents: (listing.documents || []).filter((m) => m && m.url && m.publicId),
    portfolio: (listing.portfolio || []).filter((m) => m && m.url && m.publicId),
    adminNotes: listing.adminNotes || "",
    ownershipProof: listing.ownershipProof || [],
    // Always re-signed: an agreement is signed against the values being
    // submitted now, not the ones saved when the draft was last touched.
    agreement: { checked: [], signatoryName: "", signature: "" },
  };
}

function money(n) {
  return n == null ? "-" : new Intl.NumberFormat("en-RW").format(n) + " Rwf";
}


/** The JSON the listing routes accept, without wizard-only state. */
function toPayload(form, submit) {
  const { exclusivityCustom, agreement, modelLost, ...rest } = form;
  const checked = agreement.checked || [];
  return {
    ...rest,
    quantity: Number(form.quantity) || 1,
    price: Number(form.price) || 0,
    structure: form.structure || "single",
    contractMonths: Number(form.contractMonths) || undefined,
    durationMonths: Number(form.durationMonths),
    exclusivityDays: form.exclusivityDays === "" ? undefined : Number(form.exclusivityDays),
    exclusivityStart: form.exclusivityStart || undefined,
    modelChoice: form.modelChoice || undefined,
    subcategoryId: form.subcategoryId || undefined,
    agreement: {
      accepted: checked.length > 0 && checked.every(Boolean),
      signatoryName: agreement.signatoryName,
      signature: agreement.signature,
    },
    submit,
  };
}

export default function NewListingPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  // Captured once: autosave writes the new draft's id into the URL, and that
  // must not re-trigger a load over the answers being typed.
  const [initialDraftId] = useState(() => searchParams.get("draft"));
  const [savedId, setSavedId] = useState(initialDraftId);
  const { toast } = useToast();
  const [step, setStep] = useState(0);
  const [loadingDraft, setLoadingDraft] = useState(Boolean(initialDraftId));
  const [draftStatus, setDraftStatus] = useState(null);
  const [catalog, setCatalog] = useState([]);
  const [decision, setDecision] = useState(null);
  const [decisionError, setDecisionError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [uploading, setUploading] = useState("");
  const [saveState, setSaveState] = useState(null); // { at: Date } | { error: string }
  const saving = useRef(false);

  const [form, setForm] = useState(EMPTY_FORM);
  const set = (patch) => setForm((f) => ({ ...f, ...patch }));

  // Reopen a saved draft (or a rejected listing the owner is fixing).
  useEffect(() => {
    if (!initialDraftId) return;
    let cancelled = false;
    fetch(`/api/listings/${initialDraftId}`)
      .then((r) => r.json())
      .then((j) => {
        if (cancelled) return;
        if (!j.success) throw new Error(j.error || "Could not open this draft");
        const listing = j.data?.listing;
        if (!listing) throw new Error("Could not open this draft");
        if (listing.editable === false) {
          throw new Error(`This listing is ${listing.status.replace(/_/g, " ")} and can no longer be edited`);
        }
        setForm(hydrateForm(listing));
        setDraftStatus(listing.status);
      })
      .catch((err) => {
        if (cancelled) return;
        toast(err.message, { type: "error" });
        router.replace("/dashboard/owner");
      })
      .finally(() => {
        if (!cancelled) setLoadingDraft(false);
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialDraftId]);

  useEffect(() => {
    fetch("/api/catalog")
      .then((r) => r.json())
      .then((j) => setCatalog(j.data?.categories || []));
  }, []);

  const category = useMemo(() => catalog.find((c) => c.slug === form.categorySlug), [catalog, form.categorySlug]);
  const subcategory = useMemo(
    () => category?.subcategories.find((s) => s.id === form.subcategoryId),
    [category, form.subcategoryId]
  );
  const spec = getListingForm(form.categorySlug);
  const selectedProvince = administrativeUnits.provinces.find((p) => p.name === form.location.province);
  const selectedDistrict = selectedProvince?.districts.find((d) => d.name === form.location.district);
  const setAttribute = (key, value) => set({ attributes: { ...form.attributes, [key]: value } });
  const setContact = (key, value) => set({ contact: { ...form.contact, [key]: value } });
  const setLocation = (patch) => set({ location: { ...form.location, ...patch } });
  // The famous-places list covers Kigali only, district by district.
  const kigaliPlaces = form.location.province === "City of Kigali"
    ? KIGALI_FAMOUS_PLACES[form.location.district] || Object.values(KIGALI_FAMOUS_PLACES).flat()
    : null;
  // The approved pricing schedule this listing is priced under.
  const schedule = form.categorySlug ? scheduleFor(form.categorySlug, form.transactionType) : null;
  const priceOptional = Boolean(spec.priceOptional);
  const quantityOk = Number.isInteger(Number(form.quantity)) && Number(form.quantity) >= 1 && String(form.quantity).trim() !== "";
  const priceOk = priceOptional || Number(form.price) > 0;

  useEffect(() => {
    if (!form.categorySlug || !priceOk || !quantityOk) {
      setDecision(null);
      setDecisionError("");
      return;
    }
    const ctrl = new AbortController();
    const t = setTimeout(() => {
      fetch("/api/eligibility", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: ctrl.signal,
        body: JSON.stringify({
          categorySlug: form.categorySlug,
          transactionType: form.transactionType,
          quantity: Number(form.quantity),
          price: Number(form.price) || 0,
          months: Number(form.durationMonths),
          structure: form.structure || "single",
          contractMonths: Number(form.contractMonths) || undefined,
          modelChoice: form.modelChoice === "A" ? "A" : undefined,
        }),
      })
        .then((r) => r.json())
        .then((j) => {
          if (!j.success) {
            setDecision(null);
            setDecisionError(j.error || "This listing cannot be priced yet.");
            return;
          }
          setDecisionError("");
          setDecision(j.data);
          // A change that takes the listing out of Model A must not quietly
          // make it a paid Model B listing: drop the choice and ask the owner
          // to choose Model B themselves.
          if (!j.data.comparison?.choiceRequired && form.modelChoice === "A") {
            set({ modelChoice: "", modelLost: true });
            toast("This listing no longer qualifies for Model A. Review the Model B fee and choose it to continue.", { type: "info" });
          }
        })
        .catch(() => {});
    }, 250);
    return () => {
      clearTimeout(t);
      ctrl.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [form.categorySlug, form.transactionType, form.quantity, form.price, form.durationMonths, form.structure, form.contractMonths, form.modelChoice]);

  async function handleUpload(e, kind) {
    const files = Array.from(e.target.files || []);
    e.target.value = "";
    if (!files.length) return;
    const limits = { image: spec.media.maxImages, document: spec.media.maxDocuments, portfolio: spec.media.maxPortfolio };
    const current = { image: form.images.length, document: form.documents.length, portfolio: form.portfolio.length }[kind] ?? 0;
    if (limits[kind] && current + files.length > limits[kind]) {
      toast(`You can upload at most ${limits[kind]} ${kind === "image" ? "images" : "documents"}.`, { type: "error" });
      return;
    }
    setUploading(kind);
    try {
      const uploaded = [];
      for (const file of files) {
        const dataUrl = await fileToUploadDataUrl(file);
        const res = await fetch("/api/upload", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          // Portfolio files are ordinary documents; only where they are shown differs.
          body: JSON.stringify({ file: dataUrl, kind: kind === "portfolio" ? "document" : kind }),
        });
        const j = await res.json().catch(() => null);
        if (!j?.success) throw new Error(j?.error || `the server refused the file (${res.status})`);
        uploaded.push({ url: j.data.url, publicId: j.data.publicId, name: file.name, resourceType: j.data.resourceType });
      }
      setForm((f) => {
        if (kind === "image") return { ...f, images: [...f.images, ...uploaded.map(({ url, publicId }) => ({ url, publicId }))] };
        if (kind === "document") return { ...f, documents: [...f.documents, ...uploaded] };
        if (kind === "portfolio") return { ...f, portfolio: [...f.portfolio, ...uploaded] };
        return { ...f, ownershipProof: [...f.ownershipProof, ...uploaded.map(({ url, publicId, resourceType }) => ({ url, publicId, resourceType }))] };
      });
    } catch (err) {
      toast(`Upload failed: ${err.message}`, { type: "error" });
    } finally {
      setUploading("");
    }
  }

  const removeMedia = (key, publicId) => set({ [key]: form[key].filter((m) => m.publicId !== publicId) });

  /**
   * Auto-save as a draft whenever the owner moves between steps, once there is
   * a category and a title to save it under. Silent: a failed autosave never
   * interrupts the owner; it shows beside the progress bar instead.
   */
  async function autosave(next = form) {
    if (saving.current || !next.categorySlug || next.title.trim().length < 3) return;
    saving.current = true;
    try {
      const res = await fetch(savedId ? `/api/listings/${savedId}` : "/api/listings", {
        method: savedId ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(toPayload(next, false)),
      });
      const j = await res.json().catch(() => null);
      if (!j?.success) throw new Error(j?.error || "not saved");
      const id = j.data?.listing?.id;
      if (!savedId && id) {
        setSavedId(id);
        window.history.replaceState(null, "", `?draft=${id}`);
      }
      setSaveState({ at: new Date() });
    } catch (err) {
      setSaveState({ error: err.message });
    } finally {
      saving.current = false;
    }
  }

  function goTo(nextStep) {
    setStep(nextStep);
    window.scrollTo({ top: 0, behavior: "smooth" });
    autosave();
  }

  async function submit(asDraft) {
    setSubmitting(true);
    try {
      // The draft autosave created is updated in place, so the owner keeps one
      // listing record (and its id) instead of a duplicate per save.
      const res = await fetch(savedId ? `/api/listings/${savedId}` : "/api/listings", {
        method: savedId ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(toPayload(form, !asDraft)),
      });
      const j = await res.json();
      if (!j.success) {
        const detail = j.issues ? Object.entries(j.issues).map(([k, v]) => `${k}: ${v}`).join("; ") : j.error;
        throw new Error(detail);
      }
      if (j.data?.quoteRequested) {
        toast("Custom quote requested. We will notify you with the price; nothing is charged until you accept it.", { type: "success" });
        router.push("/dashboard/listings");
        router.refresh();
        return;
      }
      if (j.data?.needsPayment) {
        if (j.data.redirectUrl) {
          window.location.assign(j.data.redirectUrl);
          return;
        }
        throw new Error("Checkout is pending, but the payment provider did not return a checkout link. Contact support before submitting again.");
      }
      toast(asDraft ? "Draft saved" : "Listing submitted — admin review within 24 hours", { type: "success" });
      router.push("/dashboard/owner");
      router.refresh();
    } catch (err) {
      toast(err.message, { type: "error" });
    } finally {
      setSubmitting(false);
    }
  }

  // ------------------------------------------------------------ requirements
  const effectiveModel = decision?.comparison?.choiceRequired
    ? form.modelChoice || null
    : form.modelLost && form.modelChoice !== "B"
      ? null
      : decision?.decision?.model || null;
  const bFee = decision?.comparison?.modelB?.fee;
  // Above the automatic limits: a custom quote, never an automatic amount.
  const quoteNeeded = effectiveModel === "B" && Boolean(bFee?.quote);
  const visibleFields = spec.fields.filter((f) => fieldVisible(f, { ...form, subcategorySlug: subcategory?.slug }));
  const words = wordCount(form.description);
  const maxWords = descriptionMaxFor(form.categorySlug);
  // Every phone carries its country code; every email is checked for shape.
  const invalidEmails = EMAIL_CONTACT_FIELDS.filter((key) => form.contact[key] && !isEmail(form.contact[key]));
  const rep = form.representative || {};
  const repInvalid = {
    phone: Boolean(rep.phone) && !isIntlPhone(rep.phone),
    email: Boolean(rep.email) && !isEmail(rep.email),
  };
  const invalidPhones = PHONE_CONTACT_FIELDS.filter((key) => {
    const v = form.contact[key];
    if (!v) return false;
    return !isIntlPhone(v);
  });
  const terms = agreementTermsFor(form.categorySlug, effectiveModel || "B");
  const checked = form.agreement.checked || [];
  const allTicked = terms.every((_, i) => checked[i]);
  const normalizeName = (v) => String(v || "").trim().replace(/\s+/g, " ").toLowerCase();
  const signatureMatches =
    normalizeName(form.agreement.signature) === normalizeName(form.agreement.signatoryName) &&
    normalizeName(form.agreement.signatoryName).length >= 3;
  const agreementSigned = allTicked && signatureMatches;

  const ruleOpts = { subcategory, model: effectiveModel };
  const missing = [
    !form.categorySlug && "Category",
    ...missingFields(
      { ...form, price: Number(form.price), exclusivityDays: form.exclusivityDays === "" ? undefined : Number(form.exclusivityDays) },
      form.categorySlug,
      ruleOpts
    ),
    decision?.comparison?.choiceRequired && !form.modelChoice && "Model choice",
    form.modelLost && form.modelChoice !== "B" && !decision?.comparison?.choiceRequired && "Confirm Model B",
    !quantityOk && (spec.quantity?.label || "Units / listings"),
    (invalidPhones.length > 0 || repInvalid.phone) && "Valid phone numbers",
    (invalidEmails.length > 0 || repInvalid.email) && "Valid email addresses",
    words > maxWords && `Description under ${maxWords} words`,
    !agreementSigned && "Signed declaration",
  ].filter(Boolean);
  // The denominator is what an untouched form of this category would be
  // missing, so the bar starts at 0% and moves with each required answer.
  const requiredTotal = Math.max(
    missing.length,
    1 +
      missingFields({ transactionType: form.transactionType, attributes: {}, location: {}, contact: {}, images: [], documents: [], ownershipProof: [] }, form.categorySlug, ruleOpts).length +
      (decision?.comparison?.choiceRequired ? 1 : 0) +
      1 +
      1
  );
  const completionPercent = Math.round(((requiredTotal - missing.length) / requiredTotal) * 100);

  const requiredFieldsDone = visibleFields.every((f) => {
    if (!f.required) return true;
    const v = form.attributes[f.key];
    return !(v == null || v === "" || (Array.isArray(v) && !v.length));
  });
  const canNext = [
    form.categorySlug && form.subcategoryId && (!subcategory?.custom || form.itemType.trim()),
    isValidRwandaLocation(form.location) && priceOk && quantityOk && requiredFieldsDone && Boolean(decision),
    form.title.trim().length >= 3 &&
      (!spec.media.imagesRequired || form.images.length > 0) &&
      (!spec.media.documentsRequired || form.documents.length > 0) &&
      words <= maxWords,
    !missing.some((m) => CONTACT_MISSING.test(m)) && invalidPhones.length === 0 && invalidEmails.length === 0 && !repInvalid.phone && !repInvalid.email,
    form.ownershipProof.length > 0,
    Boolean(decision) &&
      Boolean(effectiveModel) &&
      (effectiveModel !== "A" ||
        (validExclusivityDays(Number(form.exclusivityDays)) && Boolean(form.exclusivityStart))) &&
      (effectiveModel !== "B" || bFee?.ok || bFee?.quote),
    agreementSigned,
    true,
  ][step];
  const stepHint = [
    "Choose the category and subcategory.",
    !isValidRwandaLocation(form.location) ? "Choose the province, district and sector." : !priceOk ? "Enter the price." : !quantityOk ? "Enter how many listings or units (a whole number from 1)." : !requiredFieldsDone ? "Fill in the required fields marked *." : decisionError || "Checking which model applies…",
    form.title.trim().length < 3 ? "Add a title." : words > maxWords ? `Shorten the description to ${maxWords} words.` : "Upload the required media.",
    invalidPhones.length || repInvalid.phone
      ? "Write every phone number with its country code, e.g. +250 788 000 000."
      : invalidEmails.length || repInvalid.email
        ? "Fix the email addresses marked in red."
        : `Still needed: ${missing.filter((m) => CONTACT_MISSING.test(m)).join(", ")}.`,
    "Upload an ownership or authorization proof.",
    effectiveModel ? (bFee && !bFee.ok && !bFee.quote ? bFee.error : "Complete the choices marked *.") : form.modelLost ? "Choose Model B to continue." : "Choose Model A or Model B.",
    !allTicked ? "Tick every declaration." : "Type your name exactly as the signatory name.",
    "",
  ][step];

  if (loadingDraft) {
    return (
      <div className="mx-auto max-w-6xl">
        <p className="eyebrow">Owner workspace</p>
        <h1 className="mt-1 font-display text-3xl font-bold text-ink">Opening your draft</h1>
        <p className="mt-1 text-sm text-ink-soft">Loading the answers you saved earlier…</p>
      </div>
    );
  }

  const priceLabel = spec.price?.[form.transactionType] || spec.price?.sale || "Price (Rwf)";

  return (
    <div className="mx-auto max-w-6xl">
      <div className="mb-6">
        <p className="eyebrow">{form.categorySlug ? `GETOWNERINFO · ${spec.formTitle}` : "Owner workspace"}</p>
        <h1 className="mt-1 font-display text-3xl font-bold text-ink">
          {initialDraftId ? (draftStatus === "rejected" ? "Fix and resubmit listing" : "Continue your draft") : "Create a listing"}
        </h1>
        <p className="mt-1 text-sm text-ink-soft">
          Public details are shown to everyone. Contact and exact address unlock only after a buyer pays the token fee. Verification documents are seen by admins only.
        </p>
        <div className="mt-4 max-w-xl rounded-xl border border-line bg-surface p-3">
          <div className="flex items-center justify-between gap-3 text-xs font-bold text-ink-soft">
            <span>Required information completed</span>
            <span>{completionPercent}% · {missing.length} remaining</span>
          </div>
          <div className="mt-2 h-2 overflow-hidden rounded-full bg-panel" role="progressbar" aria-valuenow={completionPercent} aria-valuemin={0} aria-valuemax={100} aria-label="Listing completion">
            <span className="block h-full rounded-full bg-brand transition-all" style={{ width: `${completionPercent}%` }} />
          </div>
          <p className="mt-2 text-[11px] font-semibold text-ink-faint">
            {saveState?.at
              ? `Auto-saved as a draft at ${saveState.at.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`
              : saveState?.error
                ? `Not auto-saved yet: ${saveState.error}`
                : "Your answers auto-save as a draft each time you change step, once the listing has a title."}
          </p>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
        <div className="min-w-0 space-y-5">
          <FormStepper steps={STEPS} active={step} />

          <FormSection
            title={STEPS[step].label}
            eyebrow={step <= 2 ? "Part 1 — General public information" : step === 3 ? "Part 2 — Information after token payment" : step === 4 ? "Part 3 — Non-shareable (admin only)" : null}
            description={
              step === 3
                ? "Unlocked only for paid users. Access is watermarked, OTP-verified, limited and logged."
                : step === 4
                  ? "Never shared with buyers. Used strictly for admin verification, anti-fraud, and compliance."
                  : null
            }
          >
            {/* ---------------------------------------------------- 0 category */}
            {step === 0 && (
              <div className="space-y-5">
                <FormField label="Main category" required>
                  <div className="grid grid-cols-2 gap-2 lg:grid-cols-3">
                    {catalog.map((c) => {
                      const active = form.categorySlug === c.slug;
                      const cf = getListingForm(c.slug);
                      return (
                        <button
                          key={c.slug}
                          type="button"
                          aria-pressed={active}
                          onClick={() =>
                            set({
                              categorySlug: c.slug,
                              subcategoryId: "",
                              itemType: "",
                              transactionType: c.transactionTypes[0] || "sale",
                              attributes: {},
                              modelChoice: "",
                              modelLost: false,
                              structure: "single",
                              contractMonths: "",
                              quantity: "",
                            })
                          }
                          className={`rounded-xl border-2 px-3 py-3 text-left transition ${active ? "border-brand bg-brand-50" : "border-line bg-surface hover:border-brand/40"}`}
                        >
                          <span className="block text-sm font-bold text-ink">{c.name}</span>
                          <span className="mt-0.5 block text-[11px] font-semibold text-ink-faint">
                            {cf.models.includes("A") ? "Model A & Model B" : "Model B only"}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </FormField>

                {category && category.transactionTypes.length > 1 && (
                  <FormField label="Transaction type" required>
                    <SegmentedControl
                      value={form.transactionType}
                      onChange={(transactionType) =>
                        set({
                          transactionType,
                          modelChoice: "",
                          // Rentals and sales offer different subcategories.
                          ...(subcategoryAllowed(subcategory, transactionType) ? {} : { subcategoryId: "", itemType: "" }),
                        })
                      }
                      options={category.transactionTypes.map((t) => ({
                        value: t,
                        label: t === "rent" ? "For rent" : "For sale",
                        description: t === "rent" ? "Monthly or periodic deal" : "One-time sale",
                      }))}
                    />
                  </FormField>
                )}

                {category && (
                  <FormField label={spec.subcategoryLabel || "Subcategory"} required>
                    <div className="flex flex-wrap gap-2">
                      {category.subcategories.filter((s) => subcategoryAllowed(s, form.transactionType)).map((s) => {
                        const active = form.subcategoryId === s.id;
                        return (
                          <button
                            key={s.id}
                            type="button"
                            aria-pressed={active}
                            onClick={() => set({ subcategoryId: s.id, itemType: s.custom ? form.itemType : "" })}
                            className={`rounded-full border px-3.5 py-2 text-xs font-bold transition ${active ? "border-brand bg-brand text-white" : "border-line bg-surface text-ink-soft hover:border-brand/40 hover:text-brand"}`}
                          >
                            {s.name}
                          </button>
                        );
                      })}
                    </div>
                  </FormField>
                )}

                {subcategory?.custom && (
                  <FormField label="Describe it" required hint="Your own subcategory, shown on the listing.">
                    <TextInput icon={ListChecks} value={form.itemType} maxLength={120} aria-invalid={!form.itemType.trim()} onChange={(e) => set({ itemType: e.target.value })} />
                  </FormField>
                )}
              </div>
            )}

            {/* -------------------------------------------- 1 filters & location */}
            {step === 1 && (
              <div className="space-y-5">
                <div className="space-y-4 rounded-xl border border-line bg-panel/60 p-4">
                  <p className="text-sm font-bold text-ink">Location (public)</p>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <FormField label="Country">
                      <TextInput icon={Lock} value="Rwanda" disabled readOnly />
                    </FormField>
                    <FormField label="City / Province" required>
                      <SelectInput icon={MapPin} value={form.location.province} aria-invalid={!form.location.province} onChange={(e) => setLocation({ province: e.target.value, district: "", sector: "" })}>
                        <option value="">Select city / province</option>
                        {administrativeUnits.provinces.map((p) => <option key={p.name} value={p.name}>{p.name}</option>)}
                      </SelectInput>
                    </FormField>
                    <FormField label="District" required>
                      <SelectInput disabled={!selectedProvince} value={form.location.district} aria-invalid={Boolean(selectedProvince) && !form.location.district} onChange={(e) => setLocation({ district: e.target.value, sector: "" })}>
                        <option value="">Select district</option>
                        {(selectedProvince?.districts || []).map((d) => <option key={d.name} value={d.name}>{d.name}</option>)}
                      </SelectInput>
                    </FormField>
                    <FormField label="Sector" required>
                      <SelectInput disabled={!selectedDistrict} value={form.location.sector} aria-invalid={Boolean(selectedDistrict) && !form.location.sector} onChange={(e) => setLocation({ sector: e.target.value })}>
                        <option value="">Select sector</option>
                        {(selectedDistrict?.sectors || []).map((s) => <option key={s} value={s}>{s}</option>)}
                      </SelectInput>
                    </FormField>
                  </div>
                  {kigaliPlaces ? (
                    <FormField label="Famous place in Kigali" hint="Pick from the list for this district, or type your own place if it is not listed.">
                      <TextInput icon={MapPin} list="famous-places" value={form.location.famousPlace} maxLength={120} onChange={(e) => setLocation({ famousPlace: e.target.value })} />
                      <datalist id="famous-places">
                        {kigaliPlaces.map((p) => <option key={p} value={p} />)}
                      </datalist>
                    </FormField>
                  ) : (
                    <FormField label="Famous place / landmark (optional)" hint="A well-known place nearby, shown publicly.">
                      <TextInput icon={MapPin} value={form.location.famousPlace} maxLength={120} onChange={(e) => setLocation({ famousPlace: e.target.value })} />
                    </FormField>
                  )}
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  <FormField
                    label={priceLabel}
                    required={!priceOptional}
                    hint={priceInWords(form.price) || (priceOptional ? "Shown to applicants; it does not change the fee." : "Type your price, e.g. 5000. Figure in Rwandan francs.")}
                  >
                    <TextInput icon={Banknote} type="number" min="1" inputMode="numeric" placeholder="Type your price, e.g. 5000" aria-invalid={!priceOk} value={form.price} onChange={(e) => set({ price: e.target.value === "" ? "" : Number(e.target.value) })} />
                  </FormField>
                  <FormField
                    label={spec.quantity?.label || "Number of listings / units"}
                    required
                    hint={Number(form.quantity) > 20 ? "More than 20 goes to a custom quote from our team." : "1 to 20 are priced automatically; more needs a custom quote."}
                  >
                    <TextInput type="number" min="1" step="1" inputMode="numeric" placeholder="e.g. 1" aria-invalid={!quantityOk} value={form.quantity} onChange={(e) => set({ quantity: e.target.value === "" ? "" : Number(e.target.value) })} />
                  </FormField>
                </div>

                {/* Only where Model A could apply: how the listing is offered. */}
                {schedule?.a && (
                  <FormField label="Seller / listing structure" required hint="Model A is for one single asset, or a whole building marketed as one.">
                    <SegmentedControl
                      value={form.structure}
                      onChange={(structure) => set({ structure })}
                      columns="sm:grid-cols-2"
                      options={structuresFor(form.categorySlug).map((k) => ({ value: k, label: STRUCTURES[k] }))}
                    />
                  </FormField>
                )}

                {visibleFields.length > 0 && (
                  <div className="space-y-4 rounded-xl border border-line bg-panel/60 p-4">
                    <p className="text-sm font-bold text-ink">Filters & specifications (public)</p>
                    <div className="grid gap-4 sm:grid-cols-2">
                      {visibleFields.map((field) => (
                        <AttributeInput key={field.key} field={field} value={form.attributes[field.key]} onChange={(v) => setAttribute(field.key, v)} />
                      ))}
                    </div>
                  </div>
                )}

                {decisionError && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-semibold text-red-700">{decisionError}</p>}
              </div>
            )}

            {/* ---------------------------------------------- 2 details & media */}
            {step === 2 && (
              <div className="space-y-4">
                <FormField label={spec.titleLabel || "Listing title"} required>
                  <TextInput icon={FileCheck2} minLength={3} maxLength={160} aria-invalid={form.title.trim().length < 3} value={form.title} onChange={(e) => set({ title: e.target.value })} />
                </FormField>
                <FormField
                  label={`Description (max ${maxWords} words)`}
                  error={words > maxWords ? `${words} words — shorten it to ${maxWords}.` : null}
                  hint={`${words} / ${maxWords} words${spec.descriptionHint ? ` · ${spec.descriptionHint}` : ""}`}
                >
                  <TextareaInput rows={6} value={form.description} aria-invalid={words > maxWords} onChange={(e) => set({ description: e.target.value })} />
                </FormField>

                <FileUploadBox
                  label={`${spec.media.imagesLabel || "Images"} (max ${spec.media.maxImages})`}
                  hint={spec.media.imagesRequired ? "At least one photo is required" : "Optional"}
                  accept="image/*"
                  multiple
                  count={form.images.length}
                  uploading={uploading === "image"}
                  onChange={(e) => handleUpload(e, "image")}
                />
                {form.images.length > 0 && (
                  <div className="flex flex-wrap gap-2">
                    {form.images.map((m) => (
                      <span key={m.publicId} className="relative">
                        <img src={m.url} alt="" className="h-20 w-20 rounded-xl object-cover shadow-soft" />
                        <button type="button" aria-label="Remove image" onClick={() => removeMedia("images", m.publicId)} className="absolute -right-1.5 -top-1.5 grid h-6 w-6 place-items-center rounded-full bg-ink text-white shadow">
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </span>
                    ))}
                  </div>
                )}

                <FileUploadBox
                  label={`${spec.media.documentsLabel} (max ${spec.media.maxDocuments})`}
                  hint={spec.media.documentsRequired ? "Required · PDF, Word or image, up to 2.5MB each" : "Optional · PDF, Word or image, up to 2.5MB each"}
                  accept="application/pdf,.doc,.docx,image/*"
                  multiple
                  count={form.documents.length}
                  uploading={uploading === "document"}
                  onChange={(e) => handleUpload(e, "document")}
                />
                {form.documents.length > 0 && (
                  <ul className="grid gap-1.5">
                    {form.documents.map((d) => (
                      <li key={d.publicId} className="flex items-center justify-between gap-3 rounded-lg border border-line bg-surface px-3 py-2 text-sm">
                        <span className="inline-flex min-w-0 items-center gap-2 font-semibold text-ink">
                          <FileText className="h-4 w-4 shrink-0 text-brand" />
                          <span className="truncate">{d.name || "Attachment"}</span>
                        </span>
                        <button type="button" aria-label="Remove document" onClick={() => removeMedia("documents", d.publicId)} className="text-ink-faint hover:text-red-600">
                          <X className="h-4 w-4" />
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
                <p className="text-xs font-semibold text-ink-faint">Video upload is coming soon; for now, add a link to a video in the description.</p>
              </div>
            )}

            {/* ---------------------------------------- 3 after token payment */}
            {step === 3 && (
              <div className="space-y-4">
                <FormField label="You are the">
                  <SegmentedControl
                    value={form.ownerType}
                    onChange={(ownerType) => set({ ownerType })}
                    columns="sm:grid-cols-3"
                    options={[
                      { value: "owner", label: "Owner", icon: User },
                      { value: "manager", label: "Manager", icon: User },
                      { value: "third_party", label: "Third party", icon: User },
                    ]}
                  />
                </FormField>
                {form.ownerType !== "owner" && (
                  <div className="space-y-3 rounded-xl border border-line bg-panel/60 p-4">
                    <p className="text-sm font-bold text-ink">
                      {form.ownerType === "manager" ? "Manager" : "Third party"} listing on the owner's behalf
                    </p>
                    <div className="grid gap-4 sm:grid-cols-3">
                      <FormField label="Full name" required>
                        <TextInput icon={User} aria-invalid={!rep.name?.trim()} value={rep.name || ""} onChange={(e) => set({ representative: { ...rep, name: e.target.value } })} />
                      </FormField>
                      <FormField label="Phone (with country code)" required error={repInvalid.phone ? "Start with the country code, e.g. +250" : null}>
                        <TextInput icon={Phone} type="tel" placeholder="+250 7XX XXX XXX" aria-invalid={repInvalid.phone || !rep.phone?.trim()} value={rep.phone || ""} onChange={(e) => set({ representative: { ...rep, phone: e.target.value } })} />
                      </FormField>
                      <FormField label="Email" required error={repInvalid.email ? "Enter a valid email address" : null}>
                        <TextInput icon={Mail} type="email" aria-invalid={repInvalid.email || !rep.email?.trim()} value={rep.email || ""} onChange={(e) => set({ representative: { ...rep, email: e.target.value } })} />
                      </FormField>
                    </div>
                  </div>
                )}
                <div className="grid gap-4 sm:grid-cols-2">
                  {spec.contact
                    .filter((key) => !LOCATION_CONTACT_FIELDS.includes(key))
                    .map((key) => {
                      const isPhone = PHONE_CONTACT_FIELDS.includes(key);
                      const isMail = EMAIL_CONTACT_FIELDS.includes(key);
                      const thirdPartyStarted = Boolean(form.contact.thirdPartyName || form.contact.thirdPartyPhone || form.contact.thirdPartyEmail);
                      const required =
                        ["ownerName", "ownerPhone", "ownerEmail"].includes(key) ||
                        (thirdPartyStarted && ["thirdPartyName", "thirdPartyPhone", "thirdPartyEmail"].includes(key)) ||
                        (key === "keysManagerPhone" && Boolean(form.contact.keysManagerName?.trim()));
                      const long = ["applicationMethod", "recruiterIntro", "portfolioDescription"].includes(key);
                      const invalid = invalidPhones.includes(key) || invalidEmails.includes(key);
                      return (
                        <div key={key} className={long ? "sm:col-span-2" : ""}>
                          <FormField
                            label={contactLabel(spec, key) + (isPhone ? " (with country code)" : "")}
                            required={required}
                            error={invalid ? (isMail ? "Enter a valid email address" : "Start with the country code, e.g. +250 788 000 000") : null}
                          >
                            {long ? (
                              <TextareaInput rows={3} value={form.contact[key] || ""} onChange={(e) => setContact(key, e.target.value)} />
                            ) : (
                              <TextInput
                                icon={isPhone ? Phone : isMail ? Mail : User}
                                type={isPhone ? "tel" : isMail ? "email" : "text"}
                                placeholder={isPhone ? "+250 7XX XXX XXX" : undefined}
                                aria-invalid={invalid || (required && !form.contact[key]?.trim())}
                                value={form.contact[key] || ""}
                                onChange={(e) => setContact(key, e.target.value)}
                              />
                            )}
                          </FormField>
                        </div>
                      );
                    })}
                </div>
                {spec.media.portfolioLabel && (
                  <div className="space-y-2">
                    <FileUploadBox
                      label={spec.media.portfolioLabel}
                      hint="Optional · shown to buyers only after they pay the token · PDF, Word or image"
                      accept="application/pdf,.doc,.docx,image/*"
                      multiple
                      count={form.portfolio.length}
                      uploading={uploading === "portfolio"}
                      onChange={(e) => handleUpload(e, "portfolio")}
                    />
                    {form.portfolio.length > 0 && (
                      <ul className="grid gap-1.5">
                        {form.portfolio.map((d) => (
                          <li key={d.publicId} className="flex items-center justify-between gap-3 rounded-lg border border-line bg-surface px-3 py-2 text-sm">
                            <span className="inline-flex min-w-0 items-center gap-2 font-semibold text-ink">
                              <FileText className="h-4 w-4 shrink-0 text-brand" />
                              <span className="truncate">{d.name || "Portfolio file"}</span>
                            </span>
                            <button type="button" aria-label="Remove portfolio file" onClick={() => removeMedia("portfolio", d.publicId)} className="text-ink-faint hover:text-red-600">
                              <X className="h-4 w-4" />
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                )}
                <div className="space-y-4 rounded-xl border border-line bg-panel/60 p-4">
                  <p className="text-sm font-bold text-ink">Exact address</p>
                  <div className="grid gap-4 sm:grid-cols-2">
                    {spec.contact
                      .filter((key) => LOCATION_CONTACT_FIELDS.includes(key))
                      .map((key) => (
                        <div key={key} className={key === "mapsLink" ? "sm:col-span-2" : ""}>
                          <FormField label={contactLabel(spec, key)} hint={key === "mapsLink" ? "Paste a Google Maps pin or WhatsApp location link." : null}>
                            <TextInput icon={MapPin} value={form.location[key] || ""} onChange={(e) => setLocation({ [key]: e.target.value })} />
                          </FormField>
                        </div>
                      ))}
                  </div>
                </div>
              </div>
            )}

            {/* ---------------------------------------------- 4 verification */}
            {step === 4 && (
              <div className="space-y-4">
                <FileUploadBox
                  label="Ownership / authorization proof"
                  hint="Required · title deed, invoice, power of attorney or authorization letter"
                  accept="image/*,application/pdf"
                  multiple
                  count={form.ownershipProof.length}
                  uploading={uploading === "proof"}
                  onChange={(e) => handleUpload(e, "proof")}
                />
                <FormField label="Notes / comments for admin (optional)" hint="Only our verification team sees this.">
                  <TextareaInput rows={3} maxLength={2000} value={form.adminNotes} onChange={(e) => set({ adminNotes: e.target.value })} />
                </FormField>
                <div className="rounded-xl border border-line bg-panel/60 p-4 text-sm text-ink-soft">
                  <p className="font-bold text-ink">Identity verification</p>
                  <p className="mt-1">
                    National ID or passport, the live selfie and RDB registration (for companies) are collected once for your account, not per listing.
                    The main email and phone you verify by OTP must match the owner contact details.
                  </p>
                  <Link href="/dashboard/owner" className="mt-2 inline-flex font-bold text-brand hover:underline">Check your verification status</Link>
                </div>
              </div>
            )}

            {/* ------------------------------------------------- 5 model & fee */}
            {step === 5 && (
              <ModelSelection
                decision={decision?.decision}
                comparison={decision?.comparison}
                durationDiscounts={decision?.durationDiscounts || {}}
                quantity={form.quantity}
                categoryName={category?.name || "This category"}
                form={form}
                set={set}
              />
            )}

            {/* ------------------------------------------------- 6 declaration */}
            {step === 6 && (
              <div className="space-y-4">
                <div className={`rounded-xl border p-4 ${effectiveModel === "A" ? "border-emerald-200 bg-emerald-50" : "border-amber-200 bg-amber-50"}`}>
                  <p className="font-display text-lg font-bold text-ink">
                    {effectiveModel === "A" ? "Declaration & agreement — Model A" : "Declaration, agreement & payment — Model B"}
                  </p>
                  <p className="mt-1 text-sm font-semibold text-ink-soft">All fields are mandatory. I confirm and agree that:</p>
                </div>

                <p className="text-xs font-semibold text-ink-faint">{checked.filter(Boolean).length} of {terms.length} ticked</p>
                <ol className="grid gap-2">
                  {terms.map((term, i) => (
                    <li key={term}>
                      <label className={`flex cursor-pointer items-start gap-3 rounded-xl border p-3 text-sm ${checked[i] ? "border-brand/40 bg-brand-50/60" : "border-line bg-surface"}`}>
                        <input
                          type="checkbox"
                          className="mt-0.5 h-4 w-4 shrink-0 accent-brand"
                          checked={Boolean(checked[i])}
                          onChange={(e) => {
                            const next = terms.map((_, j) => Boolean(checked[j]));
                            next[i] = e.target.checked;
                            set({ agreement: { ...form.agreement, checked: next } });
                          }}
                        />
                        <span className="font-semibold leading-relaxed text-ink-soft">
                          {term.includes("Terms & Regulations") ? (
                            <>I accept the GetOwnerInfo <Link href="/terms" target="_blank" className="text-brand underline">Terms & Regulations</Link>.</>
                          ) : term.includes("Privacy Policy") ? (
                            <>I accept the GetOwnerInfo <Link href="/privacy" target="_blank" className="text-brand underline">Privacy Policy</Link>.</>
                          ) : (
                            term
                          )}
                        </span>
                      </label>
                    </li>
                  ))}
                </ol>

                <p className="pt-2 text-xs font-black uppercase tracking-wide text-brand">Digital signing (required)</p>
                <div className="grid gap-4 sm:grid-cols-2">
                  <FormField label="Owner / representative name" required>
                    <TextInput icon={User} aria-invalid={!form.agreement.signatoryName.trim()} value={form.agreement.signatoryName} onChange={(e) => set({ agreement: { ...form.agreement, signatoryName: e.target.value } })} />
                  </FormField>
                  <FormField
                    label="Signature (digital)"
                    required
                    error={form.agreement.signature && !signatureMatches ? "Your signature must match the name exactly." : null}
                    hint={signatureMatches ? "Signature matches." : "Type the same name exactly to sign."}
                  >
                    <TextInput icon={FileCheck2} aria-invalid={Boolean(form.agreement.signature) && !signatureMatches} value={form.agreement.signature} onChange={(e) => set({ agreement: { ...form.agreement, signature: e.target.value } })} />
                  </FormField>
                </div>
                <div className="flex items-center justify-between gap-3 rounded-xl border border-line bg-panel/60 px-4 py-3 text-sm">
                  <span className="font-bold text-ink-soft">Date</span>
                  <span className="font-bold text-ink">{new Date().toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })}</span>
                </div>
                <p className="text-xs font-semibold text-ink-faint">
                  Once signed, a complete copy is emailed to this account and kept in your documents, where you can print it. Agreement version {AGREEMENT_VERSION}.
                </p>
              </div>
            )}

            {/* ------------------------------------------------------ 7 review */}
            {step === 7 && (
              <div className="space-y-2 text-sm">
                <Row k="Form" v={spec.formTitle} />
                <Row k="Title" v={form.title} />
                <Row k="Category" v={[category?.name, subcategory?.custom ? form.itemType : subcategory?.name].filter(Boolean).join(" · ")} />
                {category?.transactionTypes.length > 1 && <Row k="Transaction" v={form.transactionType === "rent" ? "For rent" : "For sale"} />}
                <Row k="Location" v={[form.location.sector, form.location.district, form.location.province].filter(Boolean).join(", ")} />
                <Row k="Price" v={money(Number(form.price))} />
                <Row k={spec.quantity?.label || "Units"} v={form.quantity} />
                <Row k="Model" v={effectiveModel ? `Model ${effectiveModel}` : "-"} />
                {effectiveModel === "B" && bFee?.ok && (
                  <Row k="Advertising fee" v={`${money(bFee.total)} · ${form.durationMonths} month(s)${bFee.discountRate ? `, ${Math.round(bFee.discountRate * 100)}% off` : ""} · VAT incl.`} />
                )}
                {quoteNeeded && <Row k="Advertising fee" v="Custom quote from our team" />}
                {effectiveModel === "A" && <Row k="Exclusivity" v={`${form.exclusivityDays} days from ${form.exclusivityStart}`} />}
                {effectiveModel === "A" && decision?.comparison?.modelA?.estimate && (
                  <Row k="Marketing Fee (after a verified deal)" v={`about ${money(decision.comparison.modelA.estimate.fee)} · nothing upfront`} />
                )}
                <Row k="Images" v={`${form.images.length}`} />
                <Row k="Documents" v={`${form.documents.length}`} />
                <Row k="Ownership proof" v={`${form.ownershipProof.length}`} />
                <Row k="Declaration" v={agreementSigned ? `Signed by ${form.agreement.signatoryName}` : "Not signed"} />
                {missing.length > 0 && (
                  <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-3 text-amber-800">
                    <p className="font-bold">Missing before submit</p>
                    <p className="mt-1 text-xs">{missing.join(", ")}</p>
                  </div>
                )}
                {effectiveModel === "B" && !quoteNeeded && (
                  <p className="pt-2 text-xs font-semibold text-ink-faint">
                    "Pay listing fee" takes you to AfriPay. The amount is recalculated on our server before you pay. After payment the listing goes to admin review (within 24 hours) and the receipt is emailed to you.
                  </p>
                )}
                {quoteNeeded && (
                  <p className="pt-2 text-xs font-semibold text-amber-800">
                    {bFee.quoteReason} Submitting sends your listing to our team for a price. Nothing is charged until you accept the quote; you will be notified and can pay from your listings.
                  </p>
                )}
              </div>
            )}
          </FormSection>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <button className="btn-outline" disabled={step === 0} onClick={() => goTo(step - 1)}>Back</button>
            <div className="flex flex-wrap items-center justify-end gap-2">
              {!canNext && stepHint && <span className="text-xs font-semibold text-red-700">{stepHint}</span>}
              {step < STEPS.length - 1 ? (
                <button className="btn-primary" disabled={!canNext} onClick={() => goTo(step + 1)}>Next</button>
              ) : (
                <>
                  <button className="btn-outline" disabled={submitting} onClick={() => submit(true)}>Save draft</button>
                  <SubmitButton loading={submitting} disabled={missing.length > 0 || !decision} onClick={() => submit(false)}>
                    {submitting ? "Processing..." : quoteNeeded ? "Request custom quote" : effectiveModel === "B" ? "Pay listing fee" : "Submit for approval"}
                  </SubmitButton>
                </>
              )}
            </div>
          </div>
        </div>

        <aside className="lg:sticky lg:top-24 lg:self-start">
          <div className="card premium-hover space-y-4">
            <div>
              <p className="eyebrow">Live summary</p>
              <h2 className="mt-1 font-display text-xl font-bold text-ink">{form.title || "Untitled listing"}</h2>
            </div>
            <div className="space-y-2 text-sm">
              <Row k="Category" v={category?.name || "-"} />
              <Row k="Price" v={Number(form.price) ? money(Number(form.price)) : "-"} />
              <Row k="Area" v={form.location.sector ? `${form.location.sector}, ${form.location.district}` : "-"} />
              <Row k="Images" v={String(form.images.length)} />
              <Row k="Proof" v={String(form.ownershipProof.length)} />
            </div>
            {decision && (
              <div className={`rounded-xl p-3 text-sm ${effectiveModel === "A" ? "bg-emerald-50 text-emerald-800" : "bg-amber-50 text-amber-800"}`}>
                <p className="font-bold">{effectiveModel ? `Model ${effectiveModel}` : "Model A or B — your choice"}</p>
                {effectiveModel === "B" && bFee?.ok && (
                  <p className="mt-1 text-xs">Advertising fee {money(bFee.total)} for {form.durationMonths} month(s), VAT included</p>
                )}
                {quoteNeeded && <p className="mt-1 text-xs">Custom quote: {bFee.quoteReason}</p>}
                {effectiveModel === "A" && decision.comparison?.modelA?.estimate && (
                  <p className="mt-1 text-xs">No upfront fee. Marketing Fee about {money(decision.comparison.modelA.estimate.fee)} after a verified deal.</p>
                )}
                {effectiveModel !== "B" && <p className="mt-1 text-xs">{decision.decision.eligibilityReason}</p>}
              </div>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
}

/** One category-specific field, rendered from its form definition. */
function AttributeInput({ field, value, onChange }) {
  const empty = value == null || value === "" || (Array.isArray(value) && !value.length);
  const wide = field.type === "chips" || field.type === "textarea";
  const control = (() => {
    switch (field.type) {
      case "select":
        return (
          <SelectInput value={value || ""} aria-invalid={field.required && empty} onChange={(e) => onChange(e.target.value)}>
            <option value="">Select</option>
            {field.options.map((o) => <option key={o} value={o}>{o}</option>)}
          </SelectInput>
        );
      case "yesno":
        return (
          <div className="flex gap-2">
            {["Yes", "No"].map((o) => (
              <button
                key={o}
                type="button"
                aria-pressed={value === o}
                onClick={() => onChange(o)}
                className={`flex-1 rounded-xl border px-3 py-2.5 text-sm font-bold transition ${value === o ? "border-brand bg-brand text-white" : "border-line bg-surface text-ink-soft hover:border-brand/40"}`}
              >
                {o}
              </button>
            ))}
          </div>
        );
      case "chips": {
        const picked = Array.isArray(value) ? value : [];
        return (
          <div className={`flex flex-wrap gap-1.5 rounded-xl ${field.required && empty ? "ring-1 ring-red-300 p-1.5" : ""}`}>
            {field.options.map((o) => {
              const active = picked.includes(o);
              return (
                <button
                  key={o}
                  type="button"
                  aria-pressed={active}
                  onClick={() => onChange(active ? picked.filter((v) => v !== o) : [...picked, o])}
                  className={`rounded-full border px-3 py-1.5 text-xs font-bold transition ${active ? "border-brand bg-brand text-white" : "border-line bg-surface text-ink-soft hover:border-brand/40 hover:text-brand"}`}
                >
                  {o}
                </button>
              );
            })}
          </div>
        );
      }
      case "textarea":
        return <TextareaInput rows={3} value={value || ""} onChange={(e) => onChange(e.target.value)} />;
      case "number":
        return <TextInput type="number" min="0" value={value ?? ""} onChange={(e) => onChange(e.target.value === "" ? "" : Number(e.target.value))} />;
      case "date":
        // Deadlines must be in the future; expiry dates (insurance, inspection) may already have passed.
        return <TextInput type="date" min={field.anyDate ? undefined : new Date().toISOString().slice(0, 10)} aria-invalid={field.required && empty} value={value || ""} onChange={(e) => onChange(e.target.value)} />;
      default:
        return <TextInput value={value || ""} placeholder={field.placeholder} maxLength={200} onChange={(e) => onChange(e.target.value)} />;
    }
  })();
  return (
    <div className={wide ? "sm:col-span-2" : ""}>
      <FormField label={field.label} required={field.required} hint={field.hint}>
        {control}
      </FormField>
    </div>
  );
}

function Row({ k, v }) {
  return (
    <div className="flex justify-between gap-4 border-b border-line py-2">
      <span className="text-ink-faint">{k}</span>
      <span className="text-right font-semibold text-ink">{v ?? "-"}</span>
    </div>
  );
}
