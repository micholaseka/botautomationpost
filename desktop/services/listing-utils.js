// Pure helpers for listing payloads. No browser or Electron dependency.

export const MAX_TITLE_LENGTH = 99;
export const SECONDS_PER_POSTING_ESTIMATE = 45;

export function buildPostingPlan(locationTargets = [], loops = 1) {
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
    plan,
    planned: plan.length,
    limit: plan.length,
    capped: false,
  };
}

// Remove list numbering such as "1. ", "2) ", "(3) - ", or "No. 4."
// from imported location text while preserving postal codes and "1.5"-style
// numbers that are not list markers.
export function stripListNumbering(value) {
  let text = String(value ?? "").trim();
  const pattern = /^(?:no\.?\s*)?\(?\d+\)?\s*[.):\-]\s*(?!\d)/i;
  let previous;
  do {
    previous = text;
    text = text.replace(pattern, "").trim();
  } while (text && text !== previous);
  return text;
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

// Identify an image from its magic bytes instead of trusting the file
// extension. AI-generated downloads often carry a .jpg name while the actual
// bytes are PNG, WebP, or AVIF.
export function detectPhotoFormat(bytes) {
  if (!bytes || bytes.length < 3) return null;

  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return { format: "jpeg", mimeType: "image/jpeg", extension: ".jpg" };
  }
  if (
    bytes.length >= 8 &&
    bytes
      .subarray(0, 8)
      .equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
  ) {
    return { format: "png", mimeType: "image/png", extension: ".png" };
  }
  if (
    bytes.length >= 12 &&
    bytes.subarray(0, 4).toString("latin1") === "RIFF" &&
    bytes.subarray(8, 12).toString("latin1") === "WEBP"
  ) {
    return { format: "webp", mimeType: "image/webp", extension: ".webp" };
  }
  if (
    bytes.length >= 12 &&
    bytes.subarray(4, 8).toString("latin1") === "ftyp"
  ) {
    const boxSize = bytes.readUInt32BE(0);
    const end = Math.min(bytes.length, boxSize >= 12 ? boxSize : bytes.length);
    const brands = bytes.subarray(8, end);
    if (
      brands.includes(Buffer.from("avif")) ||
      brands.includes(Buffer.from("avis"))
    ) {
      return { format: "avif", mimeType: "image/avif", extension: ".avif" };
    }
    if (
      brands.includes(Buffer.from("heic")) ||
      brands.includes(Buffer.from("heix")) ||
      brands.includes(Buffer.from("mif1"))
    ) {
      return { format: "heic", mimeType: "image/heic", extension: ".heic" };
    }
  }
  return null;
}

export function estimateRunMinutes(totalPostings) {
  const total = Math.max(0, Number.parseInt(totalPostings, 10) || 0);
  if (!total) return 0;
  return Math.max(1, Math.ceil((total * SECONDS_PER_POSTING_ESTIMATE) / 60));
}
