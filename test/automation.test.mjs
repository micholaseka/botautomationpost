import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { AutomationService } from "../desktop/services/automation.js";
import { RunLedger } from "../desktop/services/run-ledger.js";
import { UI_TEXT } from "../desktop/services/selectors.js";

function service(options = {}) {
  return new AutomationService({
    sessionDirectory: "/tmp/automation-test",
    ...options,
  });
}

const TINY_PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==",
  "base64",
);

function tempPhoto(name, bytes) {
  const file = path.join(os.tmpdir(), `automation-${process.pid}-${name}`);
  fs.writeFileSync(file, bytes);
  return file;
}

function publishButton() {
  return {
    click: async () => {},
    isVisible: async () => true,
  };
}

test("validatePayload rejects renamed non-image files", async () => {
  const automation = service();
  const file = tempPhoto("fake.jpg", Buffer.from("not an image"));
  await assert.rejects(() => automation.validatePayload({
    photos: [file], title: "Sepatu", price: "1000", locations: ["Surabaya"],
    category: "vehicles", condition: "new", loops: 1,
  }), /Isi file foto tidak cocok/);
  fs.rmSync(file, { force: true });
});

test("validatePayload accepts image bytes even when the extension is wrong or unusual", async () => {
  const automation = service();
  const pngAsJpg = tempPhoto("ai-image.jpg", TINY_PNG);
  const jpegAsJfif = tempPhoto(
    "ai-image.jfif",
    Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]),
  );
  const avifHeader = Buffer.alloc(24);
  avifHeader.writeUInt32BE(24, 0);
  avifHeader.write("ftyp", 4, "latin1");
  avifHeader.write("avif", 8, "latin1");
  const avif = tempPhoto("ai-image.bin", avifHeader);
  try {
    for (const photo of [pngAsJpg, jpegAsJfif, avif]) {
      await automation.validatePayload({
        photos: [photo], title: "Sepatu", price: "1000", locations: ["Surabaya"],
        category: "vehicles", condition: "new", loops: 1, maxPosts: 1,
      });
    }
  } finally {
    for (const file of [pngAsJpg, jpegAsJfif, avif]) fs.rmSync(file, { force: true });
  }
});

test("validatePayload rejects HEIC with a clear message", async () => {
  const automation = service();
  const heicHeader = Buffer.alloc(24);
  heicHeader.writeUInt32BE(24, 0);
  heicHeader.write("ftyp", 4, "latin1");
  heicHeader.write("heic", 8, "latin1");
  const file = tempPhoto("ai-image.heic", heicHeader);
  try {
    await assert.rejects(() => automation.validatePayload({
      photos: [file], title: "Sepatu", price: "1000", locations: ["Surabaya"],
      category: "vehicles", condition: "new", loops: 1,
    }), /HEIC\/HEIF belum didukung/);
  } finally {
    fs.rmSync(file, { force: true });
  }
});

test("uploadPhotos sends the real MIME type and matching extension", async () => {
  const automation = service();
  const file = tempPhoto("ai-image.jpg", TINY_PNG);
  let uploaded = null;
  automation.page = {
    locator: () => ({
      first: () => ({
        waitFor: async () => {},
        setInputFiles: async (files) => {
          uploaded = files;
        },
      }),
    }),
  };
  try {
    await automation.uploadPhotos([file], "[1]");
    assert.equal(uploaded.length, 1);
    assert.equal(uploaded[0].name.endsWith(".png"), true);
    assert.equal(uploaded[0].mimeType, "image/png");
    assert.equal(uploaded[0].buffer.subarray(1, 4).toString(), "PNG");
  } finally {
    fs.rmSync(file, { force: true });
  }
});

test("fillLabel fills the label field and presses Enter to commit it", async () => {
  const automation = service();
  let typed = "";
  const pressedKeys = [];
  let optionLookupCalled = false;
  const field = {
    click: async () => {},
    fill: async () => {},
    type: async (char) => {
      typed += char;
    },
  };

  automation.page = {
    locator: () => ({}),
    keyboard: {
      press: async (key) => {
        pressedKeys.push(key);
      },
      type: async () => {},
    },
  };
  automation.skipAiLabel = async () => {};
  automation.findFirstVisible = async () => field;
  automation.humanScrollTo = async () => {};
  automation.humanMouseMove = async () => {};
  automation.setMarketplaceText = async (_field, value) => {
    typed = value;
  };
  automation.findOptionByAliases = async () => {
    optionLookupCalled = true;
    return null;
  };

  await automation.fillLabel("Sepatu Ori", "[1]");

  assert.equal(typed, "Sepatu Ori");
  assert.deepEqual(pressedKeys, ["Enter"]);
  assert.equal(optionLookupCalled, false);
});

test("fillLabel never clicks a toggle control such as the AI label switch", async () => {
  const automation = service();
  const logs = [];
  const pressedKeys = [];
  let clicks = 0;
  const toggle = {
    evaluate: async () => "input",
    getAttribute: async (name) => {
      if (name === "type") return "checkbox";
      if (name === "role") return "switch";
      if (name === "aria-checked") return "false";
      return null;
    },
    isChecked: async () => false,
    click: async () => {
      clicks += 1;
    },
  };
  automation.page = {
    locator: () => ({}),
    getByText: () => ({}),
    keyboard: {
      press: async (key) => pressedKeys.push(key),
      type: async () => {},
    },
  };
  automation.on("log", (message) => logs.push(message));
  automation.findFirstVisible = async () => toggle;
  automation.humanScrollTo = async () => {};
  automation.humanMouseMove = async () => {};

  await automation.fillLabel("Sepatu Ori", "[1]");

  assert.equal(clicks, 0);
  assert.deepEqual(pressedKeys, []);
  assert.ok(logs.some((message) => message.includes("kontrol toggle")));
});

test("skipAiLabel leaves the AI label switch untouched when it is unchecked", async () => {
  const automation = service();
  let clicks = 0;
  const toggle = {
    isChecked: async () => false,
    getAttribute: async () => "false",
    click: async () => {
      clicks += 1;
    },
  };
  automation.page = { locator: () => ({}), getByText: () => ({}) };
  automation.findFirstVisible = async () => toggle;

  await automation.skipAiLabel("[1]");

  assert.equal(clicks, 0);
});

test("skipAiLabel turns the AI label switch off when it is checked", async () => {
  const automation = service();
  let checked = true;
  let clicks = 0;
  const toggle = {
    isChecked: async () => checked,
    getAttribute: async () => String(checked),
    click: async () => {
      clicks += 1;
      checked = false;
    },
  };
  automation.page = { locator: () => ({}), getByText: () => ({}) };
  automation.findFirstVisible = async () => toggle;

  await automation.skipAiLabel("[1]");

  assert.equal(clicks, 1);
  assert.equal(checked, false);
});

test("expandMoreDetails opens Detail selengkapnya when the label field is hidden", async () => {
  const automation = service();
  const events = [];
  const toggle = {
    click: async () => events.push("click"),
  };
  const labelField = {};
  let lookups = 0;
  automation.page = { locator: () => ({}) };
  automation.humanScrollTo = async () => {};
  automation.humanMouseMove = async () => {};
  automation.findFirstVisible = async () => {
    lookups += 1;
    if (lookups === 1) return null;
    if (lookups === 2) return toggle;
    return labelField;
  };

  const opened = await automation.expandMoreDetails("[1]");

  assert.equal(opened, true);
  assert.deepEqual(events, ["click"]);
});

test("typeLocation types the exact SQL value and selects the ranked suggestion", async () => {
  const automation = service();
  let typed = "";
  let clicks = 0;
  const option = { innerText: async () => "Surabaya, East Java" };
  const field = { inputValue: async () => typed };

  automation.page = { locator: () => ({}) };
  automation.findFirstVisible = async () => field;
  automation.setMarketplaceText = async (_field, value) => {
    typed = value;
  };
  automation.humanScrollTo = async () => {};
  automation.humanMouseMove = async () => {};
  automation.humanDelay = async () => {};
  automation.collectLocationSuggestions = async () => [
    {
      locator: {
        click: async () => {
          clicks += 1;
          typed = "Surabaya, East Java";
        },
      },
      text: "Surabaya, East Java",
    },
    { locator: { click: async () => { clicks += 1; } }, text: "Surabaya, Indonesia" },
  ];
  automation.pollUntil = async (getter) => getter();

  const result = await automation.typeLocation("60111", "[1]", {
    value: "60111",
    kind: "postal_code",
    city: "Surabaya",
  });

  assert.equal(typed, "Surabaya, East Java");
  assert.equal(result.status, "selected");
  assert.equal(result.tier, 1);
  assert.equal(result.label, "Surabaya, East Java");
  assert.equal(clicks, 1);
});

test("typeLocation skips when the field value after click differs from the suggestion", async () => {
  const automation = service();
  let typed = "";
  const field = { inputValue: async () => typed };

  automation.page = { locator: () => ({}) };
  automation.findFirstVisible = async () => field;
  automation.setMarketplaceText = async (_field, value) => {
    typed = value;
  };
  automation.humanScrollTo = async () => {};
  automation.humanMouseMove = async () => {};
  automation.humanDelay = async () => {};
  automation.collectLocationSuggestions = async () => [
    {
      locator: { click: async () => { typed = "Malang, East Java"; } },
      text: "Surabaya, East Java",
    },
  ];
  automation.pollUntil = async (getter) => getter();

  const result = await automation.typeLocation("60111", "[1]", {
    value: "60111",
    kind: "postal_code",
    city: "Surabaya",
  });

  assert.equal(result.status, "skipped");
  assert.equal(result.reason, "LOCATION_VERIFY_FAILED");
});

test("typeLocation raises manual alarm when no suggestion passes the relevance gate", async () => {
  const automation = service();
  let typed = "";
  let suggestionsVisible = true;
  let clicks = 0;
  let manualEvent = null;
  const field = { inputValue: async () => typed };

  automation.page = { locator: () => ({}) };
  automation.findFirstVisible = async () => field;
  automation.setMarketplaceText = async (_field, value) => {
    typed = value;
  };
  automation.humanDelay = async () => {};
  automation.collectLocationSuggestions = async () =>
    suggestionsVisible
      ? [
          {
            locator: { click: async () => { clicks += 1; } },
            text: "Malang, East Java",
          },
        ]
      : [];
  automation.pollUntil = async (getter) => getter();
  automation.on("location_manual_required", (data) => {
    manualEvent = data;
    typed = "Surabaya, East Java";
    suggestionsVisible = false;
  });

  const result = await automation.typeLocation("60111", "[1]", {
    value: "60111",
    kind: "postal_code",
    city: "Surabaya",
  });

  assert.ok(manualEvent, "manual alarm event must be emitted");
  assert.equal(manualEvent.reason, "NO_QUALIFIED_SUGGESTION");
  assert.equal(manualEvent.target.value, "60111");
  assert.deepEqual(manualEvent.suggestions, ["Malang, East Java"]);
  assert.equal(clicks, 0);
  assert.equal(result.status, "selected");
  assert.equal(result.manual, true);
  assert.equal(result.label, "Surabaya, East Java");
});

test("typeLocation raises manual alarm for ambiguous suggestions instead of clicking one", async () => {
  const automation = service();
  let typed = "";
  let suggestionsVisible = true;
  let clicks = 0;
  let manualEvent = null;
  const field = { inputValue: async () => typed };

  automation.page = { locator: () => ({}) };
  automation.findFirstVisible = async () => field;
  automation.setMarketplaceText = async (_field, value) => {
    typed = value;
  };
  automation.humanDelay = async () => {};
  automation.collectLocationSuggestions = async () =>
    suggestionsVisible
      ? [
          {
            locator: { click: async () => { clicks += 1; } },
            text: "Surabaya, Jawa Timur",
          },
          {
            locator: { click: async () => { clicks += 1; } },
            text: "Surabaya, East Java",
          },
        ]
      : [];
  automation.pollUntil = async (getter) => getter();
  automation.on("location_manual_required", (data) => {
    manualEvent = data;
    typed = "Surabaya, East Java";
    suggestionsVisible = false;
  });

  const result = await automation.typeLocation("60111", "[1]", {
    value: "60111",
    kind: "postal_code",
    city: "Surabaya",
  });

  assert.ok(manualEvent, "manual alarm event must be emitted");
  assert.equal(manualEvent.reason, "AMBIGUOUS_SUGGESTION");
  assert.deepEqual(manualEvent.suggestions, [
    "Surabaya, Jawa Timur",
    "Surabaya, East Java",
  ]);
  assert.equal(clicks, 0);
  assert.equal(result.status, "selected");
  assert.equal(result.manual, true);
  assert.equal(result.label, "Surabaya, East Java");
});

test("autoPublish trusts a location selected manually by the user", async () => {
  const automation = service();
  automation.page = {
    url: () => "https://www.facebook.com/marketplace/item/123",
    locator: () => ({ innerText: async () => "" }),
  };
  automation.selectDeliveryPreferences = async () => {};
  automation.humanScrollTo = async () => {};
  automation.humanMouseMove = async () => {};
  automation.findActionButton = async (pattern) =>
    pattern === UI_TEXT.publishButton ? publishButton() : null;
  automation.pollUntil = async (getter, { timeout } = {}) =>
    timeout === 10000 ? publishButton() : getter();

  const result = await automation.autoPublish(
    "[1]",
    { value: "JALAN A", kind: "location", city: "SURABAYA" },
    {
      status: "selected",
      label: "Surabaya, East Java",
      tier: null,
      manual: true,
    },
  );

  assert.equal(result.status, "PUBLISHED");
  assert.equal(result.evidence, "url");
});

test("autoPublish trusts a remembered verified location label without priority keywords", async () => {
  const automation = service();
  automation.page = {
    url: () => "https://www.facebook.com/marketplace/item/123",
    locator: () => ({ innerText: async () => "" }),
  };
  automation.selectDeliveryPreferences = async () => {};
  automation.humanScrollTo = async () => {};
  automation.humanMouseMove = async () => {};
  automation.findActionButton = async (pattern) =>
    pattern === UI_TEXT.publishButton ? publishButton() : null;
  automation.pollUntil = async (getter, { timeout } = {}) =>
    timeout === 10000 ? publishButton() : getter();

  const result = await automation.autoPublish(
    "[1]",
    { value: "Alang Alang Caruban", kind: "location", city: "JOMBANG" },
    {
      status: "selected",
      label: "Alang Alang Caruban",
      tier: null,
      remembered: true,
    },
  );

  assert.equal(result.status, "PUBLISHED");
  assert.equal(result.evidence, "url");
});

test("autoPublish returns UNCONFIRMED instead of a false success", async () => {
  const automation = service();
  automation.page = {
    url: () => "https://www.facebook.com/marketplace/create/item",
    locator: () => ({ innerText: async () => "" }),
  };
  automation.selectDeliveryPreferences = async () => {};
  automation.humanScrollTo = async () => {};
  automation.humanMouseMove = async () => {};
  automation.findActionButton = async (pattern) =>
    pattern === UI_TEXT.publishButton ? publishButton() : null;
  automation.pollUntil = async (getter, { timeout } = {}) =>
    timeout === 10000 ? publishButton() : getter();

  const result = await automation.autoPublish(
    "[1]",
    { value: "60111", kind: "postal_code", city: "Surabaya" },
    { status: "selected", label: "Surabaya, East Java", tier: 1 },
  );

  assert.equal(result.status, "UNCONFIRMED");
  assert.equal(automation.publishAttempted, true);
});

test("listing lookup classifies found, absent, and unknown pages", async () => {
  const automation = service();
  let body = "Your listings Surabaya Sepatu";
  automation.page = {
    url: () => "https://www.facebook.com/marketplace/create/item",
    goto: async () => {},
    locator: () => ({ innerText: async () => body }),
  };
  assert.equal(await automation.lookupListingOnAccount("Sepatu", "[1]"), "found");
  body = "Your listings";
  assert.equal(await automation.lookupListingOnAccount("Sepatu", "[1]"), "absent");
  body = "Login required";
  assert.equal(await automation.lookupListingOnAccount("Sepatu", "[1]"), "unknown");
});

test("autoPublish returns PUBLISHED only when the URL left create-item", async () => {
  const automation = service();
  automation.page = {
    url: () => "https://www.facebook.com/marketplace/item/123",
    locator: () => ({ innerText: async () => "" }),
  };
  automation.selectDeliveryPreferences = async () => {};
  automation.humanScrollTo = async () => {};
  automation.humanMouseMove = async () => {};
  automation.findActionButton = async (pattern) =>
    pattern === UI_TEXT.publishButton ? publishButton() : null;
  automation.pollUntil = async (getter, { timeout } = {}) =>
    timeout === 10000 ? publishButton() : getter();

  const result = await automation.autoPublish(
    "[1]",
    { value: "60111", kind: "postal_code", city: "Surabaya" },
    { status: "selected", label: "Surabaya, East Java", tier: 1 },
  );

  assert.equal(result.status, "PUBLISHED");
  assert.equal(result.evidence, "url");
});

test("cancelBatch marks cancellation without a manual action channel", () => {
  const automation = service();
  automation.running = true;

  assert.equal(automation.cancelBatch(), true);
  assert.equal(automation.stopRequested, true);
  assert.throws(
    () => automation.throwIfCancelled(),
    (error) => error.code === "BATCH_CANCELLED",
  );
});

test("postBatch pauses and requeues the active item when Facebook asks for login", async () => {
  const databasePath = path.join(
    os.tmpdir(),
    `automation-pause-test-${process.pid}-${Date.now()}.sqlite`,
  );
  fs.rmSync(databasePath, { force: true });
  const ledger = new RunLedger(databasePath);
  const automation = service({ ledger });

  automation.validatePayload = async () => ({
    photoPaths: ["/tmp/photo-1.jpg", "/tmp/photo-2.jpg"],
    locations: ["60111", "JALAN A"],
    locationTargets: [
      { value: "60111", kind: "postal_code", city: "SURABAYA" },
      { value: "JALAN A", kind: "location", city: "SURABAYA" },
    ],
    title: "Sepatu",
    price: "150000",
    sku: "",
    label: "",
    brand: "",
    category: "hobbies",
    subcategory: "bicycles",
    condition: "new",
    description: "",
    loops: 1,
    maxPosts: 2,
    locationCity: "SURABAYA",
  });
  automation.checkLoginStatus = async () => true;
  automation.waitWithCancellation = async () => {};
  automation.executeSinglePost = async () => {
    const error = new Error("Facebook meminta verifikasi.");
    error.code = "AUTH_REQUIRED";
    throw error;
  };

  const result = await automation.postBatch({});

  assert.equal(result.paused, true);
  assert.equal(result.cancelled, false);
  const run = ledger.getRun(result.runId);
  assert.equal(run.status, "PAUSED");
  const items = ledger.listItems(result.runId);
  assert.equal(items[0].status, "QUEUED");
  assert.equal(items[1].status, "QUEUED");
  ledger.close();
  fs.rmSync(databasePath, { force: true });
});

test("postBatch runs every planned posting and records each item in the ledger", async () => {
  const databasePath = path.join(
    os.tmpdir(),
    `automation-ledger-test-${process.pid}-${Date.now()}.sqlite`,
  );
  fs.rmSync(databasePath, { force: true });
  const ledger = new RunLedger(databasePath);
  const automation = service({ ledger });

  automation.validatePayload = async () => ({
    photoPaths: [
      "/tmp/photo-1.jpg", "/tmp/photo-2.jpg", "/tmp/photo-3.jpg",
      "/tmp/photo-4.jpg", "/tmp/photo-5.jpg", "/tmp/photo-6.jpg",
    ],
    locations: ["60111", "JALAN A"],
    locationTargets: [
      { value: "60111", kind: "postal_code", city: "SURABAYA" },
      { value: "JALAN A", kind: "location", city: "SURABAYA" },
    ],
    title: "Sepatu",
    price: "150000",
    sku: "",
    label: "",
    brand: "",
    category: "hobbies",
    subcategory: "bicycles",
    condition: "new",
    description: "",
    loops: 3,
    locationCity: "SURABAYA",
  });
  automation.checkLoginStatus = async () => true;
  automation.waitWithCancellation = async () => {};
  automation.executeSinglePost = async () => ({ status: "PUBLISHED", evidence: "url" });

  const result = await automation.postBatch({});

  assert.equal(result.cancelled, false);
  assert.ok(result.runId);
  const items = ledger.listItems(result.runId);
  assert.equal(items.length, 6);
  assert.deepEqual(
    items.map(({ status }) => status),
    ["PUBLISHED", "PUBLISHED", "PUBLISHED", "PUBLISHED", "PUBLISHED", "PUBLISHED"],
  );
  assert.deepEqual(result.summary.counts.PUBLISHED, 6);
  assert.equal(result.summary.counts.total, 6);
  ledger.close();
  fs.rmSync(databasePath, { force: true });
});
