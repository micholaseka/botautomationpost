// Pure helpers for listing payloads. No browser or Electron dependency.

export const DEFAULT_MAX_POSTS_PER_RUN = 100;
export const MAX_POSTS = 200;
export const MAX_TITLE_LENGTH = 99;
export const SECONDS_PER_POSTING_ESTIMATE = 45;

export function clampMaxPosts(value, fallback = DEFAULT_MAX_POSTS_PER_RUN) {
  const parsed = Number.parseInt(value, 10);
  if (!Number.isInteger(parsed) || parsed < 1) return fallback;
  return Math.min(MAX_POSTS, parsed);
}

export function buildPostingPlan(locationTargets = [], loops = 1, maxPosts = DEFAULT_MAX_POSTS_PER_RUN) {
  const limit = clampMaxPosts(maxPosts);
  const safeLoops = Math.max(1, Number.parseInt(loops, 10) || 1);
  const plan = [];
  for (let loop = 1; loop <= safeLoops; loop++) {
    for (const target of locationTargets) {
      plan.push({
        value: String(target?.value ?? "").trim(),
        kind: target?.kind === "postal_code" ? "postal_code" : "location",
        city: String(target?.city ?? "").trim(),
        loop,
      });
    }
  }
  return {
    plan: plan.slice(0, limit),
    planned: plan.length,
    limit,
    capped: plan.length > limit,
  };
}

// Format a price for display with Indonesian thousands separators:
// "1500000" -> "1.500.000". Empty or non-numeric input becomes "".
export function formatPriceInput(value) {
  const digits = String(value ?? "")
    .replace(/\D/g, "")
    .replace(/^0+(?=\d)/, "");
  if (!digits) return "";
  return digits.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
}

// Parse a price typed by a human. "1,5" must stay 1.5, never become 15.
// "1.500", "1,500" and "Rp 1.500.000" are read as thousands separators.
export function parsePriceInput(value) {
  let text = String(value ?? "").trim();
  if (!text) return "";
  text = text.replace(/[^\d.,-]/g, "");
  if (!text) return "";
  const negative = text.startsWith("-");
  if (negative) text = text.slice(1);
  if (!text) return "";

  let normalized = text;
  const lastComma = text.lastIndexOf(",");
  const lastDot = text.lastIndexOf(".");

  if (lastComma !== -1 && lastDot !== -1) {
    const decimalSeparator = lastComma > lastDot ? "," : ".";
    const thousandsSeparator = decimalSeparator === "," ? "." : ",";
    normalized = text.split(thousandsSeparator).join("");
    if (decimalSeparator === ",") normalized = normalized.replace(",", ".");
  } else if (lastComma !== -1) {
    const parts = text.split(",");
    if (parts.length > 2) {
      normalized = parts.join("");
    } else if (parts[1]?.length === 3 && parts[0].length <= 3) {
      normalized = parts.join("");
    } else {
      normalized = parts.join(".");
    }
  } else if (lastDot !== -1) {
    const parts = text.split(".");
    if (parts.length > 2) {
      normalized = parts.join("");
    } else if (parts[1]?.length === 3 && parts[0].length <= 3) {
      normalized = parts.join("");
    } else {
      normalized = text;
    }
  }

  // Keep at most one decimal point.
  const dotIndex = normalized.indexOf(".");
  if (dotIndex !== -1) {
    normalized =
      normalized.slice(0, dotIndex + 1) +
      normalized.slice(dotIndex + 1).replace(/\./g, "");
  }
  const number = Number(normalized);
  if (!Number.isFinite(number)) return "";
  return String(negative ? -number : number);
}

export function randomInt(min, max) {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

// Resolve {opsi1|opsi2|opsi3} spintax by repeatedly choosing one branch.
export function parseSpintax(text) {
  if (!text) return "";
  let result = String(text);
  const regex = /\{([^{}]+)\}/;
  let match;
  while ((match = regex.exec(result)) !== null) {
    const choices = match[1].split("|");
    const chosen = choices[Math.floor(Math.random() * choices.length)];
    result =
      result.slice(0, match.index) + chosen + result.slice(match.index + match[0].length);
  }
  return result;
}

export function estimateRunMinutes(totalPostings) {
  const total = Math.max(0, Number.parseInt(totalPostings, 10) || 0);
  if (!total) return 0;
  return Math.max(1, Math.ceil((total * SECONDS_PER_POSTING_ESTIMATE) / 60));
}
