#!/usr/bin/env node
// Apply every SQL file in supabase/migrations (sorted by name) through the
// Supabase Management API. Needs SUPABASE_ACCESS_TOKEN and SUPABASE_PROJECT_ID.
// Every migration is written to be safe to run again.
import fs from "node:fs";
import path from "node:path";

const TOKEN = (process.env.SUPABASE_ACCESS_TOKEN || "").trim();
const REF = (process.env.SUPABASE_PROJECT_ID || "").trim();
if (!TOKEN || !REF) {
  console.error("Missing SUPABASE_ACCESS_TOKEN or SUPABASE_PROJECT_ID.");
  process.exit(1);
}

const dir = path.resolve("supabase/migrations");
const files = fs.readdirSync(dir).filter(f => f.endsWith(".sql")).sort();
console.log(`Applying ${files.length} migration file(s) to project ${REF}…`);

for (const file of files) {
  const sql = fs.readFileSync(path.join(dir, file), "utf8");
  const res = await fetch(`https://api.supabase.com/v1/projects/${REF}/database/query`, {
    method: "POST",
    headers: { Authorization: `Bearer ${TOKEN}`, "Content-Type": "application/json" },
    body: JSON.stringify({ query: sql }),
  });
  const text = await res.text().catch(() => "");
  if (!res.ok) {
    console.error(`${file}: HTTP ${res.status} ${text.slice(0, 600)}`);
    process.exit(1);
  }
  console.log(`${file}: ok (HTTP ${res.status})`);
}
console.log("All migrations applied.");
