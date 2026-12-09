// Central selector registry. Update this file when Facebook changes its UI.
// Last verified against the Facebook Marketplace create-item form: 2026-12-08.

export const SELECTOR_LAST_VERIFIED = "2026-12-08";

export const SELECTORS = {
  photoInput: 'input[type="file"]',
  uploadProgress: '[role="progressbar"]:visible',
  body: "body",
  actionButton: 'button, [role="button"]',
  title:
    'input[aria-label="Title"], input[aria-label="Judul"], label:has-text("Title") input, label:has-text("Judul") input',
  price:
    'input[aria-label="Price"], input[aria-label="Harga"], label:has-text("Price") input, label:has-text("Harga") input',
  category:
    '[aria-label="Category"], [aria-label="Kategori"], [role="combobox"][aria-label="Category"], [role="combobox"][aria-label="Kategori"]',
  condition:
    '[aria-label="Condition"], [aria-label="Kondisi"], [role="combobox"][aria-label="Condition"], [role="combobox"][aria-label="Kondisi"], input[placeholder="Condition"], input[placeholder="Kondisi"]',
  optionSearch:
    '[role="dialog"] input, [role="listbox"] input, input[aria-label="Search"], input[aria-label="Cari"]',
  sku:
    'input[aria-label="SKU"], input[aria-label="Sku"], label:has-text("SKU") input, input[aria-label="Kode"]',
  label:
    'input[aria-label*="Label" i], input[aria-label*="Tag" i], input[placeholder*="Label" i], input[placeholder*="Tag" i], input[name*="label" i], input[name*="tag" i], [role="combobox"][aria-label*="Label" i], [role="combobox"][aria-label*="Tag" i], label:has-text("Label") input, label:has-text("Tag") input, [contenteditable="true"][aria-label*="Label" i]',
  brand:
    'input[aria-label*="Brand" i], input[aria-label*="Merek" i], input[placeholder*="Brand" i], input[placeholder*="Merek" i], input[name*="brand" i], input[name*="merek" i], [role="combobox"][aria-label*="Brand" i], [role="combobox"][aria-label*="Merek" i], label:has-text("Brand") input, label:has-text("Merek") input, [contenteditable="true"][aria-label*="Brand" i], [contenteditable="true"][aria-label*="Merek" i]',
  description:
    'textarea[aria-label="Description"], textarea[aria-label="Deskripsi"], label:has-text("Description") textarea, label:has-text("Deskripsi") textarea, textarea',
  locationInput: [
    'input[aria-label="Location"]',
    'input[aria-label="Lokasi"]',
    'input[placeholder="Location"]',
    'input[placeholder="Lokasi"]',
    'input[name*="location" i]',
    'input[name*="lokasi" i]',
    'label:has-text("Location") input',
    'label:has-text("Lokasi") input',
  ].join(", "),
  locationControl: [
    'input[aria-label="Location"]',
    'input[aria-label="Lokasi"]',
    'input[placeholder="Location"]',
    'input[placeholder="Lokasi"]',
    '[role="combobox"][aria-label="Location"]',
    '[role="combobox"][aria-label="Lokasi"]',
  ].join(", "),
  locationSuggestion: [
    '[role="listbox"] [role="option"]',
    '[role="listbox"] li',
    '[role="option"]',
    '[role="menu"] [role="menuitem"]',
    '[role="combobox"] + div [role="button"]',
    '[data-testid*="location" i] [role="option"]',
    '[data-testid*="location" i] li',
  ].join(", "),
  checkbox: "input[type='checkbox'], [role='checkbox']",
  checkboxContainer:
    "xpath=ancestor::*[.//input[@type='checkbox'] or .//*[@role='checkbox']][1]",
  exactOptionRoles: [
    '[role="option"]',
    '[role="menuitem"]',
    '[role="button"]',
    '[role="menuitemradio"]',
    '[role="radio"]',
  ].join(", "),
  optionChoice: '[role="menuitem"], [role="button"]',
  editableControl: 'input, textarea, [contenteditable="true"]',
  dialogEditable:
    '[role="dialog"] input, [role="listbox"] input, [role="dialog"] [contenteditable="true"]',
  fieldContainer:
    "xpath=ancestor::*[.//*[@role='button' or @role='combobox' or self::input]][1]",
  fieldNestedControl: '[role="button"], [role="combobox"], input',
  fieldParentControl:
    "xpath=ancestor-or-self::*[@role='button' or @role='combobox'][1]",
  fieldNearbyControl:
    "xpath=following::*[@role='button' or @role='combobox'][1]",
};

// Marketplace labels are duplicated in Indonesian and English because the UI
// language can change during a session. Keep them in one place.
export function marketplaceLabelButton(label) {
  return `[role="button"]:has-text("${label}"), [role="combobox"]:has-text("${label}")`;
}

export const UI_TEXT = {
  nextButton: /^(berikutnya|next)$/i,
  publishButton: /^(publish|terbitkan|jual)$/i,
  deliveryLabels: [
    ["Pertemuan publik", "Public meetup"],
    ["Pengambilan di rumah", "Door pickup"],
    ["Pengantaran sampai rumah", "Door dropoff"],
  ],
  skipAiLabel: ["Jangan tampilkan label AI", "Don't show AI label"],
  aiLabelTexts: ["Beri label AI", "Label AI", "AI label", "Add AI label"],
  categoryFieldLabels: ["Category", "Kategori", "Pilih category", "Pilih kategori"],
  conditionFieldLabels: ["Condition", "Kondisi", "Pilih condition", "Pilih kondisi"],
  labelFieldLabels: ["Label", "Label produk", "Tag", "Tag produk"],
  brandFieldLabels: ["Brand", "Merek", "Pilih Brand", "Pilih Merek"],
  locationFieldLabels: ["Location", "Lokasi"],
  // Markers that prove the account listings page actually rendered. They are
  // required before a missing title can be treated as "listing absent".
  sellingPageMarkers: [
    "Your listings",
    "Your items",
    "Listing Anda",
    "Daftar listing",
    "Kelola listing",
  ],
};

export const ACCOUNT_LISTINGS_URL =
  "https://www.facebook.com/marketplace/you/selling";
