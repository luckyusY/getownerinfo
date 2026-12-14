// GetOwnerInfo pricing policy — the one place fees are calculated.
//
// Source: "Approved Pricing Rules & Formula Reference", version 2026-12-14
// (02_GetOwnerInfo_Approved_Pricing_and_Formulas.docx). The calculator page,
// the Add Listing wizard and every server route import this module, so a quote
// shown in the browser is recomputed — never trusted — on the server.
//
// All amounts are RWF and already include 18% VAT; VAT is never added again.
// Pure JavaScript with no imports, so it runs in the browser and in Node.

export const PRICING_VERSION = "2026-12-14";
export const VAT_RATE = 0.18;

// Model B advertising duration discounts (months -> fraction off).
export const DURATION_DISCOUNTS = { 1: 0, 2: 0.2, 3: 0.3, 6: 0.4, 12: 0.5 };
export const DURATIONS = [1, 2, 3, 6, 12];

// Automatic quantity pricing covers 1 to 20 in every category; more is a
// custom quote approved by an administrator.
export const MAX_AUTO_QUANTITY = 20;

/**
 * The 13 schedules. `a` is Model A (null where it is not offered):
 *   min     - lowest eligible price (monthly rent for rentals)
 *   strict  - eligibility needs price ABOVE min, not equal (Real Estate sale)
 *   p0/r0, p1/r1 - rate anchors; the FEE AMOUNT is interpolated between them
 *   contract - rentals: the fee is charged on the full signed contract
 * `b` is Model B:
 *   p0/f0, p1/f1 - price-based monthly fee anchors (above p1 = custom quote)
 *   g0, g1       - quantity-based monthly fee for 1 and 20 listings
 *   quantityOnly - Jobs: positions only, no price, no averaging
 */
export const SCHEDULES = {
  real_estate_rent: {
    label: "Real Estate — Rent",
    priceName: "Monthly property rent",
    unit: "unit",
    a: { min: 1_500_000, p0: 1_500_000, r0: 0.1, p1: 10_000_000, r1: 0.05, contract: true },
    b: { p0: 500_000, f0: 100_000, p1: 10_000_000, f1: 1_000_000, g0: 100_000, g1: 1_000_000 },
  },
  real_estate_sale: {
    label: "Real Estate — Sale",
    priceName: "Property asking price",
    unit: "unit",
    a: { min: 150_000_000, strict: true, p0: 150_000_000, r0: 0.04, p1: 1_000_000_000, r1: 0.02 },
    b: { p0: 150_000_000, f0: 200_000, p1: 1_000_000_000, f1: 2_000_000, g0: 200_000, g1: 2_000_000 },
  },
  vehicles_rent: {
    label: "Vehicles & Motors — Rent",
    priceName: "Monthly vehicle rent",
    unit: "vehicle",
    a: { min: 1_500_000, p0: 1_500_000, r0: 0.1, p1: 10_000_000, r1: 0.05, contract: true },
    b: { p0: 1_500_000, f0: 29_000, p1: 2_000_000, f1: 49_000, g0: 30_000, g1: 500_000 },
  },
  vehicles_sale: {
    label: "Vehicles & Motors — Sale",
    priceName: "Vehicle asking price",
    unit: "vehicle",
    a: { min: 15_000_000, p0: 15_000_000, r0: 0.04, p1: 150_000_000, r1: 0.02 },
    b: { p0: 15_000_000, f0: 100_000, p1: 150_000_000, f1: 500_000, g0: 100_000, g1: 1_000_000 },
  },
  furniture_sale: {
    label: "Home & Office Furniture — Sale",
    priceName: "Item selling price",
    unit: "item",
    a: { min: 5_000_000, p0: 5_000_000, r0: 0.15, p1: 50_000_000, r1: 0.07 },
    b: { p0: 5_000_000, f0: 30_000, p1: 50_000_000, f1: 300_000, g0: 30_000, g1: 300_000 },
  },
  electronics_sale: {
    label: "Electronics — Sale",
    priceName: "Item selling price",
    unit: "item",
    a: null,
    b: { p0: 1_000_000, f0: 30_000, p1: 20_000_000, f1: 300_000, g0: 30_000, g1: 300_000 },
  },
  appliances_sale: {
    label: "Home Appliances — Sale",
    priceName: "Item selling price",
    unit: "item",
    a: { min: 5_000_000, p0: 5_000_000, r0: 0.15, p1: 50_000_000, r1: 0.07 },
    b: { p0: 5_000_000, f0: 30_000, p1: 50_000_000, f1: 300_000, g0: 30_000, g1: 300_000 },
  },
  jobs_positions: {
    label: "Jobs & Recruitment — Positions",
    priceName: "",
    unit: "position",
    a: null,
    b: { quantityOnly: true, g0: 30_000, g1: 300_000 },
  },
  services_sale: {
    label: "Services — Advertise service",
    priceName: "Service listing price",
    unit: "service",
    a: null,
    b: { p0: 1_000_000, f0: 30_000, p1: 20_000_000, f1: 300_000, g0: 30_000, g1: 300_000 },
  },
  business_sale: {
    label: "Business & Industry — Sale",
    priceName: "Item or business selling price",
    unit: "listing",
    a: { min: 15_000_000, p0: 15_000_000, r0: 0.15, p1: 150_000_000, r1: 0.07 },
    b: { p0: 15_000_000, f0: 50_000, p1: 150_000_000, f1: 500_000, g0: 50_000, g1: 500_000 },
  },
  fashion_sale: {
    label: "Fashion & Beauty — Sale",
    priceName: "Item selling price",
    unit: "item",
    a: null,
    b: { p0: 1_000_000, f0: 30_000, p1: 20_000_000, f1: 300_000, g0: 30_000, g1: 300_000 },
  },
  made_in_rwanda_sale: {
    label: "Made in Rwanda — Sale",
    priceName: "Item selling price",
    unit: "item",
    a: { min: 5_000_000, p0: 5_000_000, r0: 0.15, p1: 50_000_000, r1: 0.07 },
    b: { p0: 5_000_000, f0: 30_000, p1: 50_000_000, f1: 300_000, g0: 30_000, g1: 300_000 },
  },
  other_sale: {
    label: "Other Categories — Sale",
    priceName: "Item selling price",
    unit: "item",
    a: null,
    b: { p0: 15_000_000, f0: 50_000, p1: 150_000_000, f1: 500_000, g0: 50_000, g1: 500_000 },
  },
};

/** Which schedule a listing uses: category + rent/sale. */
export function scheduleKeyFor(categorySlug, transactionType = "sale") {
  const rent = transactionType === "rent";
  switch (categorySlug) {
    case "real-estate":
      return rent ? "real_estate_rent" : "real_estate_sale";
    case "vehicles":
    case "vehicle-resellers":
      return rent ? "vehicles_rent" : "vehicles_sale";
    case "home-office-furniture":
      return "furniture_sale";
    case "electronics":
      return "electronics_sale";
    case "home-appliances":
      return "appliances_sale";
    case "jobs":
      return "jobs_positions";
    case "services":
      return "services_sale";
    case "business-industry":
      return "business_sale";
    case "fashion-beauty":
      return "fashion_sale";
    case "made-in-rwanda":
      return "made_in_rwanda_sale";
    default:
      return "other_sale";
  }
}

export function scheduleFor(categorySlug, transactionType) {
  return SCHEDULES[scheduleKeyFor(categorySlug, transactionType)];
}

/** Listing structures. Model A is only for a single asset (or a whole building marketed as one). */
export const STRUCTURES = {
  single: "Single item / owner",
  whole_building: "Entire building as one asset",
  multiple_units: "Multiple similar units",
  reseller: "Reseller / dealer",
};

export function structuresFor(categorySlug) {
  return Object.keys(STRUCTURES).filter((k) => k !== "whole_building" || categorySlug === "real-estate");
}

export function interpolate(x, x0, x1, y0, y1) {
  if (x1 === x0) return y0;
  return y0 + ((x - x0) / (x1 - x0)) * (y1 - y0);
}

const num = (v) => {
  const n = typeof v === "string" && v.trim() === "" ? NaN : Number(v);
  return Number.isFinite(n) ? n : NaN;
};

// ------------------------------------------------------------------ Model A

/**
 * Is Model A on offer for these inputs? Price is the asking price, or the
 * monthly rent for rentals. Location never matters.
 * @returns {{ eligible: boolean, reason: string }}
 */
export function modelAEligibility({ categorySlug, transactionType, price, quantity = 1, structure = "single" }) {
  const s = scheduleFor(categorySlug, transactionType);
  const a = s.a;
  if (!a) return { eligible: false, reason: `${s.label} listings use Model B only.` };
  const q = num(quantity);
  if (!(q === 1)) return { eligible: false, reason: "Model A is for one single asset; several units or listings use Model B." };
  if (structure === "multiple_units" || structure === "reseller") {
    return { eligible: false, reason: "Multiple units and resellers use Model B." };
  }
  if (structure === "whole_building" && categorySlug !== "real-estate") {
    return { eligible: false, reason: "Only Real Estate can list a whole building as one asset." };
  }
  const p = num(price);
  if (!(p > 0)) return { eligible: false, reason: `Enter the ${s.priceName.toLowerCase()} to check Model A.` };
  const ok = a.strict ? p > a.min : p >= a.min;
  if (!ok) {
    return {
      eligible: false,
      reason: `Model A needs ${a.strict ? "more than" : "at least"} ${a.min.toLocaleString("en-US")} RWF${a.contract ? " monthly rent" : ""}.`,
    };
  }
  return { eligible: true, reason: "This single asset qualifies for Model A or Model B." };
}

/**
 * Model A Marketing Fee on a transaction value (sale price, or monthly rent
 * for rentals with the contract length). The FEE AMOUNT is interpolated
 * between the anchors; above the upper anchor the lower rate applies to the
 * actual value. Below the lower anchor (a deal that closed under the
 * eligibility price) the opening rate applies to the actual value.
 *
 * @returns {{ fee, effectiveRate, base, basis } | null} null when Model A is not offered.
 */
export function modelAFee({ categorySlug, transactionType, value, contractMonths = 12 }) {
  const a = scheduleFor(categorySlug, transactionType).a;
  if (!a) return null;
  const v = num(value);
  if (!(v > 0)) return null;
  const months = a.contract ? Math.max(1, Math.round(num(contractMonths) || 0) || 12) : 1;
  const base = v * months; // sale price, or full signed contract value
  let fee;
  if (v <= a.p0) fee = v * a.r0 * months;
  else if (v >= a.p1) fee = v * a.r1 * months;
  else fee = interpolate(v, a.p0, a.p1, a.p0 * a.r0 * months, a.p1 * a.r1 * months);
  fee = Math.round(fee);
  return {
    fee,
    effectiveRate: base > 0 ? fee / base : 0,
    base,
    months,
    basis: a.contract ? `${months}-month signed contract at ${Math.round(v).toLocaleString("en-US")} RWF a month` : "final verified sale price",
  };
}

// ------------------------------------------------------------------ Model B

/**
 * Model B advertising fee.
 * monthly = (price component + quantity component) / 2 (Jobs: quantity only)
 * total   = monthly × months × (1 − discount), rounded to the nearest RWF.
 *
 * Quantities over 20, or a price above the upper price reference, return
 * { quote: true } — never an automatic payable amount.
 */
export function modelBFee({ categorySlug, transactionType, price, quantity, months = 1 }) {
  const key = scheduleKeyFor(categorySlug, transactionType);
  const b = SCHEDULES[key].b;
  const q = num(quantity);
  const m = Number(months);
  const discountRate = DURATION_DISCOUNTS[m];
  const base = { pricingVersion: PRICING_VERSION, schedule: key, months: m, discountRate };

  if (!Number.isInteger(q) || q < 1) return { ...base, ok: false, error: "Enter how many listings or units (a whole number from 1)." };
  if (discountRate === undefined) return { ...base, ok: false, error: "Choose 1, 2, 3, 6 or 12 months." };
  if (q > MAX_AUTO_QUANTITY) {
    return { ...base, ok: false, quote: true, quoteReason: `More than ${MAX_AUTO_QUANTITY} listings or units need a custom quote.` };
  }
  const quantityComponent = interpolate(q, 1, MAX_AUTO_QUANTITY, b.g0, b.g1);

  let priceComponent = null;
  let monthly;
  if (b.quantityOnly) {
    monthly = quantityComponent;
  } else {
    const p = num(price);
    if (!(p > 0)) return { ...base, ok: false, error: "Enter the price to calculate the fee." };
    if (p > b.p1) {
      return {
        ...base,
        ok: false,
        quote: true,
        quoteReason: `Prices above ${b.p1.toLocaleString("en-US")} RWF need a custom quote.`,
      };
    }
    priceComponent = p <= b.p0 ? b.f0 : interpolate(p, b.p0, b.p1, b.f0, b.f1);
    monthly = (priceComponent + quantityComponent) / 2;
  }

  const grossBeforeDiscount = monthly * m;
  const total = Math.round(grossBeforeDiscount * (1 - discountRate));
  const netExVat = Math.round(total / (1 + VAT_RATE));
  return {
    ...base,
    ok: true,
    quantity: q,
    priceComponent: priceComponent == null ? null : Math.round(priceComponent),
    quantityComponent: Math.round(quantityComponent),
    monthly: Math.round(monthly),
    baseMonthlyFee: Math.round(monthly),
    grossBeforeDiscount: Math.round(grossBeforeDiscount),
    total,
    vatPortion: total - netExVat,
    netExVat,
  };
}

/**
 * Everything a pricing screen needs for one set of inputs.
 */
export function priceListing({ categorySlug, transactionType = "sale", price, quantity, structure = "single", months = 1, contractMonths = 12 }) {
  const schedule = scheduleFor(categorySlug, transactionType);
  const eligibility = modelAEligibility({ categorySlug, transactionType, price, quantity, structure });
  const b = modelBFee({ categorySlug, transactionType, price, quantity, months });
  const a = eligibility.eligible ? modelAFee({ categorySlug, transactionType, value: price, contractMonths }) : null;
  return {
    pricingVersion: PRICING_VERSION,
    scheduleKey: scheduleKeyFor(categorySlug, transactionType),
    schedule,
    eligibility,
    modelA: a,
    modelB: b,
  };
}
