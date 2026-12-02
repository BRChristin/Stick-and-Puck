// Saves a backup copy of the KCI rink schedule (yesterday through 3 weeks out) to site/kci/events.json.
// The page reads DaySmart live; this copy is only used if DaySmart can't be reached from the phone.
// Usage: node scraper/fetch-kci.mjs site/kci/events.json
import { writeFile } from "node:fs/promises";
import { fetchDay } from "../site/kci/core.mjs";
import { addDays, pacificToday } from "./sources.mjs";

const out = process.argv[2] || "site/kci/events.json";
const UA = "Mozilla/5.0 (StickAndPuckFinder; +https://github.com) AppleWebKit/537.36 Chrome/124 Safari/537.36";
const today = pacificToday();
const days = {};
let ok = 0, failed = 0;

for (let i = -1; i <= 21; i++) {
  const d = addDays(today, i);
  try {
    days[d] = await fetchDay(d, { headers: { "User-Agent": UA } });
    ok++;
  } catch (e) {
    failed++;
    console.warn(`${d}: ${e.message}`);
  }
}

if (!ok) {
  console.error("KCI: no days fetched; leaving any existing copy alone.");
  process.exit(1);
}
await writeFile(out, JSON.stringify({ generatedAt: new Date().toISOString(), days }));
const total = Object.values(days).reduce((n, list) => n + list.length, 0);
console.log(`KCI: ${ok} days, ${total} events${failed ? `, ${failed} days failed` : ""} -> ${out}`);
