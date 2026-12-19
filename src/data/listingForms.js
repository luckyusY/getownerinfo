// The GETOWNERINFO listing forms, one entry per category.
//
// Transcribed from the official category forms (Real Estate, Home & Office
// Furniture, Home Appliances, Electronics, Fashion & Beauty, Business &
// Industry, Jobs & Recruitment, Services & Professional Solutions, Others,
// Made in Rwanda). This file is the single source of truth for:
//   - the subcategories each form offers,
//   - the category-specific public fields ("filters & specifications"),
//   - which contact fields are unlocked after the token payment,
//   - the Model B posting-fee tiers and the Model A commission,
//   - the declarations the owner signs.
//
// It has no server-only imports, so the listing wizard renders exactly what the
// server validates and records.

const NUMBERS_1_TO_16 = [
  ...Array.from({ length: 15 }, (_, i) => String(i + 1)),
  "16+",
];

const CONDITION_NEW_USED = ["New", "Used"];

// Brand lists from "Categories & filters".
const CAR_BRANDS = ["Toyota", "Nissan", "Mitsubishi", "Suzuki", "Honda", "Hyundai", "Kia", "Volkswagen", "Ford", "Mercedes-Benz", "Others"];
const MOTORCYCLE_BRANDS = ["TVS", "Bajaj", "SPIRO", "Honda", "Yamaha", "Suzuki", "Hero", "Dayun", "Haojin", "Zongshen", "Others"];
const ELECTRONICS_BRANDS = ["Samsung", "Apple", "Tecno", "Infinix", "Xiaomi", "Huawei", "HP", "Dell", "Lenovo", "Sony", "Others"];
const APPLIANCE_BRANDS = ["LG", "Samsung", "Hisense", "Bosch", "Whirlpool", "Midea", "Panasonic", "Others"];
const BUSINESS_TYPES = ["Restaurants / Cafes / Food Businesses", "Retail Shops / Boutiques / Stores", "Service Businesses (Salons, Car Wash, Repair Shops, etc.)", "Manufacturing / Production Units", "Agricultural / Agro-Processing Businesses", "Tech / Digital Businesses (Websites, Apps, Agencies)", "Hotels / Lodging / Guesthouses", "Health / Medical Businesses (Clinics, Pharmacies, Labs)", "Transport & Logistics Businesses", "Education / Training Centers", "Printing / Publishing / Media Houses", "Wholesale / Distribution", "Franchises", "Real Estate / Property Management Businesses", "Import / Export Businesses", "Construction / Contracting Firms", "Security Services Companies", "Energy / Utilities Businesses", "Entertainment / Event Management Businesses"];
// Vehicle subcategories that carry the full car filter set.
const MOTOR_VEHICLES = ["cars", "buses", "pickups-vans", "trucks"];
const OTHER_VEHICLE_SUBS = ["heavy-machinery", "auto-parts", "boats", "other"];
// Year of manufacture, newest first.
const YEARS = Array.from({ length: 2027 - 1980 + 1 }, (_, i) => String(2027 - i));
const EXPERIENCE_LEVELS = ["Entry", "Mid", "Senior", "Manager", "Executive", "Other"];
const WORK_MODES = ["On-site", "Remote", "Hybrid"];

// Exact address fields shared by every form ("Exact Address" block).
const ADDRESS_FIELDS = ["street", "houseNumber", "mapsLink"];

// Contact fields every form unlocks after the token payment.
const BASE_CONTACT = [
  "ownerName",
  "ownerPhone",
  "ownerEmail",
  "whatsapp",
  "ownerPhone2",
  "companyName",
  "tin",
  "managerName",
  "thirdPartyName",
  "thirdPartyPhone",
  "thirdPartyEmail",
];

/** Labels for every contact / exact-address field any form uses. */
export const CONTACT_FIELD_LABELS = {
  ownerName: "Owner full name",
  companyName: "Company name (if applicable)",
  tin: "TIN number (if company)",
  managerName: "Company / manager representative name",
  whatsapp: "WhatsApp number",
  ownerPhone: "Phone number 1",
  ownerEmail: "Owner email",
  ownerPhone2: "Phone number 2",
  keysManagerName: "Key manager / caretaker name",
  keysManagerPhone: "Caretaker phone",
  keysManagerEmail: "Caretaker email",
  thirdPartyContact: "Third-party / other contact person",
  thirdPartyName: "Third-party / other contact person — full name",
  thirdPartyPhone: "Third-party phone",
  thirdPartyEmail: "Third-party email",
  driverName: "Driver name (optional)",
  driverPhone: "Driver phone",
  yardAddress: "Parking / yard address",
  exactLocation: "Exact location",
  adminNotes: "Notes / comments for admin",
  applicationMethod: "Application method",
  applicationLink: "Application link (if any)",
  recruiterIntro: "Recruiter background / introduction",
  portfolioLinks: "Portfolio / catalog links (if any)",
  portfolioDescription: "Portfolio description",
  upi: "UPI number",
  street: "Street",
  houseNumber: "House number",
  mapsLink: "Google Maps pin / WhatsApp location",
};

// Contact fields that hold a phone number and are checked as one.
export const PHONE_CONTACT_FIELDS = ["ownerPhone", "ownerPhone2", "whatsapp", "keysManagerPhone", "thirdPartyPhone", "driverPhone"];
export const EMAIL_CONTACT_FIELDS = ["ownerEmail", "keysManagerEmail", "thirdPartyEmail"];

/**
 * A phone number written with its country code (the review asks for this on
 * every contact): "+", then 8 to 15 digits, spaces and dashes allowed.
 */
export function isIntlPhone(value) {
  if (typeof value !== "string") return false;
  const v = value.trim();
  if (!/^\+[1-9][0-9 ()-]{6,22}$/.test(v)) return false;
  const digits = v.replace(/\D/g, "").length;
  return digits >= 8 && digits <= 15;
}

export function isEmail(value) {
  return typeof value === "string" && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(value.trim());
}
// Contact fields kept in listing.location rather than listing.contact.
export const LOCATION_CONTACT_FIELDS = ["upi", "street", "houseNumber", "mapsLink", "yardAddress", "exactLocation"];

/** Model A exclusivity choices, in days (the forms' "GetOwnerInfo rights"). */
export const EXCLUSIVITY_DAY_OPTIONS = [30, 60, 90, 180];
export const MIN_CUSTOM_EXCLUSIVITY_DAYS = 181;
export const MAX_EXCLUSIVITY_DAYS = 730;

export const DESCRIPTION_MAX_WORDS = 600;

// Real estate rentals under Model A pick one of two commission plans.
export const RENT_COMMISSION_PLANS = {
  one_time: {
    label: "Option 1 — One-time marketing fee",
    lines: [
      "Short-term (3 months or less): 10% of the total rent",
      "Long-term (4 months or more): 50% of one month's rent",
    ],
    shortTermMaxMonths: 3,
    shortTermPercent: 0.1,
    longTermPercentOfOneMonth: 0.5,
  },
  ongoing: {
    label: "Option 2 — Ongoing marketing fee",
    lines: ["8% of the rent every month until the tenant checks out"],
    monthlyPercent: 0.08,
  },
};

// Field definitions. `type` drives both the input and the server check:
//   select  - one of `options`
//   chips   - any number of `options`
//   yesno   - "Yes" | "No"
//   text / textarea / number / date
// `showIf` hides a field unless the condition holds; a hidden field is never
// required and never stored.
const F = {
  condition: { key: "condition", label: "Condition", type: "select", options: CONDITION_NEW_USED },
  warranty: { key: "warranty", label: "Warranty", type: "yesno" },
  colorStyle: { key: "colorStyle", label: "Color / style", type: "text" },
  experienceLevel: { key: "experienceLevel", label: "Experience level", type: "select", options: EXPERIENCE_LEVELS },
  skills: { key: "skills", label: "Skills / keywords", type: "text", placeholder: "Separate with commas" },
};

export const LISTING_FORMS = {
  "real-estate": {
    name: "Real Estate",
    formTitle: "Real Estate Listing Form",
    sellerLabel: "Seller / Landlord",
    models: ["A", "B"],
    transactionTypes: ["rent", "sale"],
    // Rentals and sales offer different subcategories ("Categories & filters").
    subcategories: [
      { slug: "house-villa", name: "House / Villa" },
      { slug: "apartment", name: "Apartment" },
      { slug: "studio-room", name: "Studio / Room", transactionTypes: ["rent"] },
      { slug: "commercial", name: "Commercial" },
      { slug: "land-plot", name: "Land / Plot" },
      { slug: "short-term-hotels", name: "Short-Term / Hotels", transactionTypes: ["rent"] },
      { slug: "entire-building", name: "Entire Building / Block" },
      { slug: "developers-projects", name: "Developers' Projects", transactionTypes: ["sale"] },
      { slug: "other", name: "Other", custom: true },
    ],
    fields: [
      { key: "bedrooms", label: "Bedrooms", type: "select", options: ["Studio", ...NUMBERS_1_TO_16] },
      { key: "bathrooms", label: "Bathrooms", type: "select", options: NUMBERS_1_TO_16 },
      { key: "toilets", label: "Toilets", type: "select", options: NUMBERS_1_TO_16 },
      { key: "floor", label: "Floor / level", type: "select", options: ["Ground", ...NUMBERS_1_TO_16] },
      { key: "sizeSqm", label: "Size (sqm)", type: "number" },
      { key: "landAcres", label: "Land size (acres)", type: "number", showIf: { transactionType: "sale" } },
      {
        key: "propertyUse",
        label: "Property use",
        type: "select",
        options: ["Residential", "Office", "Shop", "Retail", "Warehouse", "Agriculture", "Industry", "Hospitality", "Institutional", "Recreational", "Mixed"],
      },
      { key: "furnishing", label: "Furnishing", type: "select", options: ["Furnished", "Semi-Furnished", "Unfurnished"] },
      { key: "amenities", label: "Amenities", type: "chips", options: ["Serviced", "Parking", "Security", "Elevator", "Water", "Power Backup", "Internet"] },
      { key: "specialFeatures", label: "Special features", type: "chips", options: ["Garden", "Balcony", "Security", "Elevator", "Backup Power"] },
      { key: "parking", label: "Parking", type: "yesno" },
      { key: "availability", label: "Availability", type: "select", options: ["Immediate", "1 Month", "3 Months", "6+ Months"] },
      { key: "leaseTerm", label: "Lease term", type: "select", options: ["Short-Term", "Long-Term"], showIf: { transactionType: "rent" } },
      { key: "constructionStatus", label: "Construction status", type: "select", options: ["Ready", "Under Construction", "Off-plan"], showIf: { transactionType: "sale" } },
      { key: "otherDetails", label: "Other details", type: "textarea" },
    ],
    price: { sale: "Sale price (Rwf)", rent: "Rent per month (Rwf)" },
    quantity: { label: "Units / listings covered", hint: "Single unit, 2–5, or 6–50 units." },
    media: { maxImages: 30, imagesRequired: true, documentsLabel: "Attachment (e.g. floor plan)", maxDocuments: 5 },
    contact: [...BASE_CONTACT, "keysManagerName", "keysManagerPhone", "keysManagerEmail", "upi", ...ADDRESS_FIELDS],
    fees: {
      rent: [
        { upTo: 1, monthly: 100_000, label: "Single unit / listing" },
        { upTo: 5, monthly: 200_000, label: "2–5 units / listings" },
        { upTo: 50, monthly: 1_000_000, label: "6–50 units / listings" },
      ],
      sale: [
        { upTo: 1, monthly: 200_000, label: "Single unit / listing" },
        { upTo: 5, monthly: 300_000, label: "2–5 units / listings" },
        { upTo: 50, monthly: 2_000_000, label: "6–50 units / listings" },
      ],
    },
    commission: { sale: 0.02, rentPlans: true },
    declaration: { fee: "my property does not get a client", audience: "its clients", change: "price" },
  },

  "home-office-furniture": {
    name: "Home & Office Furniture",
    formTitle: "Home & Office Furniture Listing Form",
    models: ["A", "B"],
    transactionTypes: ["sale"],
    subcategories: [
      { slug: "home-furniture", name: "Home Furniture" },
      { slug: "office-furniture", name: "Office Furniture" },
      { slug: "school-institutional", name: "School / Institutional Furniture" },
      { slug: "outdoor-garden", name: "Outdoor & Garden Furniture" },
      { slug: "storage-shelving", name: "Storage & Shelving" },
      { slug: "other", name: "Others", custom: true },
    ],
    fields: [
      { key: "material", label: "Material", type: "select", options: ["Wood", "Metal", "Plastic", "Mixed"] },
      F.condition,
      { key: "assemblyRequired", label: "Assembly required", type: "yesno" },
      F.colorStyle,
    ],
    price: { sale: "Listing sale price (Rwf)" },
    quantity: { label: "Listings covered", hint: "1–5, 6–20, or 21–50 listings." },
    media: { maxImages: 10, imagesRequired: true, documentsLabel: "Attachment (specs sheet / invoice / brochure)", maxDocuments: 5 },
    contact: [...BASE_CONTACT, ...ADDRESS_FIELDS],
    fees: {
      sale: [
        { upTo: 5, monthly: 50_000, label: "1–5 listings" },
        { upTo: 20, monthly: 150_000, label: "6–20 listings" },
        { upTo: 50, monthly: 400_000, label: "21–50 listings" },
      ],
    },
    commission: { sale: 0.1 },
    declaration: { fee: "my item does not get a client", audience: "its clients", change: "price" },
  },

  "home-appliances": {
    name: "Home Appliances",
    formTitle: "Home Appliances Listing Form",
    models: ["A", "B"],
    transactionTypes: ["sale"],
    subcategories: [
      { slug: "refrigerators", name: "Refrigerators" },
      { slug: "cookers-ovens", name: "Cookers & Ovens" },
      { slug: "washing-machines", name: "Washing Machines" },
      { slug: "air-conditioners", name: "Air Conditioners" },
      { slug: "microwaves", name: "Microwaves" },
      { slug: "water-heaters", name: "Water Heaters" },
      { slug: "generators-power", name: "Generators & Power Backup" },
      { slug: "other", name: "Others", custom: true },
    ],
    fields: [
      { key: "brand", label: "Make / brand", type: "select", options: APPLIANCE_BRANDS },
      { key: "brandOther", label: "Brand (other)", type: "text", showIf: { field: "brand", equals: "Others" } },
      F.condition,
      { key: "powerType", label: "Power type", type: "select", options: ["Electric", "Gas", "Solar", "Hybrid", "Other"] },
      F.warranty,
      F.colorStyle,
      { key: "material", label: "Material (optional)", type: "select", options: ["Metal", "Plastic", "Mixed", "Other"] },
      { key: "specialFeatures", label: "Special features", type: "text" },
    ],
    price: { sale: "Price (Rwf)" },
    quantity: { label: "Listings covered", hint: "1–5, 6–20, or 21–50 listings." },
    media: { maxImages: 10, imagesRequired: true, documentsLabel: "Attachments (manuals, certificates, etc.)", maxDocuments: 5 },
    contact: [...BASE_CONTACT, "upi", ...ADDRESS_FIELDS],
    fees: {
      sale: [
        { upTo: 5, monthly: 50_000, label: "1–5 listings" },
        { upTo: 20, monthly: 150_000, label: "6–20 listings" },
        { upTo: 50, monthly: 400_000, label: "21–50 listings" },
      ],
    },
    commission: { sale: 0.1 },
    declaration: { fee: "my item does not get a client", audience: "its clients", change: "price" },
  },

  electronics: {
    name: "Electronics",
    formTitle: "Electronics Listing Form",
    models: ["B"],
    transactionTypes: ["sale"],
    subcategories: [
      { slug: "phones", name: "Phones & Smartphones" },
      { slug: "laptops-tablets", name: "Laptops & Tablets" },
      { slug: "desktops-accessories", name: "Desktops & Accessories" },
      { slug: "tvs-audio", name: "TVs & Audio Systems" },
      { slug: "cameras", name: "Cameras & Photography" },
      { slug: "other", name: "Other", custom: true },
    ],
    fields: [
      { key: "brand", label: "Brand / make", type: "select", options: ELECTRONICS_BRANDS },
      { key: "brandOther", label: "Brand (other)", type: "text", showIf: { field: "brand", equals: "Others" } },
      { key: "model", label: "Model", type: "text" },
      { key: "condition", label: "Condition", type: "select", options: ["New", "Used", "Refurbished"] },
      F.warranty,
      { key: "specs", label: "Specs (RAM / storage / screen size)", type: "text", placeholder: "e.g. 8GB RAM, 256GB, 14 inch" },
    ],
    price: { sale: "Price (Rwf)" },
    quantity: { label: "Listings covered", hint: "1–5, 6–20, or 21–50 listings." },
    media: { maxImages: 10, imagesRequired: true, documentsLabel: "Attachment (e.g. invoice, warranty proof)", maxDocuments: 5 },
    contact: [...BASE_CONTACT, "exactLocation", ...ADDRESS_FIELDS],
    fees: {
      sale: [
        { upTo: 5, monthly: 30_000, label: "1–5 listings" },
        { upTo: 20, monthly: 100_000, label: "6–20 listings" },
        { upTo: 50, monthly: 300_000, label: "21–50 listings" },
      ],
    },
    commission: {},
    declaration: { fee: "my item does not get a client", audience: "its clients", change: "price" },
  },

  "fashion-beauty": {
    name: "Fashion & Beauty",
    formTitle: "Fashion & Beauty Listing Form",
    models: ["B"],
    transactionTypes: ["sale"],
    subcategories: [
      { slug: "mens-fashion", name: "Men's Fashion" },
      { slug: "womens-fashion", name: "Women's Fashion" },
      { slug: "kids-wear", name: "Kids Wear" },
      { slug: "shoes-bags", name: "Shoes & Bags" },
      { slug: "jewelry-watches", name: "Jewelry & Watches" },
      { slug: "beauty-cosmetics", name: "Beauty & Cosmetics" },
      { slug: "tailoring", name: "Tailoring & Custom Wear" },
      { slug: "other", name: "Others", custom: true },
    ],
    fields: [
      { key: "size", label: "Size", type: "select", options: ["XS", "S", "M", "L", "XL", "XXL", "Custom"] },
      { key: "sizeCustom", label: "Custom size", type: "text", showIf: { field: "size", equals: "Custom" } },
      { key: "gender", label: "Gender", type: "select", options: ["Male", "Female", "Other"] },
      { key: "genderOther", label: "Gender (other)", type: "text", showIf: { field: "gender", equals: "Other" } },
      F.condition,
    ],
    price: { sale: "Listing price per unit / set (Rwf)" },
    quantity: { label: "Listings covered", hint: "1–10, 11–30, or 31–50 listings." },
    media: { maxImages: 10, imagesRequired: true, documentsLabel: "Attachment (optional — specs / invoice / catalog)", maxDocuments: 5 },
    contact: [...BASE_CONTACT, "portfolioLinks", ...ADDRESS_FIELDS],
    fees: {
      sale: [
        { upTo: 10, monthly: 30_000, label: "1–10 listings" },
        { upTo: 30, monthly: 100_000, label: "11–30 listings" },
        { upTo: 50, monthly: 300_000, label: "31–50 listings" },
      ],
    },
    commission: {},
    declaration: { fee: "the items do not sell", audience: "clients", change: "price or item detail" },
  },

  "business-industry": {
    name: "Business & Industry",
    formTitle: "Business & Industry Listing Form",
    models: ["A", "B"],
    transactionTypes: ["sale"],
    subcategories: [
      { slug: "food-business", name: "Restaurants / Cafes / Food Businesses" },
      { slug: "retail-shops", name: "Retail Shops / Boutiques / Stores" },
      { slug: "service-business", name: "Service Businesses (Salons, Car Wash, Repair Shops, etc.)" },
      { slug: "manufacturing", name: "Manufacturing / Production Units" },
      { slug: "agro-processing", name: "Agricultural / Agro-Processing Businesses" },
      { slug: "tech-digital", name: "Tech / Digital Businesses (Websites, Apps, Agencies)" },
      { slug: "hotels-lodging", name: "Hotels / Lodging / Guesthouses" },
      { slug: "health-medical", name: "Health / Medical Businesses (Clinics, Pharmacies, Labs)" },
      { slug: "transport-logistics", name: "Transport & Logistics Businesses" },
      { slug: "education-training", name: "Education / Training Centers" },
      { slug: "printing-media", name: "Printing / Publishing / Media Houses" },
      { slug: "wholesale", name: "Wholesale / Distribution" },
      { slug: "franchises", name: "Franchises" },
      { slug: "property-management", name: "Real Estate / Property Management Businesses" },
      { slug: "import-export", name: "Import / Export Businesses" },
      { slug: "construction", name: "Construction / Contracting Firms" },
      { slug: "security", name: "Security Services Companies" },
      { slug: "energy-utilities", name: "Energy / Utilities Businesses" },
      { slug: "entertainment-events", name: "Entertainment / Event Management Businesses" },
      { slug: "other", name: "Other Businesses", custom: true },
    ],
    fields: [
      { key: "alsoSubcategories", label: "Also fits (optional — choose any other types this business covers)", type: "chips", options: BUSINESS_TYPES },
      { key: "businessType", label: "Business type / industry", type: "text" },
      { key: "sizeCapacity", label: "Size / capacity / staff count", type: "text" },
      { key: "equipmentIncluded", label: "Equipment / assets included", type: "yesno" },
      { key: "revenueProfit", label: "Annual revenue and costs / profit range (optional)", type: "text" },
      { key: "operationalStatus", label: "Condition / operational status", type: "select", options: ["Running", "Needs Investment", "Shutdown"] },
      { key: "role", label: "Your role", type: "select", options: ["Owner", "Manager"] },
    ],
    price: { sale: "Sale price (Rwf)" },
    quantity: { label: "Businesses / franchises covered", hint: "1 business, or 2–5 businesses." },
    media: { maxImages: 10, imagesRequired: true, documentsLabel: "Documents / brochures / financials", maxDocuments: 5, portfolioLabel: "Portfolio / assets media (max 5)", maxPortfolio: 5 },
    contact: [...BASE_CONTACT, "portfolioDescription", ...ADDRESS_FIELDS],
    fees: {
      sale: [
        { upTo: 1, monthly: 200_000, label: "1 business listing" },
        { upTo: 5, monthly: 500_000, label: "2–5 business listings" },
      ],
    },
    commission: { sale: 0.1 },
    declaration: { fee: "my business does not sell", audience: "potential buyers", change: "price or business detail" },
  },

  jobs: {
    name: "Jobs & Recruitment",
    formTitle: "Jobs & Recruitment Listing Form",
    sellerLabel: "Employer",
    models: ["B"],
    transactionTypes: ["sale"],
    subcategoryLabel: "Job type",
    subcategories: [
      { slug: "full-time", name: "Full-Time" },
      { slug: "part-time", name: "Part-Time" },
      { slug: "contract-freelance", name: "Contract / Freelance" },
      { slug: "internships", name: "Internships" },
      { slug: "scholarships-training", name: "Scholarships / Training" },
      { slug: "domestic-jobs", name: "Domestic Jobs" },
      { slug: "other", name: "Others", custom: true },
    ],
    fields: [
      {
        key: "industry",
        label: "Industry / sector",
        type: "chips",
        required: true,
        options: [
          "Information Technology", "Telecommunications", "Banking & Finance", "Accounting", "Sales & Marketing",
          "Hospitality & Tourism", "Construction", "Real Estate", "Transport & Logistics", "Manufacturing",
          "Education", "Healthcare", "NGOs & Development", "Agriculture", "Mining & Energy",
          "Retail & Supermarket", "Security Services", "Media & Communication", "Government / Public Sector",
          "Customer Service", "Others",
        ],
      },
      { key: "workMode", label: "Work mode", type: "select", options: WORK_MODES },
      F.experienceLevel,
      { key: "educationLevel", label: "Education level", type: "select", options: ["None", "High School", "Diploma", "Bachelor", "Master", "PhD", "Other"] },
      F.skills,
      { key: "applicationDeadline", label: "Application deadline", type: "date", required: true },
    ],
    titleLabel: "Job title",
    descriptionHint: "Focus only on the role, requirements and responsibilities — no business name, introduction or application method.",
    // Jobs are priced by positions only; the salary is information for applicants.
    priceOptional: true,
    price: { sale: "Salary per month / contract (Rwf, optional)" },
    quantity: { label: "Number of positions", hint: "1 position, 2–5, or 6–30 positions." },
    media: {
      maxImages: 5,
      imagesRequired: false,
      imagesLabel: "Images (optional — company logo / office photos)",
      documentsLabel: "Job posting documents",
      documentsRequired: true,
      maxDocuments: 5,
    },
    contact: [...BASE_CONTACT, "applicationMethod", "applicationLink", "recruiterIntro", ...ADDRESS_FIELDS],
    contactLabels: { ownerName: "Employer / owner full name", companyName: "Company name", managerName: "Company / HR representative name", thirdPartyContact: "Third-party / HR contact (if any)" },
    fees: {
      sale: [
        { upTo: 1, monthly: 30_000, label: "1 position / listing" },
        { upTo: 5, monthly: 100_000, label: "2–5 positions / listings" },
        { upTo: 30, monthly: 300_000, label: "6–30 positions / listings" },
      ],
    },
    commission: {},
    declaration: { fee: "the job does not attract applicants", audience: "applicants", change: "salary or job detail" },
  },

  services: {
    name: "Services & Professional Solutions",
    formTitle: "Services & Professional Solutions Listing Form",
    sellerLabel: "Service provider",
    models: ["B"],
    transactionTypes: ["sale"],
    subcategories: [
      { slug: "home-services", name: "Home Services" },
      { slug: "legal", name: "Legal Services" },
      { slug: "accounting-audit", name: "Accounting & Audit" },
      { slug: "it-digital", name: "IT & Digital Services" },
      { slug: "marketing-advertising", name: "Marketing & Advertising" },
      { slug: "construction-engineering", name: "Construction & Engineering" },
      { slug: "architecture-interior", name: "Architecture & Interior Design" },
      { slug: "automotive", name: "Automotive Services" },
      { slug: "health-medical", name: "Health & Medical" },
      { slug: "education-training", name: "Education & Training" },
      { slug: "cleaning-waste", name: "Cleaning & Waste Management" },
      { slug: "security", name: "Security Services" },
      { slug: "transport-logistics", name: "Transport & Logistics" },
      { slug: "event-management", name: "Event Management" },
      { slug: "printing-branding", name: "Printing & Branding" },
      { slug: "insurance", name: "Insurance Services" },
      { slug: "hospitality", name: "Hospitality Services" },
      { slug: "real-estate-services", name: "Real Estate Services" },
      { slug: "industrial", name: "Industrial Services" },
      { slug: "entertainment", name: "Entertainment" },
      { slug: "other", name: "Others", custom: true },
    ],
    fields: [
      { key: "serviceMode", label: "Service mode", type: "select", options: WORK_MODES },
      F.experienceLevel,
      F.skills,
      { key: "providerIntro", label: "Introduction / brief about the service provider", type: "textarea" },
    ],
    titleLabel: "Service title",
    descriptionHint: "Focus only on the service details — no company branding.",
    price: { sale: "Price / fee (Rwf)" },
    quantity: { label: "Service units / slots covered", hint: "1 service, 2–5, or 6–30 services." },
    media: {
      maxImages: 5,
      imagesRequired: false,
      imagesLabel: "Images (optional)",
      documentsLabel: "Documents (e.g. proposal, certificate)",
      documentsRequired: true,
      maxDocuments: 5,
      portfolioLabel: "Portfolios (max 5 files)",
      maxPortfolio: 5,
    },
    contact: [...BASE_CONTACT, "portfolioLinks", "portfolioDescription", ...ADDRESS_FIELDS],
    contactLabels: { ownerName: "Owner / service provider full name", managerName: "Contact / manager name", thirdPartyContact: "Third-party / assistant contact (if any)" },
    fees: {
      sale: [
        { upTo: 1, monthly: 30_000, label: "1 service" },
        { upTo: 5, monthly: 100_000, label: "2–5 services" },
        { upTo: 30, monthly: 300_000, label: "6–30 services" },
      ],
    },
    commission: {},
    declaration: { fee: "the service does not attract clients", audience: "clients", change: "service fee or detail" },
  },

  "made-in-rwanda": {
    name: "Made in Rwanda",
    formTitle: "Made in Rwanda Listing Form",
    models: ["A", "B"],
    transactionTypes: ["sale"],
    subcategories: [
      { slug: "fashion-textiles", name: "Fashion & Textiles" },
      { slug: "handicrafts-art", name: "Handicrafts & Art" },
      { slug: "furniture", name: "Furniture" },
      { slug: "food-beverages", name: "Food & Beverages" },
      { slug: "cosmetics-natural", name: "Cosmetics & Natural Products" },
      { slug: "construction-materials", name: "Construction Materials" },
      { slug: "other", name: "Others", custom: true },
    ],
    fields: [
      { key: "priceMax", label: "Max price (Rwf, optional)", type: "number", hint: "Fill this in when you sell a range of items." },
      { key: "certifiedMadeInRwanda", label: "Certified Made-in-Rwanda", type: "yesno" },
    ],
    price: { sale: "Price / min price (Rwf)" },
    quantity: { label: "Listings covered", hint: "1–10, 11–30, or 31–50 listings." },
    media: { maxImages: 10, imagesRequired: true, documentsLabel: "Attachment (e.g. certificate / invoice / brochure)", maxDocuments: 5, portfolioLabel: "Portfolio (media upload)", maxPortfolio: 5 },
    contact: [...BASE_CONTACT, "portfolioLinks", ...ADDRESS_FIELDS],
    fees: {
      sale: [
        { upTo: 10, monthly: 30_000, label: "1–10 listings" },
        { upTo: 30, monthly: 100_000, label: "11–30 listings" },
        { upTo: 50, monthly: 300_000, label: "31–50 listings" },
      ],
    },
    commission: { sale: 0.1 },
    declaration: { fee: "my item does not get a client", audience: "its clients", change: "price" },
  },

  others: {
    name: "Others / Miscellaneous",
    formTitle: "Others / Miscellaneous Listing Form",
    models: ["B"],
    transactionTypes: ["sale"],
    subcategories: [
      { slug: "unclassified", name: "Any Unclassified Items" },
      { slug: "custom-listings", name: "Custom Listings" },
      { slug: "other", name: "Others", custom: true },
    ],
    fields: [F.condition],
    price: { sale: "Price (Rwf)" },
    quantity: { label: "Listings covered", hint: "One listing per posting fee." },
    media: { maxImages: 10, imagesRequired: true, documentsLabel: "Attachment (optional — specs sheet / invoice / brochure)", maxDocuments: 5, portfolioLabel: "Portfolio media", maxPortfolio: 5 },
    contact: [...BASE_CONTACT, "portfolioLinks", ...ADDRESS_FIELDS],
    contactLabels: { ownerName: "Owner / service provider full name", managerName: "Contact / manager name" },
    // The owner picks the tier: the form prices by the item's class, not count.
    feeTierMode: "choice",
    fees: {
      sale: [
        { upTo: 1, monthly: 100_000, label: "Low-end item (1 listing)" },
        { upTo: 1, monthly: 200_000, label: "High-end item (1 listing)" },
      ],
    },
    commission: {},
    declaration: { fee: "my item does not get a client", audience: "its clients", change: "price" },
  },

  vehicles: {
    name: "Vehicles & Motors",
    formTitle: "Vehicles & Motors Listing",
    models: ["A", "B"],
    transactionTypes: ["sale", "rent"],
    subcategories: [
      { slug: "cars", name: "Cars (Private)" },
      { slug: "buses", name: "Buses & Passenger Vehicles" },
      { slug: "pickups-vans", name: "Pickups & Vans" },
      { slug: "trucks", name: "Trucks & Commercial Vehicles" },
      { slug: "motorcycles", name: "Motorcycles & Scooters" },
      { slug: "heavy-machinery", name: "Heavy Machinery & Construction Equipment" },
      { slug: "auto-parts", name: "Auto Parts & Accessories" },
      { slug: "boats", name: "Boats & Watercraft" },
      { slug: "other", name: "Other", custom: true },
    ],
    // "Vehicles & Motors Listing Form" (supplied 2026-12-19).
    fields: [
      // Basic vehicle information
      { key: "brand", label: "Make / brand", type: "select", options: CAR_BRANDS, required: true, showIf: { subcategory: MOTOR_VEHICLES } },
      { key: "brand", label: "Make / brand", type: "select", options: MOTORCYCLE_BRANDS, required: true, showIf: { subcategory: ["motorcycles"] } },
      { key: "brand", label: "Make / brand", type: "text", required: true, showIf: { subcategory: OTHER_VEHICLE_SUBS } },
      { key: "brandOther", label: "Make / brand (other)", type: "text", showIf: { field: "brand", equals: "Others" } },
      { key: "model", label: "Model", type: "text", required: true },
      { key: "year", label: "Year of manufacture", type: "select", options: YEARS, required: true },
      { key: "condition", label: "Condition", type: "select", options: ["New", "Used", "Reconditioned"], required: true },
      // Technical specifications
      { key: "mileageKm", label: "Mileage (km)", type: "number", showIf: { subcategory: [...MOTOR_VEHICLES, "motorcycles"] } },
      { key: "fuel", label: "Fuel type", type: "select", options: ["Petrol", "Diesel", "Hybrid", "Electric"], required: true, showIf: { subcategory: MOTOR_VEHICLES } },
      { key: "fuel", label: "Fuel type", type: "select", options: ["Petrol", "Electric"], required: true, showIf: { subcategory: ["motorcycles"] } },
      { key: "batteryType", label: "Battery type", type: "select", options: ["Fixed", "Swappable"], showIf: { subcategory: ["motorcycles"], field: "fuel", equals: "Electric" } },
      { key: "transmission", label: "Transmission", type: "select", options: ["Manual", "Automatic"], required: true, showIf: { subcategory: MOTOR_VEHICLES } },
      { key: "drive", label: "Drive type", type: "select", options: ["2WD", "4WD", "AWD"], showIf: { subcategory: MOTOR_VEHICLES } },
      { key: "engineCc", label: "Engine size (cc)", type: "number", showIf: { subcategory: [...MOTOR_VEHICLES, "motorcycles"] } },
      { key: "steering", label: "Steering", type: "select", options: ["Left", "Right"], showIf: { subcategory: MOTOR_VEHICLES } },
      { key: "seatingCapacity", label: "Seating capacity", type: "number", showIf: { subcategory: MOTOR_VEHICLES } },
      { key: "bodyType", label: "Body type", type: "select", options: ["Sedan", "SUV", "Hatchback", "Coupe", "Bus", "Van", "Pickup", "Truck"], showIf: { subcategory: MOTOR_VEHICLES } },
      // Legal & safety
      { key: "registrationStatus", label: "Registration status", type: "select", options: ["Registered", "Unregistered"] },
      { key: "importStatus", label: "Import status", type: "select", options: ["Local", "Imported"] },
      { key: "countryOfOrigin", label: "Country of origin", type: "text", showIf: { field: "importStatus", equals: "Imported" } },
      { key: "insuranceExpiry", label: "Insurance expiry date", type: "date", anyDate: true },
      { key: "inspectionExpiry", label: "Technical control / inspection expiry date", type: "date", anyDate: true },
      // Location & availability
      { key: "viewingLandmark", label: "Pickup / viewing location landmark", type: "text" },
      { key: "availability", label: "Availability", type: "select", options: ["Immediate", "1 Week", "2 Weeks", "On Order"] },
      // Pricing: the other deal type, when the vehicle is offered both ways
      { key: "rentMonthlyAlso", label: "Rental price per month (RWF, optional — if also for rent)", type: "number", showIf: { transactionType: "sale" } },
      { key: "salePriceAlso", label: "Sale price (RWF, optional — if also for sale)", type: "number", showIf: { transactionType: "rent" } },
      { key: "negotiable", label: "Negotiable", type: "yesno" },
    ],
    descriptionMaxWords: 500,
    price: { sale: "Listing sale price (Rwf)", rent: "Listing rental price per month (Rwf)" },
    quantity: { label: "Quantity / units available", hint: "More than one unit is always Model B." },
    media: { maxImages: 10, imagesRequired: true, documentsLabel: "Inspection report / service history (optional)", maxDocuments: 5 },
    contact: [
      "ownerName", "ownerPhone", "ownerEmail", "whatsapp", "ownerPhone2", "companyName", "tin",
      "keysManagerName", "keysManagerPhone", "driverName", "driverPhone",
      "thirdPartyName", "thirdPartyPhone", "thirdPartyEmail",
      "yardAddress", "mapsLink",
    ],
    contactLabels: { companyName: "Company name (if dealer)", tin: "TIN (if company)" },
    fees: {
      rent: [
        { upTo: 1, monthly: 50_000, label: "1 listing" },
        { upTo: 5, monthly: 100_000, label: "2–5 listings" },
        { upTo: 50, monthly: 500_000, label: "6–50 listings" },
      ],
      sale: [
        { upTo: 1, monthly: 100_000, label: "Single listing" },
        { upTo: 5, monthly: 250_000, label: "2–5 listings" },
        { upTo: 50, monthly: 1_000_000, label: "6–50 listings" },
      ],
    },
    commission: { sale: 0.02 },
    declaration: { fee: "my vehicle does not get a client", audience: "its clients", change: "price" },
  },
  // Retired by the 2026-12 pricing: resellers list under Vehicles & Motors,
  // where several units are always Model B. Kept so old listings still label.
  "vehicle-resellers": {
    name: "Vehicle Resellers",
    formTitle: "Vehicle Reseller Listing",
    retired: true,
    models: ["B"],
    transactionTypes: ["sale"],
    subcategories: [{ slug: "dealership", name: "Dealership Stock" }],
    fields: [{ key: "brand", label: "Makes / brands in stock", type: "text" }],
    price: { sale: "Starting price (Rwf)" },
    quantity: { label: "Vehicles covered" },
    media: { maxImages: 10, imagesRequired: true, documentsLabel: "Attachment (optional)", maxDocuments: 5 },
    contact: [...BASE_CONTACT, ...ADDRESS_FIELDS],
    fees: { sale: [{ upTo: 50, monthly: 100_000, label: "Per listing" }] },
    commission: {},
    declaration: { fee: "my vehicles do not get a client", audience: "its clients", change: "price" },
  },
};

// Display order on the category picker.
export const FORM_ORDER = [
  "real-estate",
  "home-office-furniture",
  "home-appliances",
  "electronics",
  "fashion-beauty",
  "business-industry",
  "jobs",
  "services",
  "made-in-rwanda",
  "others",
  "vehicles",
];

const FALLBACK_FORM = {
  name: "Listing",
  formTitle: "Listing Form",
  models: ["B"],
  transactionTypes: ["sale"],
  subcategories: [],
  fields: [],
  price: { sale: "Price (Rwf)", rent: "Rent per month (Rwf)" },
  quantity: { label: "Listings covered" },
  media: { maxImages: 10, imagesRequired: true, documentsLabel: "Attachment (optional)", maxDocuments: 5 },
  contact: [...BASE_CONTACT, ...ADDRESS_FIELDS],
  fees: {},
  commission: {},
  declaration: { fee: "my listing does not get a client", audience: "its clients", change: "price" },
};

export function getListingForm(slug) {
  return LISTING_FORMS[slug] || FALLBACK_FORM;
}

/** True when a field should be shown (and therefore checked) for these values. */
export function fieldVisible(field, { attributes = {}, transactionType, subcategorySlug } = {}) {
  const cond = field.showIf;
  if (!cond) return true;
  if (cond.transactionType && cond.transactionType !== transactionType) return false;
  if (cond.subcategory && !cond.subcategory.includes(subcategorySlug)) return false;
  if (cond.field && attributes[cond.field] !== cond.equals) return false;
  return true;
}

/**
 * The fields buyers can filter by on the browse page ("Categories &
 * filters"): every choice-type field of the category's form that applies to
 * the chosen deal type and subcategory. One entry per key.
 */
export function browseFilterFields(slug, { transactionType, subcategorySlug } = {}) {
  const seen = new Set();
  return getListingForm(slug).fields.filter((f) => {
    if (!["select", "yesno", "chips"].includes(f.type) || seen.has(f.key)) return false;
    const cond = f.showIf || {};
    if (cond.field) return false; // follow-up fields such as "Brand (other)"
    if (cond.transactionType && transactionType && cond.transactionType !== transactionType) return false;
    if (cond.subcategory && !(subcategorySlug && cond.subcategory.includes(subcategorySlug))) return false;
    seen.add(f.key);
    return true;
  });
}

/** Subcategories offered for a transaction type (real estate splits rent and sale). */
export function subcategoryAllowed(sub, transactionType) {
  return !sub?.transactionTypes?.length || sub.transactionTypes.includes(transactionType);
}

export function contactLabel(form, key) {
  return form.contactLabels?.[key] || CONTACT_FIELD_LABELS[key] || key;
}

/** Description word limit for a category (forms say 600, vehicles 500). */
export function descriptionMaxFor(slug) {
  return getListingForm(slug).descriptionMaxWords || DESCRIPTION_MAX_WORDS;
}

export function wordCount(text) {
  return String(text || "").trim().split(/\s+/).filter(Boolean).length;
}

// ---------------------------------------------------------------- posting fee

/** The fee tiers a listing of this category and transaction type can use. */
export function feeTiersFor(slug, transactionType = "sale") {
  const fees = getListingForm(slug).fees || {};
  return fees[transactionType] || fees.sale || [];
}

/** Largest number of units/listings one posting fee covers. */
export function maxUnitsFor(slug, transactionType = "sale") {
  const tiers = feeTiersFor(slug, transactionType);
  return tiers.length ? Math.max(...tiers.map((t) => t.upTo)) : 1;
}

/**
 * Which tier applies. Most forms price by how many units/listings the fee
 * covers; "Others" lets the owner pick the item's class instead.
 *
 * @returns {{ index, upTo, monthly, label }|null} null when no tier fits.
 */
export function pickFeeTier(slug, { transactionType = "sale", quantity = 1, tierIndex } = {}) {
  const tiers = feeTiersFor(slug, transactionType);
  if (!tiers.length) return null;
  if (getListingForm(slug).feeTierMode === "choice") {
    const i = Number.isInteger(tierIndex) && tiers[tierIndex] ? tierIndex : 0;
    return { index: i, ...tiers[i] };
  }
  const i = tiers.findIndex((t) => quantity <= t.upTo);
  return i === -1 ? null : { index: i, ...tiers[i] };
}

// ---------------------------------------------------------------- commission

/** Model A commission on a sale (fraction), or null when Model A is not offered. */
export function saleCommissionFor(slug) {
  return getListingForm(slug).commission?.sale ?? null;
}

/**
 * Commission owed on a concluded Model A deal, before VAT is split out
 * (amounts are VAT-inclusive, as in the forms).
 *
 * @param {object} args
 *   - slug, transactionType
 *   - finalAmount: sale price, or the monthly rent for a rental
 *   - commissionPlan: "one_time" | "ongoing" (rentals)
 *   - contractMonths: rental contract length
 *   - fallbackPercent: the category's stored rate, for categories with no form
 * @returns {{ base: number, percent: number, total: number, basis: string }}
 */
export function dealCommission({ slug, transactionType, finalAmount, commissionPlan, contractMonths, fallbackPercent = 0 }) {
  const amount = Math.max(0, Math.round(Number(finalAmount) || 0));
  if (transactionType === "rent" && getListingForm(slug).commission?.rentPlans) {
    if (commissionPlan === "ongoing") {
      const p = RENT_COMMISSION_PLANS.ongoing.monthlyPercent;
      return { base: amount, percent: p, total: Math.round(amount * p), basis: "8% of the monthly rent (first month)" };
    }
    const plan = RENT_COMMISSION_PLANS.one_time;
    const months = Math.max(1, Math.round(Number(contractMonths) || 12));
    if (months <= plan.shortTermMaxMonths) {
      const base = amount * months;
      return { base, percent: plan.shortTermPercent, total: Math.round(base * plan.shortTermPercent), basis: `10% of the total rent (${months} month contract)` };
    }
    return { base: amount, percent: plan.longTermPercentOfOneMonth, total: Math.round(amount * plan.longTermPercentOfOneMonth), basis: "50% of one month's rent" };
  }
  const percent = saleCommissionFor(slug) ?? fallbackPercent;
  return { base: amount, percent, total: Math.round(amount * percent), basis: `${Math.round(percent * 1000) / 10}% of the final price` };
}

// ---------------------------------------------------------------- agreement

export const AGREEMENT_VERSION = "2026-12-forms";

/**
 * The declarations a Model A or Model B owner ticks before paying or
 * submitting, worded per category exactly as the forms word them.
 */
export function agreementTermsFor(slug, model) {
  const d = getListingForm(slug).declaration || FALLBACK_FORM.declaration;
  if (model === "A") {
    return [
      "All information provided is true, complete, and accurate.",
      "GetOwnerInfo has full rights to market this listing digitally and offline across all channels.",
      "This agreement is legally binding under the laws of the Government of Rwanda.",
      `GetOwnerInfo can share the information in the section "Info after token payment" with ${d.audience}.`,
      `Any ${d.change} change must be updated immediately on the platform.`,
      "All negotiations and agreements are conducted directly between the Owner and the Client.",
      "The Owner must report any closed deal and pay the marketing fee within 24 hours of the deal closing.",
      "I acknowledge that GetOwnerInfo is owned by E_MALL Ltd, and that its trademark is legally registered and owned by E_MALL Ltd.",
      "The Owner must report all closed deals via the GetOwnerInfo reporting form.",
      "During and after exclusivity, GetOwnerInfo is entitled to the full marketing fee, regardless of client origin, if awareness, introduction, or negotiations started during the exclusivity period.",
      "The marketing fee remains payable after exclusivity expires if the client was introduced through GetOwnerInfo.",
      "If I change my mind, alter the sale or rent plan, or remove the listing before the exclusivity period expires, half of the normal marketing fee based on the listing price is payable.",
      "Penalty: the normal marketing fee plus 50% of it is payable if reporting a deal is delayed by up to 5 days.",
      "Severe penalty: three times the normal marketing fee is payable if the Owner hides, falsifies, or fails to report a deal beyond 5 days.",
      "Any legal charges incurred by GetOwnerInfo shall be borne by the Owner if found guilty.",
      "Any dispute must first be settled amicably; if unresolved, it shall be referred to the courts of Rwanda in accordance with Rwandan law.",
      "Marketing Fee payments must be made only to E_MALL Ltd through the GetOwnerInfo system.",
      "GetOwnerInfo is not responsible for contract enforcement or disputes between Owners and Clients.",
    ];
  }
  return [
    `The listing fee paid is non-refundable if ${d.fee}.`,
    "All information provided is true, complete, and accurate.",
    "GetOwnerInfo has full rights to market this listing digitally and offline across all channels (online, offline, partners, etc.).",
    `GetOwnerInfo can share the information in the section "Info after token payment" with ${d.audience}.`,
    `Any ${d.change} change must be updated or communicated immediately on the platform.`,
    "I accept the GetOwnerInfo Terms & Regulations.",
    "I accept the GetOwnerInfo Privacy Policy.",
    "Any legal charges incurred by GetOwnerInfo during amicable settlement or court proceedings shall be borne by the owner if found guilty.",
    "Any dispute must first be settled amicably; if unresolved, it shall be referred to the courts of Rwanda, in accordance with Rwandan law.",
    "I acknowledge that GetOwnerInfo is owned by E_MALL Ltd, and that its trademark is legally registered and owned by E_MALL Ltd.",
    "All information provided in this form constitutes a legally binding agreement under the laws of the Government of Rwanda.",
  ];
}

// ---------------------------------------------------------------- price in words

const ONES = ["", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen"];
const TENS = ["", "", "twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety"];

function underThousand(n) {
  const parts = [];
  if (n >= 100) {
    parts.push(`${ONES[Math.floor(n / 100)]} hundred`);
    n %= 100;
  }
  if (n >= 20) {
    parts.push(n % 10 ? `${TENS[Math.floor(n / 10)]}-${ONES[n % 10]}` : TENS[Math.floor(n / 10)]);
  } else if (n > 0) {
    parts.push(ONES[n]);
  }
  return parts.join(" ");
}

/** "1,250,000" -> "One million two hundred fifty thousand Rwandan francs". */
export function priceInWords(value) {
  let n = Math.floor(Number(value));
  if (!Number.isFinite(n) || n <= 0) return "";
  if (n >= 1e15) return "";
  const scales = [
    [1e12, "trillion"],
    [1e9, "billion"],
    [1e6, "million"],
    [1e3, "thousand"],
  ];
  const parts = [];
  for (const [size, name] of scales) {
    if (n >= size) {
      parts.push(`${underThousand(Math.floor(n / size))} ${name}`);
      n %= size;
    }
  }
  if (n > 0) parts.push(underThousand(n));
  const words = parts.join(" ");
  return `${words.charAt(0).toUpperCase()}${words.slice(1)} Rwandan francs`;
}
