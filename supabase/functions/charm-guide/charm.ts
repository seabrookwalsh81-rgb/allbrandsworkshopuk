// Pure parsing and matching helpers for charm.li (Operation CHARM).
// No Deno APIs here so the module can also be tested with Node.

export interface CharmLink { label: string; href: string; }
export interface YearModel { label: string; path: string; } // path is URL-encoded, e.g. "Ford/2010/Focus%20L4-2.0L"
export interface CharmSection { title: string; path: string; kind: "page" | "folder" | "diagram"; }
export interface ParsedPage { title: string; html: string; sections: CharmSection[]; images: string[]; }

export function normKey(value: unknown): string {
  return String(value ?? "")
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .toLowerCase().replace(/[^a-z0-9]+/g, "");
}

export function cleanSpaces(s: string): string {
  return String(s ?? "").replace(/\s+/g, " ").trim();
}

export function decodeEntities(s: string): string {
  return String(s ?? "")
    .replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/&#x27;/gi, "'")
    .replace(/&nbsp;/g, " ").replace(/&#(\d+);/g, (_, d) => String.fromCharCode(Number(d)));
}

export function stripTags(s: string): string {
  return String(s ?? "").replace(/<[^>]*>/g, " ");
}

export function safeDecode(s: string): string {
  try { return decodeURIComponent(s); } catch { return s; }
}

export function escapeAttr(s: string): string {
  return String(s ?? "").replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
}

// --- Make aliases (UK/common name -> charm.li directory name) ---------------
const MAKE_ALIASES: Record<string, string> = {
  vw: "volkswagen",
  volkswagen: "volkswagen",
  mercedesbenz: "mercedesbenz",
  merc: "mercedesbenz",
  chevy: "chevrolet",
  dodge: "dodgeandram",
  ram: "dodgeandram",
  nissan: "nissandatsun",
  datsun: "nissandatsun",
  mini: "mini",
  landrover: "landrover",
  alfaromeo: "alfaromeo",
};

export function matchCharmMake(make: string, makes: CharmLink[]): CharmLink | null {
  const raw = normKey(make);
  const mapped = MAKE_ALIASES[raw] || raw;
  if (!mapped) return null;
  const norm = (s: string) => normKey(decodeEntities(s));
  return (
    makes.find((m) => norm(m.label) === mapped) ||
    makes.find((m) => norm(safeDecode(m.href)) === mapped) ||
    makes.find((m) => {
      const k = norm(m.label);
      return k.length >= 3 && (k.startsWith(mapped) || mapped.startsWith(k));
    }) ||
    null
  );
}

// --- charm.li directory parsers ---------------------------------------------
export function parseCharmMakes(html: string): CharmLink[] {
  const out: CharmLink[] = [];
  const seen = new Set<string>();
  let main = html;
  const start = /<div\s+class=['"]main['"][^>]*>/i.exec(html);
  if (start) {
    main = html.slice(start.index + start[0].length);
    const footer = main.search(/<div\s+(?:class=["']theme-colors footer["']|class=['"]footer['"])/i);
    if (footer >= 0) main = main.slice(0, footer);
  }
  const re = /<a\s+href=['"]([^"'/]+\/)['"][^>]*>([^<]+)<\/a>/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(main)) !== null) {
    const href = m[1].trim();
    const label = cleanSpaces(decodeEntities(m[2]));
    if (!label || seen.has(href)) continue;
    seen.add(href);
    out.push({ label, href });
  }
  return out;
}

export function parseCharmYears(html: string): number[] {
  const out: number[] = [];
  const re = /<a\s+href=['"](\d{4})\/['"][^>]*>(\d{4})<\/a>/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html)) !== null) {
    const y = Number(m[1]);
    if (y >= 1900 && y <= 2100 && !out.includes(y)) out.push(y);
  }
  return out;
}

export function parseYearModels(html: string): YearModel[] {
  const out: YearModel[] = [];
  const seen = new Set<string>();
  const re = /<a\s+href=['"](\/[^"']+\/)['"][^>]*>([^<]*)<\/a>/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html)) !== null) {
    const href = m[1].trim();
    const parts = href.split("/").filter(Boolean);
    if (parts.length < 3) continue;
    if (!/^\d{4}$/.test(parts[1])) continue;
    const path = parts.join("/");
    if (seen.has(path)) continue;
    seen.add(path);
    const label = cleanSpaces(safeDecode(parts.slice(2).join("/")));
    out.push({ label, path });
  }
  return out;
}

// --- Model matching ---------------------------------------------------------
export function modelBaseTokens(label: string): string[] {
  const cleaned = cleanSpaces(label.replace(/\([^)]*\)/g, " "));
  const toks = cleaned.split(" ").filter(Boolean);
  const out: string[] = [];
  for (let i = 0; i < toks.length && out.length < 4; i++) {
    const t = toks[i];
    if (i > 0 && isEngineish(t)) break;
    out.push(t);
  }
  return out;
}

function isEngineish(tok: string): boolean {
  return (
    /^(?:l|v|h|i|w|r|flat)\s*\d/i.test(tok) ||
    /^\d+[.,]\d+\s*l?$/i.test(tok) ||
    /^(?:turbo|dsl|diesel|electric|hybrid|petrol|gas|nat|cng|lpg|flex|fuel|4wd|2wd|awd|fwd|rwd|4x4|sedan|coupe|wagon|convertible|hatchback|suv|van)$/i.test(tok)
  );
}

export function matchCharmModel(
  model: string,
  candidates: YearModel[],
): (YearModel & { score: number }) | null {
  const reqClean = cleanSpaces(
    String(model ?? "").replace(/\([^)]*\)/g, " ").replace(/\b(?:19|20)\d{2}\b/g, " "),
  );
  const reqNorm = normKey(reqClean);
  if (!reqNorm) return null;
  const reqTokens = reqClean.toLowerCase().split(/[^a-z0-9]+/).filter((t) => t.length >= 2);
  const seriesDigit = /^([1-7])(?:\s|$)/.exec(reqClean)?.[1] || "";
  const seriesLetter = /^([a-z])\s*-?\s*(?:class|klasse)\b/i.exec(reqClean)?.[1]?.toLowerCase() || "";

  let best: (YearModel & { score: number }) | null = null;
  for (const c of candidates) {
    const base = modelBaseTokens(c.label);
    const baseNorm = normKey(base.join(" "));
    const labelTokens = c.label.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
    let score = 0;
    if (baseNorm && baseNorm === reqNorm) score = 100;
    else if (baseNorm && (baseNorm.startsWith(reqNorm) || reqNorm.startsWith(baseNorm))) score = 85;
    else {
      let hits = 0;
      for (const t of reqTokens) if (labelTokens.includes(t)) hits++;
      if (hits > 0) score = 40 + hits * 15;
    }
    if (!score && seriesDigit) {
      const first = (base[0] || "").toLowerCase();
      if (new RegExp(`^${seriesDigit}\\d{2}`, "i").test(first) || first === `m${seriesDigit}` || first === seriesDigit) {
        score = 70;
      }
    }
    if (!score && seriesLetter) {
      const first = (base[0] || "").toLowerCase();
      if (/^[a-z]\d{2,3}/.test(first) && first.startsWith(seriesLetter)) score = 70;
    }
    if (score > 0) {
      // Prefer a plain base variant when several engines match: shorter base, shorter label.
      const plainness = Math.max(0, 8 - base.length) + Math.max(0, 10 - Math.floor(c.label.length / 8));
      const total = score + plainness;
      if (!best || total > best.score) best = { ...c, score: total };
    }
  }
  return best;
}

// --- Path helpers -----------------------------------------------------------
export function normalizeSubPath(input: string): string {
  const decoded = String(input ?? "")
    .split("/")
    .filter((seg) => seg.length > 0)
    .map((seg) => safeDecode(seg))
    .filter((seg) => seg !== "." && seg !== "..");
  return decoded.length ? decoded.join("/") + "/" : "";
}

export function encodeCharmPath(path: string): string {
  return String(path ?? "")
    .split("/")
    .filter((seg) => seg.length > 0)
    .map((seg) => encodeURIComponent(safeDecode(seg)))
    .join("/");
}

export function resolveRelativePath(currentPath: string, href: string): string {
  const base = normalizeSubPath(currentPath).split("/").filter(Boolean);
  const relSegs = String(href ?? "").split("/").filter((s) => s.length > 0);
  const out = [...base];
  for (const raw of relSegs) {
    const seg = safeDecode(raw);
    if (seg === "." || seg === "") continue;
    if (seg === "..") { out.pop(); continue; }
    out.push(seg);
  }
  return out.length ? out.join("/") + "/" : "";
}

// --- Page parser ------------------------------------------------------------
function readAttr(attrs: string, name: string): string | null {
  const re = new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, "i");
  const m = re.exec(attrs);
  if (!m) return null;
  return m[1] ?? m[2] ?? m[3] ?? "";
}

const CHARM_ORIGIN = "https://charm.li";

export function parseCharmPage(
  rawHtml: string,
  ctx: { modelPath: string; currentPath: string },
): ParsedPage {
  let main = rawHtml;
  const start = /<div\s+class=['"]main['"][^>]*>/i.exec(rawHtml);
  if (start) {
    main = rawHtml.slice(start.index + start[0].length);
    const footer = main.search(/<div\s+(?:class=["']theme-colors footer["']|class=['"]footer['"])/i);
    if (footer >= 0) main = main.slice(0, footer);
    main = main.replace(/<\/div>\s*$/i, "");
  }
  main = main
    .replace(/<script\b[\s\S]*?<\/script>/gi, "")
    .replace(/<style\b[\s\S]*?<\/style>/gi, "")
    .replace(/<button\b[\s\S]*?<\/button>/gi, "")
    .replace(/<img[^>]*class=['"]folder-icon['"][^>]*>/gi, "")
    .replace(/\son\w+\s*=\s*(?:"[^"]*"|'[^']*')/gi, "");

  const tm = /<h1[^>]*>([\s\S]*?)<\/h1>/i.exec(main);
  const title = tm ? cleanSpaces(decodeEntities(stripTags(tm[1]))) : "";

  const modelSegs = ctx.modelPath.split("/").filter(Boolean).map(safeDecode);
  const sections: CharmSection[] = [];
  const seenSections = new Set<string>();
  const pushSection = (title: string, path: string, kind: CharmSection["kind"]) => {
    if (!title || sections.length >= 5000) return;
    const key = `${kind}|${path}|${title}`;
    if (seenSections.has(key)) return;
    seenSections.add(key);
    sections.push({ title, path, kind });
  };
  const relFromAbsolute = (decodedSegs: string[]): string | null => {
    if (decodedSegs.length < modelSegs.length) return null;
    for (let i = 0; i < modelSegs.length; i++) {
      if (normKey(decodedSegs[i]) !== normKey(modelSegs[i])) return null;
    }
    const rest = decodedSegs.slice(modelSegs.length);
    return rest.length ? rest.join("/") + "/" : "";
  };

  main = main.replace(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi, (_full, attrs: string, inner: string) => {
    const href = readAttr(attrs, "href");
    const nameAttr = readAttr(attrs, "name");
    const text = cleanSpaces(decodeEntities(stripTags(inner)));
    if (href == null) {
      if (nameAttr != null) {
        const rel = resolveRelativePath(ctx.currentPath, nameAttr);
        pushSection(text, rel, "folder");
        return `<span class="charm-folder">${inner}</span>`;
      }
      return `<a${attrs}>${inner}</a>`;
    }
    const hrefTrim = decodeEntities(href).trim();
    if (!hrefTrim || hrefTrim.startsWith("#")) return `<a${attrs}>${inner}</a>`;
    if (/^javascript:/i.test(hrefTrim)) return `<a>${inner}</a>`;
    if (/^(?:https?:)?\/\//i.test(hrefTrim)) return `<a${attrs}>${inner}</a>`;
    if (hrefTrim.startsWith("/hyperlink/")) {
      const absSegs = hrefTrim.slice("/hyperlink/".length).split("/").filter(Boolean).map(safeDecode);
      const rel = relFromAbsolute(absSegs);
      if (rel !== null) {
        pushSection(text, rel, /(^|\/)Diagrams(\/|$)/i.test(rel) ? "diagram" : "page");
        return `<a href="#" data-charm-path="${escapeAttr(rel)}">${inner}</a>`;
      }
      return `<a href="${escapeAttr(CHARM_ORIGIN + hrefTrim)}" target="_blank" rel="noopener">${inner}</a>`;
    }
    if (hrefTrim.startsWith("/")) {
      const absSegs = hrefTrim.split("/").filter(Boolean).map(safeDecode);
      const absRel = relFromAbsolute(absSegs);
      if (absRel !== null) {
        pushSection(text, absRel, /(^|\/)Diagrams(\/|$)/i.test(absRel) ? "diagram" : "page");
        return `<a href="#" data-charm-path="${escapeAttr(absRel)}">${inner}</a>`;
      }
      return `<a href="${escapeAttr(CHARM_ORIGIN + hrefTrim)}" target="_blank" rel="noopener">${inner}</a>`;
    }
    // Relative charm link (directory page children or in-page topic links).
    const rel = resolveRelativePath(ctx.currentPath, hrefTrim);
    if (!rel) return `<a>${inner}</a>`;
    pushSection(text, rel, /(^|\/)Diagrams(\/|$)/i.test(rel) ? "diagram" : "page");
    return `<a href="#" data-charm-path="${escapeAttr(rel)}">${inner}</a>`;
  });

  const images: string[] = [];
  const imgRe = /<img\b[^>]*>/gi;
  let im: RegExpExecArray | null;
  while ((im = imgRe.exec(main)) !== null) {
    const src = readAttr(im[0], "src");
    if (!src) continue;
    const s = decodeEntities(src).trim();
    if (!s || /\/icons\//i.test(s)) continue;
    if (!images.includes(s)) images.push(s);
  }
  return { title, html: main.trim(), sections, images };
}
