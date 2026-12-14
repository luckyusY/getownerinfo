import { z } from "zod";
import { connectDB } from "@/lib/db";
import Category from "@/models/Category";
import { ok, fail } from "@/lib/api";
import {
  DURATION_DISCOUNTS,
  DURATIONS,
  PRICING_VERSION,
  STRUCTURES,
  priceListing,
} from "@/lib/pricingPolicy";

const schema = z.object({
  categorySlug: z.string(),
  transactionType: z.enum(["rent", "sale"]).default("sale"),
  quantity: z.number().int().positive().max(10_000).default(1),
  price: z.number().nonnegative().default(0),
  months: z.number().int().refine((n) => DURATIONS.includes(n), "Choose 1, 2, 3, 6 or 12 months").default(1),
  structure: z.enum(Object.keys(STRUCTURES)).default("single"),
  contractMonths: z.number().int().min(1).max(120).optional(),
  modelChoice: z.enum(["A", "B"]).optional(),
});

// POST /api/eligibility — the server's own estimate for a set of listing
// inputs, from the approved pricing policy: Model A eligibility and fee
// estimate, and the Model B advertising fee (or a custom-quote verdict).
// The wizard shows this; submission recomputes it again before charging.
export async function POST(req) {
  let body;
  try {
    body = await req.json();
  } catch {
    return fail("Invalid JSON body");
  }
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    return fail("Validation failed", 422, { issues: parsed.error.flatten().fieldErrors });
  }
  const { categorySlug, transactionType, quantity, price, months, structure, contractMonths, modelChoice } = parsed.data;

  await connectDB();
  const category = await Category.findOne({ slug: categorySlug }).select("slug name tokenFee").lean();
  if (!category) return fail("Unknown category", 404);

  const priced = priceListing({ categorySlug, transactionType, price, quantity, structure, months, contractMonths });
  const eligible = priced.eligibility.eligible;
  if (modelChoice === "A" && !eligible) {
    return fail(`This listing does not qualify for Model A. ${priced.eligibility.reason}`, 422);
  }
  const model = eligible ? modelChoice || "A" : "B";
  const forced = priced.schedule.a ? null : "B";

  return ok({
    pricingVersion: PRICING_VERSION,
    category: { slug: category.slug, name: category.name },
    schedule: { key: priced.scheduleKey, label: priced.schedule.label, priceName: priced.schedule.priceName, unit: priced.schedule.unit },
    decision: {
      model,
      eligibleForA: eligible,
      eligibilityReason: priced.eligibility.reason,
      reason: priced.eligibility.reason,
    },
    listingFee: model === "B" && priced.modelB.ok ? priced.modelB : null,
    comparison: {
      modelA: {
        available: eligible,
        unavailableReason: eligible ? null : priced.eligibility.reason,
        estimate: priced.modelA,
        anchors: priced.schedule.a,
      },
      modelB: {
        available: true,
        fee: priced.modelB,
        anchors: priced.schedule.b,
      },
      choiceRequired: eligible,
      forcedModel: forced,
    },
    durationDiscounts: DURATION_DISCOUNTS,
  });
}
