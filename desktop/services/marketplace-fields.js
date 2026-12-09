import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const MODULE_DIR = path.dirname(fileURLToPath(import.meta.url));
export const MARKETPLACE_FIELDS_PATH = path.resolve(
  MODULE_DIR,
  "../../config/marketplace-fields.json",
);

export const MARKETPLACE_FIELDS = JSON.parse(
  fs.readFileSync(MARKETPLACE_FIELDS_PATH, "utf8"),
);

export const MARKETPLACE_CATEGORIES = MARKETPLACE_FIELDS.categories;
export const MARKETPLACE_CONDITIONS = MARKETPLACE_FIELDS.conditions;
