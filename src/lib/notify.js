// Notification dispatch. Sends real email via Resend when RESEND_API_KEY is set,
// and real SMS through Pindo or Africa's Talking when SMS_PROVIDER is set;
// otherwise logs server-side so dev flows still work.
//
// Callers must check the returned `delivered` flag. An OTP that was never
// delivered is not a gate — it locks the user out of a flow they paid for.

import crypto from "crypto";
import { env } from "./env.js";

const RESEND_API_KEY = process.env.RESEND_API_KEY || "";
const EMAIL_FROM = process.env.EMAIL_FROM || "getownerinfo <onboarding@resend.dev>";

export const emailConfigured = () => Boolean(RESEND_API_KEY);

// SMS: Pindo (pindo.io, Rwanda) or Africa's Talking, chosen by SMS_PROVIDER.
//   SMS_PROVIDER=pindo           PINDO_API_TOKEN, SMS_SENDER_ID (optional)
//   SMS_PROVIDER=africastalking  AT_USERNAME, AT_API_KEY, SMS_SENDER_ID (optional)
// Callers use smsConfigured() to decide whether a phone OTP can actually
// reach the user, rather than gating a flow they cannot pass.
const SMS_PROVIDER = (process.env.SMS_PROVIDER || "").toLowerCase();
const SMS_SENDER_ID = process.env.SMS_SENDER_ID || "";
export const smsConfigured = () =>
  (SMS_PROVIDER === "pindo" && Boolean(process.env.PINDO_API_TOKEN)) ||
  (SMS_PROVIDER === "africastalking" && Boolean(process.env.AT_USERNAME && process.env.AT_API_KEY));

/** "+250 788 123 456" / "0788123456" -> "+250788123456" (Rwanda is assumed for local numbers). */
export function toE164(phone) {
  const digits = String(phone || "").replace(/[^\d+]/g, "");
  if (digits.startsWith("+")) return digits;
  if (digits.startsWith("250")) return `+${digits}`;
  if (digits.startsWith("07")) return `+250${digits.slice(1)}`;
  return digits ? `+${digits}` : "";
}

async function sendSms({ to, message }) {
  const number = toE164(to);
  if (!/^\+\d{8,15}$/.test(number)) throw new Error("Invalid phone number for SMS");
  if (SMS_PROVIDER === "pindo") {
    const res = await fetch("https://api.pindo.io/v1/sms/", {
      method: "POST",
      headers: { Authorization: `Bearer ${process.env.PINDO_API_TOKEN}`, "Content-Type": "application/json" },
      body: JSON.stringify({ to: number, text: message, sender: SMS_SENDER_ID || "PindoTest" }),
    });
    if (!res.ok) throw new Error(`Pindo ${res.status}: ${await res.text().catch(() => "")}`);
    return res.json().catch(() => ({}));
  }
  if (SMS_PROVIDER === "africastalking") {
    const form = new URLSearchParams({ username: process.env.AT_USERNAME, to: number, message });
    if (SMS_SENDER_ID) form.set("from", SMS_SENDER_ID);
    const host = process.env.AT_USERNAME === "sandbox" ? "api.sandbox.africastalking.com" : "api.africastalking.com";
    const res = await fetch(`https://${host}/version1/messaging`, {
      method: "POST",
      headers: { apiKey: process.env.AT_API_KEY, Accept: "application/json", "Content-Type": "application/x-www-form-urlencoded" },
      body: form.toString(),
    });
    if (!res.ok) throw new Error(`Africa's Talking ${res.status}: ${await res.text().catch(() => "")}`);
    const json = await res.json().catch(() => ({}));
    const status = json?.SMSMessageData?.Recipients?.[0]?.status;
    if (status && status !== "Success") throw new Error(`Africa's Talking: ${status}`);
    return json;
  }
  throw new Error("No SMS provider configured");
}

async function sendEmail({ to, subject, message }) {
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${RESEND_API_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from: EMAIL_FROM,
      to: [to],
      subject: subject || "getownerinfo",
      text: message,
    }),
  });
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(`Resend ${res.status}: ${body}`);
  }
  return res.json();
}

/**
 * Dispatch a notification. Never throws.
 * @returns {{ ok: boolean, delivered: boolean, channel: string, error?: string }}
 */
export async function notify({ to, channel = "in_app", subject, message, meta }) {
  if (channel === "email" && emailConfigured() && to) {
    try {
      await sendEmail({ to, subject, message });
      return { ok: true, delivered: true, channel };
    } catch (err) {
      console.error("notify.email failed:", err?.message || err);
      return { ok: false, delivered: false, channel, error: err?.message || "Email send failed" };
    }
  }

  if (channel === "sms" && smsConfigured() && to) {
    try {
      // Plain, short text: an SMS has no subject line.
      await sendSms({ to, message: subject && !String(message || "").includes(subject) ? `${subject}: ${message}` : message });
      return { ok: true, delivered: true, channel };
    } catch (err) {
      console.error("notify.sms failed:", err?.message || err);
      return { ok: false, delivered: false, channel, error: err?.message || "SMS send failed" };
    }
  }

  // No provider configured (or in-app channel): log only.
  console.log(`[notify:${channel}] -> ${to}: ${subject || message}`, meta || "");
  return { ok: true, delivered: false, channel };
}

/** Cryptographically secure 6-digit OTP. */
export function generateOtp() {
  return String(crypto.randomInt(100000, 1000000));
}

/**
 * HMAC an OTP with the server secret before storing it, so a database-only
 * compromise does not reveal live codes.
 */
export function hashOtp(otp) {
  return crypto.createHmac("sha256", env.jwtSecret).update(String(otp)).digest("hex");
}

/** Constant-time comparison of a submitted OTP against a stored hash. */
export function verifyOtp(submitted, storedHash) {
  if (!submitted || !storedHash) return false;
  const a = Buffer.from(hashOtp(submitted), "hex");
  const b = Buffer.from(String(storedHash), "hex");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}
