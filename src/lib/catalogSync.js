// Keep the database's category tree in step with the listing forms.
//
// Listings reference categories and subcategories by id, so the forms cannot
// live in code alone. Rather than depend on someone re-running the seed against
// production (whose database refuses connections from outside), the app syncs
// its own catalog the first time a request sees a new CATALOG_VERSION.
//
// Uses only relative imports and the native driver, so scripts/seed.mjs runs
// the very same sync.

import { CATEGORIES, CATALOG_VERSION } from "../data/catalog.js";

const META_ID = "catalog";

/**
 * Upsert every category and subcategory, and retire subcategories the forms
 * no longer offer. Values an admin may have tuned (Model A thresholds, token
 * fees) are only written when a category is first created.
 *
 * @param {import("mongodb").Db} db - native driver database handle
 * @returns {Promise<{ categories: number, subcategories: number, retired: number }>}
 */
export async function syncCatalog(db) {
  const now = new Date();
  const categories = db.collection("categories");
  const subcategories = db.collection("subcategories");
  let subCount = 0;
  let retired = 0;

  for (const [i, cat] of CATEGORIES.entries()) {
    const { subcategories: subs, modelRule, tokenFee, ...rest } = cat;
    await categories.updateOne(
      { slug: cat.slug },
      {
        $set: {
          ...rest,
          "modelRule.allowsModelA": modelRule.allowsModelA,
          "modelRule.forcedModel": modelRule.forcedModel,
          "modelRule.maxUnitsForModelA": modelRule.maxUnitsForModelA,
          isActive: true,
          sortOrder: i,
          updatedAt: now,
        },
        $setOnInsert: {
          "modelRule.thresholds": modelRule.thresholds,
          tokenFee,
          createdAt: now,
        },
      },
      { upsert: true }
    );
    const row = await categories.findOne({ slug: cat.slug }, { projection: { _id: 1 } });

    for (const [j, sub] of subs.entries()) {
      await subcategories.updateOne(
        { category: row._id, slug: sub.slug },
        {
          $set: {
            category: row._id,
            slug: sub.slug,
            name: sub.name,
            itemTypes: sub.itemTypes,
            custom: sub.custom,
            transactionTypes: sub.transactionTypes,
            isActive: true,
            sortOrder: j,
            updatedAt: now,
          },
          $setOnInsert: { createdAt: now },
        },
        { upsert: true }
      );
      subCount++;
    }

    // Older subcategories stay on the listings that use them, but are no longer
    // offered to new listings.
    const res = await subcategories.updateMany(
      { category: row._id, slug: { $nin: subs.map((s) => s.slug) }, isActive: true },
      { $set: { isActive: false, updatedAt: now } }
    );
    retired += res.modifiedCount;
  }

  // Categories the pricing no longer has (Vehicle Resellers, merged into
  // Vehicles & Motors) stop being offered; their listings keep working.
  const retiredCategories = await categories.updateMany(
    { slug: { $nin: CATEGORIES.map((c) => c.slug) }, isActive: true },
    { $set: { isActive: false, updatedAt: now } }
  );
  retired += retiredCategories.modifiedCount;

  await db
    .collection("catalogmeta")
    .updateOne({ _id: META_ID }, { $set: { version: CATALOG_VERSION, syncedAt: now } }, { upsert: true });

  return { categories: CATEGORIES.length, subcategories: subCount, retired };
}

let synced = null;

/**
 * Sync once per server instance, and only when the stored version is stale.
 * Callers must have connected to the database already.
 */
export async function ensureCatalog(mongoose) {
  if (synced === CATALOG_VERSION) return;
  const db = mongoose.connection.db;
  const meta = await db.collection("catalogmeta").findOne({ _id: META_ID });
  if (meta?.version !== CATALOG_VERSION) await syncCatalog(db);
  synced = CATALOG_VERSION;
}
