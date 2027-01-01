#!/usr/bin/env node
// Split data/oem-diagrams.json into two shards below the Cloudflare Workers 25 MiB asset limit.
import fs from "fs";
const rows = JSON.parse(fs.readFileSync("data/oem-diagrams.json", "utf8"));
// Split near half of the JSON bytes, so each shard stays below the Cloudflare 25 MiB asset limit.
const sizes = rows.map(r => JSON.stringify(r).length + 1);
const total = sizes.reduce((a, b) => a + b, 0);
let acc = 0, mid = rows.length;
for (let i = 0; i < rows.length; i++) {
  if (acc + sizes[i] > total / 2) { mid = i; break; }
  acc += sizes[i];
}
if (mid < 1) mid = 1;
if (mid > rows.length - 1) mid = rows.length - 1;
fs.writeFileSync("data/oem-diagrams-1.json", JSON.stringify(rows.slice(0, mid)));
fs.writeFileSync("data/oem-diagrams-2.json", JSON.stringify(rows.slice(mid)));
console.log(JSON.stringify({total: rows.length, shard1: rows.slice(0, mid).length, shard2: rows.slice(mid).length, bytes1: fs.statSync("data/oem-diagrams-1.json").size, bytes2: fs.statSync("data/oem-diagrams-2.json").size}));
