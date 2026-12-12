// Seed catalog: categories with their Model A/B eligibility rules.
//
// Subcategories, posting-fee tiers and commission rates come from the
// GETOWNERINFO listing forms (src/data/listingForms.js). What stays here is
// what the forms leave open: the price a listing must reach to qualify for the
// exclusive Model A, and the buyer token fees. Both are admin-tunable in the
// database and are only written when a category is first created.
//
// modelRule fields:
//   allowsModelA       - can this category ever be Model A (exclusive)?
//   forcedModel        - if set ("A"|"B"), always this model regardless of inputs
//   maxUnitsForModelA  - quantity above this forces Model B (multi-unit rule)
//   thresholds         - min price (Rwf) per transaction type to qualify for Model A

import { FORM_ORDER, LISTING_FORMS, feeTiersFor } from "./listingForms.js";

// Bump whenever CATEGORIES changes shape or content: a deployed app re-syncs
// its catalog the first time it sees a new version (src/lib/catalogSync.js).
export const CATALOG_VERSION = "2026-12-12-pricing-filters";

const THRESHOLDS = {
  "real-estate": { rentMonthly: 1_500_000, sale: 50_000_000 },
  vehicles: { sale: 10_000_000 },
  "home-office-furniture": { sale: 3_000_000 },
  "made-in-rwanda": { sale: 3_000_000 },
  "home-appliances": { sale: 3_000_000 },
  "business-industry": { sale: 3_000_000 },
};

const TOKEN_FEES = {
  "real-estate": { buyer: 10_000, tenant: 5_000, client: 5_000 },
  vehicles: { buyer: 8_000, tenant: 8_000, client: 8_000 },
  "business-industry": { buyer: 8_000, tenant: 8_000, client: 8_000 },
};
const DEFAULT_TOKEN_FEE = { buyer: 5_000, tenant: 5_000, client: 5_000 };

export const CATEGORIES = FORM_ORDER.map((slug) => {
  const form = LISTING_FORMS[slug];
  const allowsModelA = form.models.includes("A");
  const firstTier = feeTiersFor(slug, form.transactionTypes[0])[0];
  return {
    slug,
    name: form.name,
    transactionTypes: form.transactionTypes,
    modelRule: {
      allowsModelA,
      forcedModel: allowsModelA ? null : "B",
      maxUnitsForModelA: allowsModelA ? 1 : 0,
      thresholds: THRESHOLDS[slug] || {},
    },
    // Lowest monthly posting fee, kept for anything that still shows one figure.
    listingFeeMonthly: firstTier?.monthly ?? 0,
    tokenFee: TOKEN_FEES[slug] || DEFAULT_TOKEN_FEE,
    commissionPercent: form.commission?.sale ?? 0,
    subcategories: form.subcategories.map((s) => ({
      slug: s.slug,
      name: s.name,
      // "Other" subcategories take the owner's own description instead.
      itemTypes: [],
      custom: Boolean(s.custom),
      // Empty = offered for every transaction type of the category.
      transactionTypes: s.transactionTypes || [],
    })),
  };
});

// Global platform defaults — singleton document.
export const DEFAULT_SETTINGS = {
  key: "global",
  vatRate: 0.18,
  currency: "Rwf",
  durationDiscounts: { 1: 0, 2: 0.2, 3: 0.3, 6: 0.4, 12: 0.5 },
  seeker: { postFee: 20_000, viewToken: 10_000, validityDays: [7, 14, 30] },
  penalty: { commissionPercent: 0.5, fixedAmount: 100_000 },
  tokenAccess: { otpRequired: true, maxUnlocksPerUserPerDay: 20 },
  fraud: {
    underReportTolerance: 0.3,
    maxNotConcluded: 3,
    duplicateWindowDays: 30,
    commissionGraceDays: 7,
  },
};
