#!/usr/bin/env node
// Set the Supabase Auth Site URL and redirect allow list to the live site.
// Needs SUPABASE_ACCESS_TOKEN and SUPABASE_PROJECT_ID.
const TOKEN = (process.env.SUPABASE_ACCESS_TOKEN || "").trim();
const REF = (process.env.SUPABASE_PROJECT_ID || "").trim();
if (!TOKEN || !REF) {
  console.error("Missing SUPABASE_ACCESS_TOKEN or SUPABASE_PROJECT_ID.");
  process.exit(1);
}

const SITE_URL = "https://allbrandsworkshopuk.elegant-drip.workers.dev/";
const EXTRA_URLS = [
  "https://allbrandsworkshopuk.elegant-drip.workers.dev/**",
  "http://localhost:3000/**",
];

const headers = { Authorization: `Bearer ${TOKEN}`, "Content-Type": "application/json" };
const base = `https://api.supabase.com/v1/projects/${REF}/config/auth`;

const currentRes = await fetch(base, { headers });
const current = currentRes.ok ? await currentRes.json() : {};
if (!currentRes.ok) console.log(`Could not read current auth config (HTTP ${currentRes.status}); using defaults.`);
const existing = String(current.uri_allow_list || current.URI_ALLOW_LIST || "")
  .split(",")
  .map(s => s.trim())
  .filter(Boolean);
const allowList = [...new Set([...existing, ...EXTRA_URLS])].join(",");

const patchRes = await fetch(base, {
  method: "PATCH",
  headers,
  body: JSON.stringify({ site_url: SITE_URL, uri_allow_list: allowList }),
});
if (!patchRes.ok) {
  const text = await patchRes.text().catch(() => "");
  console.error(`Auth config update failed: HTTP ${patchRes.status} ${text.slice(0, 400)}`);
  process.exit(1);
}

const checkRes = await fetch(base, { headers });
const check = checkRes.ok ? await checkRes.json() : {};
console.log("site_url:", check.site_url || SITE_URL);
console.log("uri_allow_list:", check.uri_allow_list || check.URI_ALLOW_LIST || allowList);
console.log("custom_smtp:", check.smtp_host ? "yes" : "no");
console.log("email_confirmations:", check.mailer_autoconfirm ? "off" : "on");
console.log("email_rate_limit:", check.rate_limit_email_sent || "default");
if ((check.site_url || "") !== SITE_URL) {
  console.error("site_url did not update as expected.");
  process.exit(1);
}
