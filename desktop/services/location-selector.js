import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const MODULE_DIR = path.dirname(fileURLToPath(import.meta.url));

export const DEFAULT_PRIORITIES = [
  ["east java", "jawa timur"],
  ["indonesia"],
  ["{postal_code}"],
];

export const DEFAULT_CONFIG_PATH = path.resolve(
  MODULE_DIR,
  "../../config/location-priority.json",
);

export function normalizeLocationText(value) {
  return String(value ?? "")
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function resolvePriorityTiers(priorities, { postalCode = "" } = {}) {
  const source = Array.isArray(priorities) ? priorities : [];
  const code = String(postalCode ?? "").trim();
  const tiers = [];

  for (const tier of source) {
    if (!Array.isArray(tier)) continue;
    const keywords = [];
    for (const keyword of tier) {
      if (typeof keyword !== "string") continue;
      const resolved = keyword.replace(/\{postal_code\}/gi, code).trim();
      if (resolved) keywords.push(resolved);
    }
    if (keywords.length > 0) tiers.push(keywords);
  }

  return tiers;
}

export function isRelevantSuggestion(suggestionText, target) {
  const suggestion = normalizeLocationText(suggestionText);
  if (!suggestion) return false;

  const value = normalizeLocationText(target?.value ?? "");
  const city = normalizeLocationText(target?.city ?? "");
  if (!value && !city) return false;

  // Both postal_code and location targets pass when the target value or city
  // appears in the suggestion. Postal targets need the city fallback because
  // labels such as "Surabaya, East Java" do not repeat the postal code.
  if (value && suggestion.includes(value)) return true;
  if (city && suggestion.includes(city)) return true;
  return false;
}

export function suggestionTier(suggestionText, tiers) {
  const suggestion = normalizeLocationText(suggestionText);
  if (!suggestion) return null;

  const list = Array.isArray(tiers) ? tiers : [];
  for (let index = 0; index < list.length; index += 1) {
    const keywords = Array.isArray(list[index]) ? list[index] : [];
    for (const keyword of keywords) {
      const normalizedKeyword = normalizeLocationText(keyword);
      if (!normalizedKeyword) continue;
      if (suggestion.includes(normalizedKeyword)) return index + 1;
    }
  }

  return null;
}

export function rankSuggestions(
  suggestions,
  target,
  priorities = DEFAULT_PRIORITIES,
) {
  const list = Array.isArray(suggestions) ? suggestions : [];
  const candidateCount = list.length;
  const tiers = resolvePriorityTiers(priorities, {
    postalCode: target?.kind === "postal_code" ? target?.value ?? "" : "",
  });

  const candidates = [];
  list.forEach((text, index) => {
    if (!isRelevantSuggestion(text, target ?? {})) return;
    candidates.push({ index, text, tier: suggestionTier(text, tiers) });
  });

  const relevantCount = candidates.length;

  if (candidateCount === 0) {
    return {
      status: "skipped",
      index: null,
      text: null,
      tier: null,
      candidateCount,
      reason: "NO_SUGGESTIONS",
      relevantCount,
    };
  }

  const tiered = candidates.filter((candidate) => candidate.tier !== null);
  if (tiered.length === 0) {
    return {
      status: "skipped",
      index: null,
      text: null,
      tier: null,
      candidateCount,
      reason: "NO_QUALIFIED_SUGGESTION",
      relevantCount,
    };
  }

  const bestTier = Math.min(...tiered.map((candidate) => candidate.tier));
  const chosen = tiered.find((candidate) => candidate.tier === bestTier);

  return {
    status: "selected",
    index: chosen.index,
    text: chosen.text,
    tier: bestTier,
    candidateCount,
    reason: null,
    relevantCount,
  };
}

export function verifySelectedLabel(
  label,
  target,
  priorities = DEFAULT_PRIORITIES,
) {
  const tiers = resolvePriorityTiers(priorities, {
    postalCode: target?.kind === "postal_code" ? target?.value ?? "" : "",
  });
  const relevant = isRelevantSuggestion(label, target ?? {});
  const tier = suggestionTier(label, tiers);
  const ok = relevant && tier !== null;

  return {
    ok,
    tier,
    reason: ok ? "OK" : "LOCATION_VERIFY_FAILED",
  };
}

export function loadLocationPriorities(filePath) {
  try {
    const raw = fs.readFileSync(filePath, "utf8");
    const data = JSON.parse(raw);
    if (
      Array.isArray(data?.tiers) &&
      data.tiers.length > 0 &&
      data.tiers.every((tier) => Array.isArray(tier))
    ) {
      return data.tiers;
    }
  } catch {
    // Fall through to defaults on missing file or invalid JSON.
  }
  return DEFAULT_PRIORITIES;
}
