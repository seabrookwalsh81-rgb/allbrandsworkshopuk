#!/usr/bin/env node
// Split data/oem-diagrams.json into two shards below the Cloudflare Workers 25 MiB asset limit.
import fs from "fs";
const rows = JSON.parse(fs.readFileSync("data/oem-diagrams.json", "utf8"));
const mid = Math.ceil(rows.length / 2);
fs.writeFileSync("data/oem-diagrams-1.json", JSON.stringify(rows.slice(0, mid)));
fs.writeFileSync("data/oem-diagrams-2.json", JSON.stringify(rows.slice(mid)));
console.log(JSON.stringify({total: rows.length, shard1: rows.slice(0, mid).length, shard2: rows.slice(mid).length, bytes1: fs.statSync("data/oem-diagrams-1.json").size, bytes2: fs.statSync("data/oem-diagrams-2.json").size}));
