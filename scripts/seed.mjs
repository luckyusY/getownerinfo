// Seed the database with catalog, platform settings, and an initial admin.
// Run with:  npm run seed   (loads .env.local via --env-file)
// Idempotent: safe to run repeatedly (upserts by slug/key/email).

import mongoose from "mongoose";
import bcrypt from "bcryptjs";
import { DEFAULT_SETTINGS } from "../src/data/catalog.js";
import { syncCatalog } from "../src/lib/catalogSync.js";

const uri = process.env.MONGODB_URI;
if (!uri) {
  console.error("MONGODB_URI is not set. Run via `npm run seed`.");
  process.exit(1);
}

const ADMIN_EMAIL = process.env.SEED_ADMIN_EMAIL || "admin@getownerinfo.local";
const ADMIN_PASSWORD = process.env.SEED_ADMIN_PASSWORD || "ChangeMe123!";

async function main() {
  await mongoose.connect(uri);
  const db = mongoose.connection;
  const now = new Date();

  const settings = db.collection("platformsettings");
  const users = db.collection("users");

  // Same sync the app runs on its own when CATALOG_VERSION changes.
  const synced = await syncCatalog(db.db);

  // Platform settings singleton
  await settings.updateOne(
    { key: "global" },
    { $set: { ...DEFAULT_SETTINGS, updatedAt: now }, $setOnInsert: { createdAt: now } },
    { upsert: true }
  );

  // Initial admin
  const existingAdmin = await users.findOne({ email: ADMIN_EMAIL });
  if (!existingAdmin) {
    await users.insertOne({
      name: "Platform Admin",
      email: ADMIN_EMAIL,
      role: "admin",
      passwordHash: await bcrypt.hash(ADMIN_PASSWORD, 10),
      isVerified: true,
      penaltyBalance: 0,
      isActive: true,
      isBlacklisted: false,
      createdAt: now,
      updatedAt: now,
    });
    console.log(`\n  Admin created: ${ADMIN_EMAIL} / ${ADMIN_PASSWORD}`);
    console.log("  ^ change this password after first login.\n");
  } else {
    console.log(`\n  Admin already exists: ${ADMIN_EMAIL}\n`);
  }

  console.log(`Seeded ${synced.categories} categories, ${synced.subcategories} subcategories (${synced.retired} retired), settings singleton.`);
  await mongoose.disconnect();
}

main().catch((err) => {
  console.error("Seed failed:", err);
  process.exit(1);
});
