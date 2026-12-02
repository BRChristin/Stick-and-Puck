// Kraken Community Iceplex rink schedule: fetch one day from DaySmart and normalize it.
// Shared by the page (browser) and scraper/fetch-kci.mjs (GitHub Actions snapshot).

export const COMPANY = "kraken";
export const RINKS = [
  { id: 1, name: "Rink 1", sponsor: "Starbucks" },
  { id: 2, name: "Rink 2", sponsor: "Smartsheet" },
  { id: 3, name: "Rink 3", sponsor: "VMFH" },
];

// DaySmart resource areas -> section letter (A East, B Center, C West, D..G other splits).
export const AREAS = {
  1: "A", 2: "B", 3: "C", 16: "D", 17: "E", 18: "F", 19: "G",
  4: "A", 5: "B", 6: "C", 21: "D", 22: "E", 23: "F", 24: "G",
  7: "A", 8: "B", 9: "C", 26: "D", 27: "E", 28: "F", 29: "G",
};

export const CATS = {
  practice: { label: "Team practice", color: "#12a8a3" },
  game:     { label: "Game",          color: "#2f6fd6" },
  program:  { label: "Class / camp",  color: "#2e9d5b" },
  open:     { label: "Stick & puck / drop-in", color: "#e0862a" },
  public:   { label: "Public skate",  color: "#7d5bd6" },
  figure:   { label: "Figure skating", color: "#d1559a" },
  rental:   { label: "Rental",        color: "#5f7489" },
  block:    { label: "Setup / blocked", color: "#9aa7b4" },
};

export function classify(name, type) {
  const n = (name || "").toLowerCase();
  const t = String(type || "");
  if (t === "b" || /takedown|set ?up|resurfac|zamboni|maintenance|blocked/.test(n)) return "block";
  if (/stick\s*(&|and|n|'n'?)\s*puck|drop[\s-]*in|open hockey|shinny/.test(n)) return "open";
  if (/public skate|parent\s*&\s*tot|family skate|open skate/.test(n) || t === "17" || t === "23") return "public";
  if (/freestyle|figure|aspire|synchro|ice dance|\bksa\b|skating academy|moves in the field/.test(n) || t === "27" || t === "21") return "figure";
  if (t === "9" || t === "g" || /\svs\.?\s|\sv\s|\bgame\b/.test(n)) return "game";
  if (t === "8" || /practice/.test(n)) return "practice";
  if (t === "c" || t === "22" || t === "k" || /learn to|\blts\b|class|clinic|camp|development|academy/.test(n)) return "program";
  if (["r", "10", "11", "12", "13", "14", "16", "29", "30"].includes(t)) return "rental";
  return "rental";
}

// Shorter label for the grid; the full name stays in the detail sheet.
export function shortName(name, cat) {
  if (/^\s*(takedown|set ?up)\b/i.test(name)) return /^\s*take/i.test(name) ? "Takedown" : "Setup";
  let s = name.replace(/^class:\s*/i, "")
    // "Fri 1:45-2:45pm Aspire Freestyle" -> "Aspire Freestyle" (the block already shows the time)
    .replace(/^(mon|tue|wed|thu|fri|sat|sun)[a-z]*\.?\s+\d{1,2}(:\d{2})?\s*(am|pm)?(\s*[-–]\s*\d{1,2}(:\d{2})?\s*(am|pm)?)?\s*/i, "")
    .replace(/\s*\b(20)?\d{2}\s*[-/]\s*(20)?\d{2}\b\s*(billing)?\s*$/i, "") // "26-27" season tags
    .replace(/\s*\|\s*pre-?pai.*$/i, "")
    .replace(/\s*\((pre-?paid|unpublished)\)\s*/gi, " ")
    .replace(/\s+/g, " ").trim();
  if (cat === "practice") s = s.replace(/\s*[-–]?\s*practice$/i, "").replace(/^(\d{1,2}U)\s+C\s+/i, "$1 ").replace(/\s+-\s+/, " ");
  return s || name;
}

const toMin = (iso) => +iso.slice(11, 13) * 60 + +iso.slice(14, 16);

export function normalize(pages, date) {
  const raw = [];
  for (const j of pages) {
    const sums = {};
    for (const i of j.included || []) if (i.type === "event-summaries") sums[i.id] = i.attributes;
    for (const e of j.data || []) {
      const a = e.attributes;
      if (!RINKS.some((r) => r.id === a.resource_id)) continue;
      if (a.start.slice(0, 10) !== date) continue;
      const s = sums[e.id] || {};
      const name = ((s.name || "").trim() || (a.desc || "").trim());
      let sm = toMin(a.start), em = toMin(a.end);
      if (a.end.slice(0, 10) > date) em += 1440;
      if (em <= sm) em = sm + 15;
      raw.push({
        id: String(e.id), rink: a.resource_id, area: AREAS[a.resource_area_id] || "",
        s: sm, e: em, name, type: a.event_type_id, priv: a.publish === false || /unpublished/i.test(name),
      });
    }
  }

  // Unnamed bookings: drop ones that sit inside a named session on the same rink
  // (lesson slots inside freestyle, etc.), merge back-to-back ones into one "Reserved" block.
  const named = raw.filter((x) => x.name);
  const unnamed = raw.filter((x) => !x.name && !named.some((n) => n.rink === x.rink && n.s <= x.s && n.e >= x.e))
    .sort((a, b) => a.rink - b.rink || a.s - b.s);
  const merged = [];
  for (const x of unnamed) {
    const last = merged[merged.length - 1];
    if (last && last.rink === x.rink && x.s <= last.e) { last.e = Math.max(last.e, x.e); continue; }
    merged.push({ ...x, name: "Reserved" });
  }

  const seen = new Set();
  const out = [];
  for (const x of [...named, ...merged]) {
    const key = `${x.rink}|${x.s}|${x.e}|${x.area}|${x.name}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const cat = x.name === "Reserved" ? "rental" : classify(x.name, x.type);
    out.push({ ...x, cat, short: shortName(x.name, cat) });
  }
  return out.sort((a, b) => a.s - b.s || a.rink - b.rink);
}

export async function fetchDay(date, { headers = {}, fetchImpl = fetch } = {}) {
  const pages = [];
  let page = 1, last = 1;
  do {
    const q = new URLSearchParams({
      "cache[save]": "false",
      "page[size]": "100",
      "page[number]": String(page),
      sort: "start",
      include: "summary",
      "filter[start_date__gte]": date,
      "filter[start_date__lte]": date,
      "filter[unconstrained]": "1",
      "filter[resource_id__in]": RINKS.map((r) => r.id).join(","),
      company: COMPANY,
    });
    const r = await fetchImpl(`https://api.daysmartrecreation.com/v1/events?${q}`, {
      headers: { Accept: "application/vnd.api+json", ...headers },
    });
    if (!r.ok) throw new Error(`DaySmart HTTP ${r.status}`);
    const j = await r.json();
    pages.push(j);
    last = j.meta?.page?.["last-page"] ?? 1;
    page++;
  } while (page <= last && page <= 10);
  return normalize(pages, date);
}
