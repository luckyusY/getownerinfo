// Required-field rules shared by the listing wizard (client) and the listing
// routes (server). No server-only imports: the browser runs the very same
// checks, so "Next" is enabled exactly when the server would accept the step.

import administrativeUnits from "../data/rwandaAdministrativeUnits.json";
import {
  EXCLUSIVITY_DAY_OPTIONS,
  MAX_EXCLUSIVITY_DAYS,
  MIN_CUSTOM_EXCLUSIVITY_DAYS,
  fieldVisible,
  getListingForm,
} from "../data/listingForms.js";

/** True when province/district/sector form a real combination. */
export function isValidRwandaLocation({ province, district, sector }) {
  const prov = administrativeUnits.provinces.find((item) => item.name === province);
  const dist = prov?.districts.find((item) => item.name === district);
  return Boolean(prov && dist && dist.sectors.includes(sector));
}

/** Valid Model A exclusivity: one of the offered periods, or a custom one over 180 days. */
export function validExclusivityDays(days) {
  return (
    EXCLUSIVITY_DAY_OPTIONS.includes(days) ||
    (Number.isInteger(days) && days >= MIN_CUSTOM_EXCLUSIVITY_DAYS && days <= MAX_EXCLUSIVITY_DAYS)
  );
}

/**
 * Every required field a listing is still missing, as the owner would name
 * them. Works on submitted input and on a stored listing alike, so the wizard,
 * the submit check and the admin's incomplete-forms view agree.
 *
 * @param {object} l - listing input or Listing document (lean or hydrated)
 * @param {string} categorySlug
 * @param {object} [opts]
 *   - subcategory: the resolved subcategory (with `custom`)
 *   - model: "A" | "B" when known, to check the model-specific choices
 */
export function missingFields(l, categorySlug, { subcategory, model } = {}) {
  const form = getListingForm(categorySlug);
  const missing = [];
  const attributes = l.attributes || {};
  const subcategorySlug = subcategory?.slug;
  if (!subcategory && !l.subcategory && !l.subcategoryId) missing.push(form.subcategoryLabel || "Subcategory");
  if (subcategory?.custom && !l.itemType?.trim()) missing.push("Describe the subcategory");
  if (!(l.price > 0)) missing.push("Price");
  if (!isValidRwandaLocation(l.location || {})) missing.push("Province / district / sector");
  for (const field of form.fields) {
    if (!field.required || !fieldVisible(field, { attributes, transactionType: l.transactionType, subcategorySlug })) continue;
    const v = attributes[field.key];
    if (v == null || v === "" || (Array.isArray(v) && !v.length)) missing.push(field.label);
  }
  if (!l.title || l.title.trim().length < 3) missing.push(form.titleLabel || "Listing title");
  if (form.media.imagesRequired && !l.images?.length) missing.push("Listing image");
  if (form.media.documentsRequired && !l.documents?.length) missing.push(form.media.documentsLabel);
  const c = l.contact || {};
  if (!c.ownerName?.trim()) missing.push("Owner full name");
  if (!c.ownerPhone?.trim()) missing.push("Owner phone (with country code)");
  if (!c.ownerEmail?.trim()) missing.push("Owner email");
  // Someone listing for the owner is named in full, with phone and email.
  if (l.ownerType && l.ownerType !== "owner") {
    const r = l.representative || {};
    if (!r.name?.trim()) missing.push("Representative full name");
    if (!r.phone?.trim()) missing.push("Representative phone");
    if (!r.email?.trim()) missing.push("Representative email");
  }
  // A third party, once named at all, is named completely.
  if (c.thirdPartyName?.trim() || c.thirdPartyPhone?.trim() || c.thirdPartyEmail?.trim()) {
    if (!c.thirdPartyName?.trim()) missing.push("Third-party full name");
    if (!c.thirdPartyPhone?.trim()) missing.push("Third-party phone");
    if (!c.thirdPartyEmail?.trim()) missing.push("Third-party email");
  }
  if (c.keysManagerName?.trim() && !c.keysManagerPhone?.trim()) missing.push("Caretaker phone");
  if (!l.ownershipProof?.length) missing.push("Ownership / authorization proof");
  if (model === "A") {
    if (!validExclusivityDays(l.exclusivityDays)) missing.push("Exclusivity period");
    if (!l.exclusivityStart) missing.push("Exclusivity start date");
    if (l.transactionType === "rent" && form.commission?.rentPlans && !l.commissionPlan) {
      missing.push("Rent marketing fee option");
    }
  }
  return missing;
}

