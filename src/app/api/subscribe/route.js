import { z } from "zod";
import { connectDB } from "@/lib/db";
import Subscriber from "@/models/Subscriber";
import { ok, fail } from "@/lib/api";
import { enforceRateLimit } from "@/lib/rateLimit";
import { notify } from "@/lib/notify";
import { env } from "@/lib/env";
import crypto from "node:crypto";

const schema = z.object({ email: z.string().trim().email("Enter a valid email address") });

// POST /api/subscribe — newsletter sign-up from the public footer.
export async function POST(req) {
  const limited = await enforceRateLimit(req, {
    name: "subscribe",
    limit: 5,
    windowMs: 60 * 60 * 1000,
  });
  if (limited) return limited;

  let body;
  try {
    body = await req.json();
  } catch {
    return fail("Invalid JSON body");
  }
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    return fail(parsed.error.flatten().fieldErrors.email?.[0] || "Enter a valid email address", 422);
  }

  await connectDB();
  // Upsert so re-subscribing clears a previous opt-out instead of failing on
  // the unique index.
  await Subscriber.updateOne(
    { email: parsed.data.email.toLowerCase() },
    { $set: { unsubscribedAt: null, source: "footer" }, $setOnInsert: { email: parsed.data.email.toLowerCase() } },
    { upsert: true }
  );

  // Confirm by email, with a one-click way out. The sign-up stands even if the
  // mail does not go: the address is saved either way, and the form says so.
  const email = parsed.data.email.toLowerCase();
  const unsubscribeUrl = `${env.appUrl.replace(/\/$/, "")}/api/subscribe?email=${encodeURIComponent(email)}&t=${unsubscribeToken(email)}`;
  const sent = await notify({
    to: email,
    channel: "email",
    subject: "You're subscribed to GetOwnerInfo updates",
    message: [
      "Thank you for subscribing to the GetOwnerInfo newsletter.",
      "",
      "You will receive new listings, tips and platform updates from GetOwnerInfo.",
      "",
      `If this was not you, or you want to stop, unsubscribe here: ${unsubscribeUrl}`,
    ].join("\n"),
  });

  return ok({ subscribed: true, emailed: Boolean(sent.delivered) }, 201);
}

function unsubscribeToken(email) {
  return crypto.createHmac("sha256", env.jwtSecret).update(`unsubscribe:${email}`).digest("hex").slice(0, 32);
}

// GET /api/subscribe?email=…&t=… — the unsubscribe link in every newsletter email.
export async function GET(req) {
  const { searchParams } = new URL(req.url);
  const email = (searchParams.get("email") || "").trim().toLowerCase();
  const token = searchParams.get("t") || "";
  const expected = email ? unsubscribeToken(email) : "";
  const valid =
    expected.length === token.length && token.length > 0 && crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(token));
  let message = "This unsubscribe link is not valid.";
  if (valid) {
    await connectDB();
    await Subscriber.updateOne({ email }, { $set: { unsubscribedAt: new Date() } });
    message = "You have been unsubscribed from GetOwnerInfo emails.";
  }
  return new Response(
    `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>GetOwnerInfo</title><body style="font-family:system-ui,sans-serif;max-width:32rem;margin:4rem auto;padding:0 1rem;color:#071C1F"><h1 style="font-size:1.25rem">${message}</h1><p><a href="/" style="color:#1187B0">Back to GetOwnerInfo</a></p></body>`,
    { status: valid ? 200 : 400, headers: { "Content-Type": "text/html; charset=utf-8" } }
  );
}
