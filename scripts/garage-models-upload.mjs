#!/usr/bin/env node
// Upload the Garage 3D models (github.com/iprotsiuk/garage, CC BY-SA 4.0) to the
// public Supabase Storage bucket "vehicle-models" as real .glb files.
// Needs SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY.
// Usage: node scripts/garage-models-upload.mjs [/tmp/garage]
import fs from "fs";
import path from "path";

const SRC = process.argv[2] || "/tmp/garage";
const U = (process.env.SUPABASE_URL || "").replace(/\s+/g, "").replace(/\/+$/, "") || "https://mgluitlhxwygauyseqeb.supabase.co";
const K = (process.env.SUPABASE_SERVICE_ROLE_KEY || "").replace(/\s+/g, "");
if (!K) { console.error("SUPABASE_SERVICE_ROLE_KEY is required."); process.exit(1); }
const BUCKET = "vehicle-models";
const H = { apikey: K, Authorization: "Bearer " + K };
const carsDir = path.join(SRC, "cars");
let uploaded = 0, skipped = 0, bytes = 0;

async function ensureBucket() {
  const r = await fetch(`${U}/storage/v1/bucket/${BUCKET}`, { headers: H });
  if (r.ok) return;
  const c = await fetch(`${U}/storage/v1/bucket`, {
    method: "POST",
    headers: { ...H, "Content-Type": "application/json" },
    body: JSON.stringify({ id: BUCKET, name: BUCKET, public: true }),
  });
  if (!c.ok) console.error("bucket create", c.status, (await c.text()).slice(0, 200));
}

await ensureBucket();
for (const entry of fs.readdirSync(carsDir, { withFileTypes: true })) {
  if (!entry.isDirectory()) continue;
  const mdir = path.join(carsDir, entry.name, "model");
  if (!fs.existsSync(mdir)) continue;
  for (const f of fs.readdirSync(mdir)) {
    if (!f.endsWith(".glb.txt")) continue;
    const raw = fs.readFileSync(path.join(mdir, f), "utf8").trim();
    if (!raw || raw.startsWith("version https://git-lfs") || raw.length < 200) { skipped++; continue; }
    const buf = Buffer.from(raw, "base64");
    if (buf.length < 100 || buf.toString("utf8", 0, 4) !== "glTF") { skipped++; continue; }
    const name = f.replace(/\.glb\.txt$/, ".glb");
    const objPath = `garage/${entry.name}/${name}`;
    const res = await fetch(`${U}/storage/v1/object/${BUCKET}/${objPath.split("/").map(encodeURIComponent).join("/")}`, {
      method: "POST",
      headers: { ...H, "Content-Type": "model/gltf-binary", "x-upsert": "true", "Cache-Control": "public, max-age=86400" },
      body: buf,
    });
    if (!res.ok) { console.error("upload fail", objPath, res.status, (await res.text()).slice(0, 120)); continue; }
    uploaded++; bytes += buf.length;
    if (uploaded % 5 === 0) console.log("uploaded", uploaded, objPath);
  }
}
console.log(JSON.stringify({ uploaded, skipped, bytes }));
