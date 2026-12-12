// Token fee packs ("getownerinfo pricing updated", Part 3).
//
// A buyer, tenant or client no longer pays per listing. They buy a pack for
// the kind of listing they are looking at — 10 unlocks for one month, or 50
// for two months — and each unlock of owner contact and exact location in
// that group spends one credit. Amounts are Rwf, VAT inclusive.
//
// Pure data and helpers: the unlock panel shows exactly what the server charges.

export const PACK_OPTIONS = {
  monthly: { key: "monthly", credits: 10, days: 30, label: "10 unlocks · 1 month" },
  bimonthly: { key: "bimonthly", credits: 50, days: 60, label: "50 unlocks · 2 months" },
};

export const TOKEN_GROUPS = {
  "re-tenant": { label: "Real Estate – Tenants", prices: { monthly: 49_000, bimonthly: 199_000 } },
  "re-buyer": { label: "Real Estate – Buyers", prices: { monthly: 99_000, bimonthly: 499_000 } },
  "vehicle-renter": { label: "Vehicles – Renters", prices: { monthly: 29_000, bimonthly: 149_000 } },
  "vehicle-buyer": { label: "Vehicles – Buyers", prices: { monthly: 79_000, bimonthly: 299_000 } },
  business: { label: "Business Buyers", prices: { monthly: 99_000, bimonthly: 399_000 } },
  goods: { label: "Furniture / Electronics / Appliances / Made in Rwanda / Fashion", prices: { monthly: 19_000, bimonthly: 59_000 } },
  services: { label: "Services / Miscellaneous", prices: { monthly: 19_000, bimonthly: 59_000 } },
  jobs: { label: "Jobs", prices: { monthly: 5_000, bimonthly: 15_000 } },
};

/** Which pack covers a listing, from its category and deal type. */
export function tokenGroupFor(categorySlug, transactionType = "sale") {
  switch (categorySlug) {
    case "real-estate":
      return transactionType === "rent" ? "re-tenant" : "re-buyer";
    case "vehicles":
    case "vehicle-resellers":
      return transactionType === "rent" ? "vehicle-renter" : "vehicle-buyer";
    case "business-industry":
      return "business";
    case "jobs":
      return "jobs";
    case "services":
    case "others":
      return "services";
    default:
      // Furniture, electronics, appliances, Made in Rwanda, fashion. The
      // pricing names the first four; fashion is the same kind of goods.
      return "goods";
  }
}

/** The two purchasable packs for a group, with prices. */
export function packOffersFor(group) {
  const g = TOKEN_GROUPS[group];
  if (!g) return [];
  return Object.values(PACK_OPTIONS).map((p) => ({ ...p, group, groupLabel: g.label, amount: g.prices[p.key] }));
}
