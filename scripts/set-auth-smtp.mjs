#!/usr/bin/env node
// Set custom SMTP for Supabase Auth so reset emails reach any address.
// Needs SUPABASE_ACCESS_TOKEN and SUPABASE_PROJECT_ID.
// SMTP values come from env:
//   SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS,
//   SMTP_SENDER_EMAIL, SMTP_SENDER_NAME (optional), SMTP_ADMIN_EMAIL (optional)
// The password is never printed.
const TOKEN = (process.env.SUPABASE_ACCESS_TOKEN || "").trim();
const REF = (process.env.SUPABASE_PROJECT_ID || "").trim();
const HOST = (process.env.SMTP_HOST || "").trim();
const PORT = (process.env.SMTP_PORT || "").trim();
const USER = (process.env.SMTP_USER || "").trim();
const PASS = (process.env.SMTP_PASS || "").trim();
const SENDER_EMAIL = (process.env.SMTP_SENDER_EMAIL || process.env.SMTP_ADMIN_EMAIL || "").trim();
const SENDER_NAME = (process.env.SMTP_SENDER_NAME || "All Brands Workshop UK").trim();

const missing = [];
if (!TOKEN) missing.push("SUPABASE_ACCESS_TOKEN");
if (!REF) missing.push("SUPABASE_PROJECT_ID");
if (!HOST) missing.push("SMTP_HOST");
if (!PORT) missing.push("SMTP_PORT");
if (!USER) missing.push("SMTP_USER");
if (!PASS) missing.push("SMTP_PASS");
if (!SENDER_EMAIL) missing.push("SMTP_SENDER_EMAIL");
if (missing.length) {
  console.error("Missing: " + missing.join(", "));
  process.exit(1);
}
if (!/^\d+$/.test(PORT) || Number(PORT) < 1 || Number(PORT) > 65535) {
  console.error("SMTP_PORT must be a number from 1 to 65535.");
  process.exit(1);
}
if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(SENDER_EMAIL)) {
  console.error("SMTP_SENDER_EMAIL must be a valid email address.");
  process.exit(1);
}

const headers = { Authorization: `Bearer ${TOKEN}`, "Content-Type": "application/json" };
const base = `https://api.supabase.com/v1/projects/${REF}/config/auth`;

const patchRes = await fetch(base, {
  method: "PATCH",
  headers,
  body: JSON.stringify({
    external_email_enabled: true,
    mailer_autoconfirm: false,
    smtp_host: HOST,
    smtp_port: PORT,
    smtp_user: USER,
    smtp_pass: PASS,
    smtp_admin_email: SENDER_EMAIL,
    smtp_sender_name: SENDER_NAME,
  }),
});
if (!patchRes.ok) {
  const text = await patchRes.text().catch(() => "");
  console.error(`SMTP config update failed: HTTP ${patchRes.status} ${text.slice(0, 400)}`);
  process.exit(1);
}

const checkRes = await fetch(base, { headers });
const check = checkRes.ok ? await checkRes.json() : {};
console.log("smtp_host:", check.smtp_host || "(not returned)");
console.log("smtp_port:", check.smtp_port || "(not returned)");
console.log("smtp_user:", check.smtp_user ? "set" : "(not returned)");
console.log("smtp_admin_email:", check.smtp_admin_email || SENDER_EMAIL);
console.log("smtp_sender_name:", check.smtp_sender_name || SENDER_NAME);
console.log("custom_smtp:", check.smtp_host ? "yes" : "no");
console.log("email_confirmations:", check.mailer_autoconfirm ? "off" : "on");
console.log("email_rate_limit:", check.rate_limit_email_sent || "default");
if ((check.smtp_host || "") !== HOST) {
  console.error("smtp_host did not update as expected.");
  process.exit(1);
}
