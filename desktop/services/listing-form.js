import { EventEmitter } from "events";
import fs from "fs/promises";
import path from "path";
import { SELECTORS, UI_TEXT, marketplaceLabelButton } from "./selectors.js";
import { detectPhotoFormat } from "./listing-utils.js";
import {
  MARKETPLACE_CATEGORIES,
  MARKETPLACE_CONDITIONS,
} from "./marketplace-fields.js";
import {
  normalizeLocationText,
  rankSuggestions,
  verifySelectedLabel,
} from "./location-selector.js";

export class ListingForm extends EventEmitter {
  async uploadPhotos(photos, tag) {
    this.throwIfCancelled();
    this.emit("log", `${tag} Mengunggah foto...`, "info");
    const fileInput = this.page.locator(SELECTORS.photoInput).first();
    await fileInput.waitFor({ state: "attached", timeout: 20000 });
    await fileInput.setInputFiles(await this.preparePhotoUploads(photos));

    // Tidak menunggu proses upload selesai: form langsung diisi sambil foto
    // diproses Facebook. Pengecekan upload dilakukan sebelum langkah manual
    // (lihat waitForUploadsToSettle).
    this.emit(
      "log",
      `${tag} Foto dikirim. Melanjutkan mengisi formulir...`,
      "success",
    );
  }

  // Kirim MIME dan ekstensi sesuai isi file, bukan sekadar nama file. Ini
  // mencegah foto AI ber-ekstensi .jpg yang sebenarnya PNG/WebP/AVIF ditolak
  // Facebook atau dibaca dengan tipe yang salah.
  async preparePhotoUploads(photos) {
    const canonicalExtensions = {
      jpeg: [".jpg", ".jpeg"],
      png: [".png"],
      webp: [".webp"],
      avif: [".avif"],
    };
    const prepared = [];
    for (const photoPath of photos) {
      if (typeof photoPath !== "string") {
        prepared.push(photoPath);
        continue;
      }
      let detected = null;
      try {
        const header = Buffer.alloc(64);
        const handle = await fs.open(photoPath, "r");
        let bytesRead = 0;
        try {
          ({ bytesRead } = await handle.read(header, 0, header.length, 0));
        } finally {
          await handle.close();
        }
        detected = detectPhotoFormat(header.subarray(0, bytesRead));
      } catch {
        prepared.push(photoPath);
        continue;
      }
      if (!detected) {
        prepared.push(photoPath);
        continue;
      }
      const extension = path.extname(photoPath).toLowerCase();
      if (canonicalExtensions[detected.format]?.includes(extension)) {
        prepared.push(photoPath);
        continue;
      }
      const baseName = path.basename(photoPath, path.extname(photoPath));
      prepared.push({
        name: `${baseName}${detected.extension}`,
        mimeType: detected.mimeType,
        buffer: await fs.readFile(photoPath),
      });
    }
    return prepared;
  }

  // Hanya menunggu kalau ada progress bar yang BENAR-BENAR terlihat.
  // Selector lama `[aria-busy="true"]` cocok dengan elemen Facebook yang
  // selalu ada, sehingga dulu menunggu sampai 30 detik tanpa alasan.
  async waitForUploadsToSettle(tag, timeout = 8000) {
    const busy = this.page.locator(SELECTORS.uploadProgress);
    const settled = await this.pollUntil(
      async () => ((await busy.count()) === 0 ? true : null),
      { timeout, interval: 100 },
    );
    if (!settled) {
      this.emit(
        "log",
        `${tag} Upload foto masih berjalan. Pastikan foto sudah muncul sebelum menerbitkan.`,
        "warn",
      );
    }
  }

  // Form React kadang me-render ulang setelah foto masuk dan menghapus isian
  // yang sudah diketik. Cek cepat, isi ulang hanya kalau memang berubah.
  async recheckCoreFields(item, tag) {
    const digits = (text) => String(text).replace(/[^0-9]/g, "");
    const plain = (text) =>
      String(text)
        .replace(/[\r\n\u200B-\u200D\uFEFF]/g, "")
        .trim();
    const checks = [
      {
        name: "judul",
        locator: this.titleLocator(),
        expected: item.title,
        clean: plain,
        refill: () => this.fillTitle(item.title, tag),
      },
      {
        name: "harga",
        locator: this.priceLocator(),
        expected: item.price,
        clean: digits,
        refill: () => this.fillPrice(item.price, tag),
      },
    ];

    for (const check of checks) {
      if (!check.expected) continue;
      let current;
      try {
        current = await check.locator.first().inputValue({ timeout: 1000 });
      } catch {
        continue;
      }
      if (check.clean(current) !== check.clean(check.expected)) {
        this.emit(
          "log",
          `${tag} Kolom ${check.name} berubah setelah upload foto. Mengisi ulang...`,
          "warn",
        );
        await check.refill();
      }
    }
  }
  // ---- Perilaku cepat & aman anti-deteksi ---------------------------------
  // Timing disesuaikan ke titik optimal: cepat untuk posting masif namun tetap
  // memicu event browser asli (mousemove, keypress, input, paste).

  async humanDelay(minMs = 150, maxMs = 350) {
    const ms = Math.round(minMs + Math.random() * (maxMs - minMs));
    await this.waitWithCancellation(ms);
  }

  // Gerakan mouse cepat ke elemen sebelum klik (cukup 2 step untuk trigger mousemove)
  async humanMouseMove(element) {
    try {
      const box = await element.boundingBox();
      if (!box) return;
      const targetX = box.x + box.width * (0.3 + Math.random() * 0.4);
      const targetY = box.y + box.height * (0.3 + Math.random() * 0.4);
      await this.page.mouse.move(targetX, targetY, { steps: 2 });
    } catch {
      // Element off-screen atau stale
    }
  }

  // Ketik cepat: untuk teks panjang (>60 karakter seperti deskripsi) gunakan
  // simulasi paste/insertText (perilaku wajar seller manusia yang copy-paste).
  // Untuk teks pendek (judul/harga), ketik cepat 10-25ms per karakter.
  async humanType(field, value) {
    await this.humanMouseMove(field);
    await field.click();
    await field.fill("");
    if (value.length > 60) {
      await new Promise((r) => setTimeout(r, 40 + Math.random() * 40));
      await this.page.keyboard.insertText(value);
      return;
    }
    for (const char of value) {
      this.throwIfCancelled();
      await field.type(char, { delay: 0 });
      await new Promise((r) => setTimeout(r, 10 + Math.random() * 18));
    }
  }

  // Scroll cepat ke elemen
  async humanScrollTo(element) {
    try {
      await element.evaluate((el) => {
        el.scrollIntoView({ behavior: "auto", block: "center" });
      });
      await new Promise((r) => setTimeout(r, 30 + Math.random() * 40));
    } catch {
      await element.scrollIntoViewIfNeeded().catch(() => {});
    }
  }

  // ---- Helper pengisian cepat -------------------------------------------
  // Prinsip: begitu elemen terdeteksi, langsung dipakai. Tidak ada jeda tetap;
  // batas waktu (timeout) hanya berlaku kalau elemennya memang tidak muncul.

  // Ulangi `getter` sampai mengembalikan nilai truthy, lalu langsung kembali.
  async pollUntil(getter, { timeout = 10000, interval = 50 } = {}) {
    const deadline = Date.now() + timeout;
    for (;;) {
      this.throwIfCancelled();
      const result = await getter().catch(() => null);
      if (result) return result;
      if (Date.now() >= deadline) return null;
      await new Promise((resolve) => setTimeout(resolve, interval));
    }
  }

  // Tunggu locator tampil (Playwright memantau tanpa jeda tetap).
  async waitForField(locator, timeout = 15000) {
    const field = locator.first();
    try {
      await field.waitFor({ state: "visible", timeout });
      return field;
    } catch {
      return null;
    }
  }

  // Isi field segera setelah muncul, lalu pastikan nilainya benar-benar masuk.
  async fillWhenReady(
    locator,
    value,
    { fieldName, tag = "", required = true, timeout, normalize } = {},
  ) {
    const field = await this.waitForField(
      locator,
      timeout ?? (required ? 20000 : 1500),
    );
    if (!field) {
      if (required)
        throw new Error(`Kolom ${fieldName} Marketplace tidak ditemukan.`);
      return false;
    }

    const clean =
      normalize ??
      ((text) =>
        String(text)
          .replace(/[\r\n\u200B-\u200D\uFEFF]/g, "")
          .trim());
    const expected = clean(value);

    for (let attempt = 1; attempt <= 3; attempt++) {
      this.throwIfCancelled();
      await this.humanScrollTo(field);
      // Ketik seperti manusia, bukan fill() instan yang bisa dideteksi
      await this.humanType(field, String(value));

      const ok = await this.pollUntil(
        async () => {
          try {
            return clean(await field.inputValue()) === expected;
          } catch {
            return true; // bukan input/textarea: tidak bisa diverifikasi
          }
        },
        { timeout: 800, interval: 40 },
      );
      if (ok) return true;
    }

    // Jangan hentikan batch hanya karena format tampilan berbeda; pengguna
    // tetap melihat formulir sebelum menerbitkan secara manual.
    this.emit(
      "log",
      `${tag} Nilai kolom ${fieldName} belum cocok setelah 3 percobaan. Periksa manual.`,
      "warn",
    );
    return true;
  }

  titleLocator() {
    return this.page.locator(
      SELECTORS.title,
    );
  }

  priceLocator() {
    return this.page.locator(
      SELECTORS.price,
    );
  }

  async fillTitle(title, tag) {
    if (!title) return;
    this.emit("log", `${tag} Mengisi judul: "${title}"`, "info");
    await this.fillWhenReady(this.titleLocator(), title, {
      fieldName: "judul",
      tag,
    });
  }

  async fillPrice(price, tag) {
    if (!price) return;
    this.emit("log", `${tag} Mengisi harga: Rp${price}`, "info");
    await this.fillWhenReady(this.priceLocator(), String(price), {
      fieldName: "harga",
      tag,
      // Facebook bisa menampilkan harga dengan pemisah ribuan.
      normalize: (text) => String(text).replace(/[^0-9]/g, ""),
    });
  }

  async selectCategory(categoryCode, tag) {
    const category = MARKETPLACE_CATEGORIES[categoryCode];
    if (!category)
      throw new Error("Kategori Marketplace yang dipilih tidak valid.");
    this.emit("log", `${tag} Memilih kategori: "${category.label}"`, "info");
    await this.selectMarketplaceChoice({
      controlSelector: SELECTORS.category,
      aliases: category.aliases,
      fieldName: "kategori",
      fieldLabels: UI_TEXT.categoryFieldLabels,
    });
  }

  async selectSubcategory(categoryCode, subcategoryCode, tag) {
    const category = MARKETPLACE_CATEGORIES[categoryCode];

    if (!category) {
      throw new Error(`Kategori utama "${categoryCode}" tidak dikenal.`);
    }

    const subcategory = category.subcategories?.[subcategoryCode];

    if (!subcategory) {
      throw new Error(
        `Subkategori "${subcategoryCode}" tidak valid untuk "${category.label}".`,
      );
    }

    this.emit(
      "log",
      `${tag} Mencari pilihan "${subcategory.label}" di Marketplace...`,
      "info",
    );

    // Langsung ambil opsi begitu daftar muncul (tanpa jeda tetap).
    const option = await this.pollUntil(
      () => this.findExactMarketplaceOption(subcategory.aliases),
      { timeout: 8000, interval: 50 },
    );

    if (!option) {
      throw new Error(
        `${tag} Pilihan "${subcategory.label}" tidak ditemukan. Bot dihentikan agar tidak salah memilih kategori.`,
      );
    }

    await this.humanScrollTo(option);
    await this.humanMouseMove(option);

    // Jangan pernah klik kandidat pertama secara otomatis.
    await option.click();

    // Lanjut begitu daftar menutup; batas 1,5 dtk kalau daftar tetap terlihat.
    await option.waitFor({ state: "hidden", timeout: 1500 }).catch(() => {});

    this.emit(
      "log",
      `${tag} Pilihan kategori berhasil: "${subcategory.label}".`,
      "success",
    );
  }

  async openCategoryPicker(tag) {
    this.emit("log", `${tag} Membuka daftar kategori Marketplace...`, "info");

    const control = await this.findMarketplaceFieldControl(
      SELECTORS.category,
      UI_TEXT.categoryFieldLabels,
    );

    if (!control) {
      throw new Error("Kolom kategori Marketplace tidak ditemukan.");
    }

    await this.humanScrollTo(control);
    await this.humanMouseMove(control);
    await control.click();
  }

  async findExactMarketplaceOption(aliases) {
    const normalizedAliases = aliases.map((value) =>
      value.normalize("NFKC").replace(/\s+/g, " ").trim().toLocaleLowerCase(),
    );

    const candidates = this.page.locator(SELECTORS.exactOptionRoles);
    const count = await candidates.count();

    for (let index = 0; index < count; index++) {
      const candidate = candidates.nth(index);

      if (!(await candidate.isVisible().catch(() => false))) {
        continue;
      }

      const rawText = await candidate.innerText().catch(() => "");

      const lines = rawText
        .split("\n")
        .map((line) =>
          line
            .normalize("NFKC")
            .replace(/\s+/g, " ")
            .trim()
            .toLocaleLowerCase(),
        )
        .filter(Boolean);

      if (!lines.length) {
        continue;
      }

      // Facebook sering menambahkan informasi seperti:
      // "Tersedia pengiriman"
      // pada baris kedua.
      //
      // Kita hanya mencocokkan nama kategori pada baris pertama.
      const mainLabel = lines[0];

      if (normalizedAliases.includes(mainLabel)) {
        return candidate;
      }
    }

    return null;
  }

  async selectCondition(conditionCode, tag) {
    if (!conditionCode) return;
    const condition = MARKETPLACE_CONDITIONS[conditionCode];
    if (!condition) throw new Error("Kondisi barang yang dipilih tidak valid.");
    this.emit("log", `${tag} Memilih kondisi: "${condition.label}"`, "info");
    await this.selectMarketplaceChoice({
      controlSelector: SELECTORS.condition,
      aliases: condition.aliases,
      fieldName: "kondisi barang",
      fieldLabels: UI_TEXT.conditionFieldLabels,
    });
  }

  async selectMarketplaceChoice({
    controlSelector,
    aliases,
    fieldName,
    fieldLabels,
  }) {
    const control = await this.findMarketplaceFieldControl(
      controlSelector,
      fieldLabels,
    );
    if (!control)
      throw new Error(`Kolom ${fieldName} Marketplace tidak ditemukan.`);

    await this.humanScrollTo(control);
    await this.humanMouseMove(control);
    await control.click();

    // Ambil opsi segera setelah terdeteksi.
    let option = await this.pollUntil(() => this.findOptionByAliases(aliases), {
      timeout: 1200,
    });
    if (!option) {
      const searchInput = await this.pollUntil(
        () =>
          this.findFirstVisible(
            this.page.locator(SELECTORS.optionSearch),
          ),
        { timeout: 500 },
      );
      if (searchInput) {
        await searchInput.fill(aliases[0]);
      } else {
        await this.page.keyboard.type(aliases[0]);
      }
      option = await this.pollUntil(() => this.findOptionByAliases(aliases), {
        timeout: 3000,
      });
    }

    if (!option)
      throw new Error(
        `Pilihan ${fieldName} tidak tersedia pada formulir Marketplace ini.`,
      );
    await option.click();
    await this.verifyMarketplaceChoice(control, aliases, fieldName);
  }

  async findMarketplaceFieldControl(
    controlSelector,
    fieldLabels,
    timeout = 15000,
  ) {
    const timeoutAt = Date.now() + timeout;
    const labelButtonSelector = fieldLabels
      .map((label) => marketplaceLabelButton(label))
      .join(", ");

    while (Date.now() < timeoutAt) {
      const directControl = await this.findFirstVisible(
        this.page.locator(controlSelector),
      );
      if (directControl) return directControl;

      const textControl = await this.findFirstVisible(
        this.page.locator(labelButtonSelector),
      );
      if (textControl) return textControl;

      for (const label of fieldLabels) {
        const labelledControl = await this.findFirstVisible(
          this.page.getByLabel(label, { exact: false }),
        );
        if (
          labelledControl &&
          !(await this.isToggleControl(labelledControl))
        ) {
          return labelledControl;
        }

        const labelNode = await this.findFirstVisible(
          this.page.getByText(label, { exact: true }),
        );
        if (!labelNode) continue;

        const fieldContainer = labelNode.locator(
          SELECTORS.fieldContainer,
        );
        const nestedControl = await this.findFirstVisible(
          fieldContainer.locator(SELECTORS.fieldNestedControl),
        );
        if (nestedControl && !(await this.isToggleControl(nestedControl))) {
          return nestedControl;
        }

        const parentControl = await this.findFirstVisible(
          labelNode.locator(
            SELECTORS.fieldParentControl,
          ),
        );
        if (parentControl) return parentControl;

        const nearbyControl = await this.findFirstVisible(
          labelNode.locator(
            SELECTORS.fieldNearbyControl,
          ),
        );
        if (nearbyControl) return nearbyControl;
      }

      await this.waitWithCancellation(100);
    }
    return null;
  }

  async verifyMarketplaceChoice(control, aliases, fieldName) {
    const readValue = async () =>
      (await control.innerText().catch(() => "")).trim().toLocaleLowerCase();
    const matches = (text) =>
      aliases.some((alias) => text.includes(alias.toLocaleLowerCase()));

    // Selesai begitu tampilan field berubah; tidak menunggu jeda tetap.
    const selected = await this.pollUntil(
      async () => (matches(await readValue()) ? true : null),
      { timeout: 3000, interval: 50 },
    );
    if (selected) return;

    if (!(await readValue())) return;
    throw new Error(
      `Nilai ${fieldName} tidak berubah setelah dipilih. Coba buka ulang formulir Marketplace.`,
    );
  }

  async findOptionByAliases(aliases) {
    for (const alias of aliases) {
      const roleOption = await this.findFirstVisible(
        this.page.getByRole("option", { name: alias, exact: false }),
      );
      if (roleOption) return roleOption;

      const menuChoice = await this.findFirstVisible(
        this.page
          .locator(SELECTORS.optionChoice)
          .filter({ hasText: alias }),
      );
      if (menuChoice) return menuChoice;
    }
    return null;
  }

  async findFirstVisible(locator) {
    const count = await locator.count();
    for (let index = 0; index < count; index++) {
      const candidate = locator.nth(index);
      if (await candidate.isVisible().catch(() => false)) return candidate;
    }
    return null;
  }

  async fillSku(sku, tag) {
    if (!sku) return;
    this.emit("log", `${tag} Mengisi SKU: "${sku}"`, "info");
    await this.fillWhenReady(
      this.page.locator(SELECTORS.sku),
      sku,
      { fieldName: "SKU", tag, required: false, timeout: 1500 },
    );
  }

  async skipAiLabel(tag) {
    let node = null;
    let checkbox = await this.findFirstVisible(
      this.page.locator(SELECTORS.aiLabelSwitch),
    );
    if (!checkbox) {
      for (const text of UI_TEXT.aiLabelTexts) {
        node = await this.findFirstVisible(
          this.page.getByText(text, { exact: false }),
        );
        if (!node) continue;
        const container = node.locator(SELECTORS.checkboxContainer);
        checkbox =
          (await this.findFirstVisible(
            container.locator(SELECTORS.checkbox),
          )) ||
          (await this.findFirstVisible(
            container.locator(SELECTORS.aiLabelSwitch),
          ));
        if (checkbox) break;
      }
    }
    if (!checkbox) return;

    const readChecked = async () =>
      (await (checkbox.isChecked
        ? checkbox.isChecked().catch(() => false)
        : false)) ||
      (await (checkbox.getAttribute
        ? checkbox.getAttribute("aria-checked").catch(() => "")
        : "")) === "true";

    // Jangan pernah mengeklik switch saat kondisinya sudah tidak aktif; klik
    // hanya untuk mematikan kalau pengguna/Facebook sempat menyalakannya.
    if (!(await readChecked())) return;

    await checkbox
      .click()
      .catch(async () => (node?.click ? node.click().catch(() => {}) : null));
    if (await readChecked()) {
      await (node?.click ? node.click().catch(() => {}) : null);
    }
    this.emit("log", `${tag} Opsi label AI dimatikan.`, "info");
  }

  // Bagian SKU, label produk, dan merek baru dirender setelah tautan
  // "Detail selengkapnya" dibuka. Jangan klik lagi kalau sudah terbuka.
  async expandMoreDetails(tag) {
    const labelField = await this.findFirstVisible(
      this.page.locator(SELECTORS.label),
    );
    if (labelField) return true;

    const toggle = await this.findFirstVisible(
      this.page.locator(SELECTORS.moreDetailsButton),
    );
    if (!toggle) return false;

    this.emit("log", `${tag} Membuka bagian Detail selengkapnya.`, "info");
    await this.humanScrollTo(toggle);
    await this.humanMouseMove(toggle);
    await toggle.click();
    const opened = await this.pollUntil(
      async () =>
        (await this.findFirstVisible(this.page.locator(SELECTORS.label)))
          ? true
          : null,
      { timeout: 2500, interval: 50 },
    );
    if (!opened) {
      this.emit(
        "log",
        `${tag} Bagian Detail selengkapnya belum menampilkan kolom label. Lanjutkan pemeriksaan formulir.`,
        "warn",
      );
    }
    return Boolean(opened);
  }

  async fillLabel(label, tag) {
    await this.expandMoreDetails(tag);
    await this.skipAiLabel(tag);
    await this.fillMarketplaceTextField(label, tag, {
      fieldName: "label",
      selectors: SELECTORS.label,
      fieldLabels: UI_TEXT.labelFieldLabels,
      commitWithEnter: true,
    });
  }

  async fillBrand(brand, tag) {
    await this.fillMarketplaceTextField(brand, tag, {
      fieldName: "merek",
      selectors: SELECTORS.brand,
      fieldLabels: UI_TEXT.brandFieldLabels,
    });
  }

  async fillMarketplaceTextField(
    value,
    tag,
    { fieldName, selectors, fieldLabels, commitWithEnter = false },
  ) {
    if (!value) return;
    this.emit("log", `${tag} Mengisi ${fieldName}: "${value}"`, "info");

    let input = await this.findFirstVisible(this.page.locator(selectors));
    if (input && (await this.isToggleControl(input))) {
      this.emit(
        "log",
        `${tag} Kolom ${fieldName} menunjuk kontrol toggle, bukan kolom teks. Dilewati agar opsi lain tidak berubah.`,
        "warn",
      );
      return;
    }
    let openedControl = null;
    if (!input) {
      const control = await this.findMarketplaceFieldControl(
        selectors,
        fieldLabels,
        4000,
      );
      if (!control) {
        this.emit(
          "log",
          `${tag} Kolom ${fieldName} tidak tersedia pada kategori ini. Lewati isian dan lanjutkan ke formulir.`,
          "warn",
        );
        return;
      }
      if (await this.isToggleControl(control)) {
        this.emit(
          "log",
          `${tag} Kontrol ${fieldName} adalah toggle, bukan kolom teks. Dilewati agar opsi lain tidak berubah.`,
          "warn",
        );
        return;
      }
      openedControl = control;
      await this.humanScrollTo(control);
      await this.humanMouseMove(control);
      await control.click();
      const controlTagName = await control
        .evaluate((element) => element.tagName.toLowerCase())
        .catch(() => "");
      const controlIsEditable =
        (await control.getAttribute("contenteditable").catch(() => null)) ===
        "true";
      input =
        ["input", "textarea"].includes(controlTagName) || controlIsEditable
          ? control
          : await this.findFirstVisible(
              control.locator(SELECTORS.editableControl),
            );
      if (!input) {
        input = await this.findFirstVisible(
          this.page.locator(SELECTORS.dialogEditable),
        );
      }
    }

    try {
      if (input) {
        if (await this.isToggleControl(input)) {
          throw new Error("kontrol toggle bukan kolom teks");
        }
        await this.setMarketplaceText(input, value);
      } else if (openedControl) {
        // Beberapa versi Marketplace membuka daftar pilihan tanpa input pencarian.
        // Ketik langsung ke daftar tersebut agar penyaring bawaan Facebook tetap bekerja.
        await this.page.keyboard.type(value);
      } else {
        this.emit(
          "log",
          `${tag} Kolom ${fieldName} tidak dapat dibuka pada formulir ini. Lewati isian dan lanjutkan ke formulir.`,
          "warn",
        );
        return;
      }

      if (commitWithEnter) {
        // Kolom Label Marketplace menyimpan teks sebagai chip hanya setelah
        // Enter ditekan; tanpa itu teks dibuang saat fokus berpindah.
        await this.page.keyboard.press("Enter");
        this.emit(
          "log",
          `${tag} Kolom ${fieldName} dikonfirmasi dengan Enter: "${value}".`,
          "info",
        );
        return;
      }

      const option = await this.findOptionByAliases([value]);
      if (option) {
        await option.click();
      }
    } catch (error) {
      this.emit(
        "log",
        `${tag} Gagal mengisi ${fieldName}: ${error.message}. Lewati isian dan lanjutkan ke formulir.`,
        "warn",
      );
    }
  }

  async isToggleControl(locator) {
    if (!locator) return false;
    const tagName =
      typeof locator.evaluate === "function"
        ? await locator
            .evaluate((element) => element.tagName.toLowerCase())
            .catch(() => "")
        : "";
    const getAttribute = async (name) =>
      typeof locator.getAttribute === "function"
        ? await locator.getAttribute(name).catch(() => null)
        : null;
    const type = String((await getAttribute("type")) || "").toLowerCase();
    const role = String((await getAttribute("role")) || "").toLowerCase();
    return (
      (tagName === "input" && ["checkbox", "radio"].includes(type)) ||
      ["checkbox", "switch", "radio"].includes(role)
    );
  }

  async setMarketplaceText(field, value) {
    await this.humanScrollTo(field);
    const isEditable =
      (await field.getAttribute("contenteditable").catch(() => null)) ===
      "true";
    if (isEditable) {
      await this.humanMouseMove(field);
      await field.click();
      await this.page.keyboard.press("Control+A");
      if (value.length > 60) {
        await new Promise((r) => setTimeout(r, 40 + Math.random() * 40));
        await this.page.keyboard.insertText(value);
        return;
      }
      for (const char of value) {
        await this.page.keyboard.type(char, { delay: 0 });
        await new Promise((r) => setTimeout(r, 10 + Math.random() * 18));
      }
      return;
    }
    await this.humanMouseMove(field);
    await field.click();
    await field.fill("");
    if (value.length > 60) {
      await new Promise((r) => setTimeout(r, 40 + Math.random() * 40));
      await this.page.keyboard.insertText(value);
      return;
    }
    for (const char of value) {
      await field.type(char, { delay: 0 });
      await new Promise((r) => setTimeout(r, 10 + Math.random() * 18));
    }
  }

  async fillDescription(description, tag) {
    if (!description) return;
    this.emit("log", `${tag} Mengisi deskripsi...`, "info");
    // Selector spesifik atau textarea apa pun (fallback lama), mana yang
    // muncul lebih dulu langsung dipakai.
    await this.fillWhenReady(
      this.page.locator(SELECTORS.description),
      description,
      { fieldName: "deskripsi", tag, required: false, timeout: 3000 },
    );
  }

  getRememberedLocationLabel(target) {
    try {
      return this.locations?.getVerifiedLabel?.(target) || "";
    } catch {
      return "";
    }
  }

  rememberLocationVerification(target, label, tag = "") {
    if (!this.locations?.rememberVerifiedLabel) return null;
    const prefix = tag ? `${tag} ` : "";
    try {
      const saved = this.locations.rememberVerifiedLabel(target, label);
      this.emit(
        "log",
        `${prefix}Verifikasi lokasi disimpan ke database: "${target.value}" → "${saved.verifiedLabel}".`,
        "success",
      );
      return saved;
    } catch (error) {
      this.emit(
        "log",
        `${prefix}Verifikasi lokasi tidak dapat disimpan ke database: ${error.message}`,
        "warn",
      );
      return null;
    }
  }

  async typeLocation(location, tag, target = null) {
    const locationTarget = {
      value: String(target?.value ?? location ?? "").trim(),
      kind: target?.kind === "postal_code" ? "postal_code" : "location",
      city: String(target?.city ?? "").trim(),
    };
    if (!locationTarget.value) {
      return {
        status: "skipped",
        reason: "NO_TARGET",
        message: "Lokasi target kosong.",
        tier: null,
        label: null,
        candidateCount: 0,
      };
    }

    // The text typed into Facebook is the exact SQL value. Priority words are
    // only used to pick a suggestion and are never typed (PRD 5.1).
    this.emit(
      "log",
      `${tag} Mengetik lokasi dari database: "${locationTarget.value}"`,
      "info",
    );
    let field = await this.findFirstVisible(
      this.page.locator(SELECTORS.locationInput),
    );
    if (!field) {
      const control = await this.findMarketplaceFieldControl(
        SELECTORS.locationInput,
        UI_TEXT.locationFieldLabels,
      );
      if (control) {
        const tagName = await control
          .evaluate((element) => element.tagName.toLowerCase())
          .catch(() => "");
        field =
          tagName === "input"
            ? control
            : await this.findFirstVisible(control.locator(SELECTORS.locationInput));
      }
    }
    if (!field) {
      const error = new Error("Kolom lokasi Marketplace tidak ditemukan.");
      error.code = "LOCATION_FIELD_MISSING";
      throw error;
    }

    await this.setMarketplaceText(field, locationTarget.value);
    const rememberedLabel = this.getRememberedLocationLabel(locationTarget);
    const normalizedRemembered = normalizeLocationText(rememberedLabel);
    if (rememberedLabel) {
      this.emit(
        "log",
        `${tag} Verifikasi tersimpan untuk lokasi ini: "${rememberedLabel}".`,
        "info",
      );
    }

    let lastDecision = null;
    const ranked = await this.pollUntil(
      async () => {
        const suggestions = await this.collectLocationSuggestions();
        const decision = rankSuggestions(
          suggestions.map((suggestion) => suggestion.text),
          locationTarget,
          this.locationPriorities,
        );
        if (decision.candidateCount > 0) {
          lastDecision = { decision, suggestions };
        }

        if (normalizedRemembered) {
          const rememberedIndex = suggestions.findIndex(
            (suggestion) =>
              normalizeLocationText(suggestion.text) === normalizedRemembered,
          );
          if (rememberedIndex !== -1) {
            return {
              decision: {
                ...decision,
                status: "selected",
                index: rememberedIndex,
                text: suggestions[rememberedIndex].text,
                reason: null,
                remembered: true,
              },
              suggestions,
              remembered: true,
            };
          }
          // Wait for the verified label before falling back to automatic
          // ranking. A stale verification falls back after the timeout.
          return null;
        }

        // Keep waiting while suggestions are irrelevant; Facebook often
        // streams the dropdown in several batches.
        return decision.status === "selected"
          ? { decision, suggestions }
          : null;
      },
      { timeout: 12000, interval: 150 },
    );
    const picked = ranked || lastDecision;

    if (!picked) {
      const message = "Dropdown lokasi tidak menampilkan saran.";
      this.emit("log", `${tag} ${message}`, "warn");
      return this.waitForManualLocation(
        field,
        locationTarget,
        {
          reason: "NO_SUGGESTIONS",
          suggestions: [],
          candidateCount: 0,
          message,
        },
        tag,
      );
    }

    const { decision, suggestions } = picked;
    if (decision.remembered) {
      this.emit(
        "log",
        `${tag} Memakai verifikasi lokasi tersimpan: "${decision.text}".`,
        "info",
      );
    }
    this.emit(
      "log",
      `${tag} ${decision.candidateCount} saran lokasi, ${decision.relevantCount ?? 0} relevan, tier terpilih: ${decision.tier ?? "-"}.`,
      "info",
    );
    if (decision.status !== "selected") {
      const message =
        decision.reason === "AMBIGUOUS_SUGGESTION"
          ? "Beberapa saran lokasi sama kuat; bot tidak memilih otomatis."
          : decision.reason === "NO_QUALIFIED_SUGGESTION"
            ? "Tidak ada saran yang lolos gerbang relevansi dan tier."
            : "Tidak ada saran lokasi.";
      this.emit("log", `${tag} ${message}`, "warn");
      return this.waitForManualLocation(
        field,
        locationTarget,
        {
          reason: decision.reason,
          suggestions: suggestions.map((suggestion) => suggestion.text),
          candidateCount: decision.candidateCount,
          message,
        },
        tag,
      );
    }

    const option = suggestions[decision.index];
    const selectedText = option.text || locationTarget.value;
    await this.humanScrollTo(option.locator);
    await this.humanMouseMove(option.locator);
    await option.locator.click();
    await this.humanDelay(250, 500);

    const shownValue = await field.inputValue().catch(() => "");
    if (
      normalizeLocationText(shownValue) !== normalizeLocationText(selectedText)
    ) {
      this.emit(
        "log",
        `${tag} Isi kolom lokasi "${shownValue}" tidak cocok dengan saran "${selectedText}"; lokasi dilewati.`,
        "warn",
      );
      return {
        status: "skipped",
        reason: "LOCATION_VERIFY_FAILED",
        message: `Isi kolom lokasi "${shownValue}" tidak cocok dengan saran "${selectedText}".`,
        tier: null,
        label: selectedText,
        candidateCount: decision.candidateCount,
      };
    }

    // PRD 5.3 step 7: verify the chosen label still passes relevance + tier.
    const verification = verifySelectedLabel(
      selectedText,
      locationTarget,
      this.locationPriorities,
    );
    if (!verification.ok && !decision.remembered) {
      this.emit(
        "log",
        `${tag} Verifikasi lokasi gagal untuk "${selectedText}"; lokasi dilewati.`,
        "warn",
      );
      return {
        status: "skipped",
        reason: "LOCATION_VERIFY_FAILED",
        message: `Label lokasi "${selectedText}" tidak lolos verifikasi.`,
        tier: null,
        label: selectedText,
        candidateCount: decision.candidateCount,
      };
    }

    this.emit(
      "log",
      decision.remembered
        ? `${tag} Verifikasi lokasi dipakai ulang: "${selectedText}".`
        : `${tag} Saran lokasi dipilih (Tier ${decision.tier}): "${selectedText}".`,
      "success",
    );
    return {
      status: "selected",
      label: selectedText,
      shownLabel: selectedText,
      tier: verification.tier ?? decision.tier ?? null,
      candidateCount: decision.candidateCount,
      remembered: Boolean(decision.remembered),
    };
  }

  async waitForManualLocation(
    field,
    target,
    { reason, suggestions = [], candidateCount = 0, message = "" } = {},
    tag,
  ) {
    const suggestionTexts = suggestions
      .map((entry) => (typeof entry === "string" ? entry : entry?.text))
      .filter(Boolean);
    const context = {
      runId: this.currentRunItem?.runId ?? null,
      itemId: this.currentRunItem?.itemId ?? null,
      position: this.currentRunItem?.position ?? null,
      target: { ...target },
      reason,
      message,
      suggestions: suggestionTexts,
      candidateCount,
    };

    this.emit(
      "log",
      `${tag} ALARM: ${message} Pilih lokasi yang benar secara manual di jendela Chromium.`,
      "warn",
    );
    this.emit("location_manual_required", context);

    const typedStart = normalizeLocationText(target.value);
    const observedLabels = new Set(suggestionTexts.map(normalizeLocationText));
    let sawOpenDropdown = suggestionTexts.length > 0;

    for (;;) {
      this.throwIfCancelled();
      if (this.browser && !this.browserIsAlive()) {
        const error = new Error(
          "Browser Chromium ditutup saat menunggu pilihan lokasi manual.",
        );
        error.code = "BROWSER_CLOSED";
        throw error;
      }
      if (this.page?.isClosed?.()) {
        const error = new Error(
          "Tab Marketplace ditutup saat menunggu pilihan lokasi manual.",
        );
        error.code = "BROWSER_CLOSED";
        throw error;
      }

      const shownRaw = await field.inputValue().catch(() => "");
      const shown = String(shownRaw ?? "").trim();
      const normalizedShown = normalizeLocationText(shown);
      if (normalizedShown) {
        const visible = await this.collectLocationSuggestions().catch(() => []);
        if (visible.length > 0) {
          sawOpenDropdown = true;
          for (const item of visible) {
            const normalized = normalizeLocationText(item?.text ?? "");
            if (normalized) observedLabels.add(normalized);
          }
        }
        const dropdownClosed = visible.length === 0;
        const changed = normalizedShown !== typedStart;
        const matchesObserved = observedLabels.has(normalizedShown);
        if (
          (changed && (dropdownClosed || matchesObserved)) ||
          (!changed && matchesObserved && sawOpenDropdown && dropdownClosed)
        ) {
          const result = {
            status: "selected",
            label: shown,
            shownLabel: shown,
            tier: verifySelectedLabel(
              shown,
              target,
              this.locationPriorities,
            ).tier,
            candidateCount,
            manual: true,
          };
          // Remember what the user verified so the same target can be
          // selected automatically on the next run.
          this.rememberLocationVerification(target, shown, tag);
          this.emit("location_manual_resolved", {
            ...context,
            label: shown,
            manual: true,
          });
          this.emit(
            "log",
            `${tag} Lokasi dipilih manual: "${shown}".`,
            "success",
          );
          return result;
        }
      }

      await this.waitWithCancellation(250);
    }
  }

  async collectLocationSuggestions() {
    const candidates = this.page.locator(SELECTORS.locationSuggestion);
    const count = await candidates.count();
    const suggestions = [];
    for (let index = 0; index < count; index++) {
      const candidate = candidates.nth(index);
      if (!(await candidate.isVisible().catch(() => false))) continue;
      const text = (await candidate.innerText().catch(() => ""))
        .trim()
        .split("\n")[0]
        .trim();
      if (!text) continue;
      suggestions.push({ locator: candidate, text });
    }
    return suggestions;
  }
}
