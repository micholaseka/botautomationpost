import fs from "fs/promises";
import path from "path";
import { BrowserSession } from "./browser-session.js";
import {
  buildPostingPlan,
  clampMaxPosts,
  parsePriceInput,
  parseSpintax,
  randomInt,
} from "./listing-utils.js";
import {
  MARKETPLACE_CATEGORIES,
  MARKETPLACE_CONDITIONS,
} from "./marketplace-fields.js";

const MAX_PHOTO_BYTES = 20 * 1024 * 1024;
const PHOTO_EXTENSIONS = new Set([".jpg", ".jpeg", ".png", ".webp"]);

function photoSignatureMatches(extension, bytes) {
  if (extension === ".jpg" || extension === ".jpeg") {
    return (
      bytes.length >= 3 &&
      bytes[0] === 0xff &&
      bytes[1] === 0xd8 &&
      bytes[2] === 0xff
    );
  }
  if (extension === ".png") {
    return bytes
      .subarray(0, 8)
      .equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  }
  if (extension === ".webp") {
    return (
      bytes.length >= 12 &&
      bytes.subarray(0, 4).toString() === "RIFF" &&
      bytes.subarray(8, 12).toString() === "WEBP"
    );
  }
  return false;
}

export class RunController extends BrowserSession {
  serializeRunItem(row) {
    return {
      id: row.id,
      runId: row.run_id,
      position: row.position,
      targetValue: row.target_value,
      targetKind: row.target_kind,
      city: row.city,
      status: row.status,
      attempts: row.attempts,
      selectedTier: row.selected_tier,
      selectedLabel: row.selected_label,
      errorCode: row.error_code,
      message: row.message,
      startedAt: row.started_at,
      finishedAt: row.finished_at,
    };
  }

  currentRunCounts() {
    const runId = this.currentRunItem?.runId;
    if (!runId || !this.ledger) return null;
    return this.ledger.summary(runId)?.counts ?? null;
  }

  emitRunUpdate(status, extra = {}) {
    const item = this.currentRunItem;
    if (!item) return;
    const row = item.itemId
      ? this.ledger?.listItems(item.runId)?.find((candidate) => candidate.id === item.itemId)
      : null;
    this.emit("run_update", {
      runId: item.runId,
      total: item.total,
      item: row
        ? this.serializeRunItem(row)
        : {
            id: item.itemId,
            runId: item.runId,
            position: item.position,
            targetValue: item.targetValue,
            targetKind: item.targetKind,
            city: item.city,
            status,
            attempts: item.attempts ?? 1,
            ...extra,
          },
      counts: this.currentRunCounts(),
    });
  }

  updateRunStage(status) {
    const item = this.currentRunItem;
    if (!item) return;
    if (item.itemId) this.ledger?.updateItem(item.itemId, { status });
    this.emitRunUpdate(status);
    this.emit("status", {
      state: "busy",
      text: `${status} · ${item.position}/${item.total}`,
    });
  }

  async captureFailureScreenshot(tag) {
    if (!this.page || this.page.isClosed()) return null;
    try {
      const buffer = await this.page.screenshot({
        type: "jpeg",
        quality: 60,
        fullPage: false,
      });
      const dataUrl = `data:image/jpeg;base64,${buffer.toString("base64")}`;
      this.emit("screenshot", { tag, dataUrl });
      return dataUrl;
    } catch {
      return null;
    }
  }

  finalizeRunItem(outcome) {
    const item = this.currentRunItem;
    if (!item) return;
    if (item.itemId) {
      this.ledger?.finishItem(item.itemId, {
        status: outcome.status,
        selectedTier: outcome.tier ?? null,
        selectedLabel: outcome.label ?? null,
        errorCode: outcome.errorCode ?? null,
        message: outcome.message ?? null,
      });
    }
    this.emitRunUpdate(outcome.status, {
      selectedTier: outcome.tier ?? null,
      selectedLabel: outcome.label ?? null,
      errorCode: outcome.errorCode ?? null,
      message: outcome.message ?? null,
    });
    // The item is final. Clear it so a later pause/auth error cannot
    // overwrite its stored status.
    this.currentRunItem = null;
  }

  async postBatch(payload) {
    if (this.running) {
      throw new Error(
        "Proses posting sedang berjalan. Mohon tunggu hingga selesai.",
      );
    }

    const listing = await this.validatePayload(payload);
    const isLoggedIn = await this.checkLoginStatus();
    if (!isLoggedIn) {
      throw new Error(
        "Belum terdeteksi login. Silakan login manual ke Facebook terlebih dahulu.",
      );
    }

    const {
      photoPaths,
      locationTargets,
      title,
      price,
      sku,
      label,
      brand,
      category,
      subcategory,
      condition,
      description,
      loops,
      maxPosts,
    } = listing;
    const resumeRunId = Number.parseInt(payload?.resumeRunId, 10) || null;

    let runId = resumeRunId;
    let plan;
    let planned;
    let capped = false;
    let limit = maxPosts;

    if (runId) {
      if (!this.ledger) {
        throw new Error("Ledger run tidak tersedia; run tidak dapat dilanjutkan.");
      }
      const resumeRun = this.ledger.getRun(runId);
      if (!resumeRun) throw new Error("Run yang ingin dilanjutkan tidak ditemukan.");
      if (resumeRun.status !== "RUNNING") {
        throw new Error("Run tersebut sudah selesai dan tidak dapat dilanjutkan.");
      }
      // AC-R1: an item stuck in PUBLISHING may already have been published
      // before the crash. Never re-run it; record UNCONFIRMED for a manual
      // listing check instead.
      const rows = this.ledger.listItems(runId);
      for (const row of rows) {
        if (row.status !== "PUBLISHING") continue;
        this.ledger.finishItem(row.id, {
          status: "UNCONFIRMED",
          errorCode: "CRASH_DURING_PUBLISH",
          message:
            "Aplikasi berhenti saat menerbitkan. Periksa daftar listing akun sebelum mengulang.",
        });
        this.emit(
          "log",
          `Item #${row.position} ("${row.target_value}") ditandai UNCONFIRMED karena run terhenti saat publish.`,
          "warn",
        );
      }
      const pendingStatuses = new Set(["QUEUED", "FILLING", "LOCATING"]);
      plan = rows
        .filter((row) => pendingStatuses.has(row.status))
        .map((row) => ({
          value: row.target_value,
          kind: row.target_kind,
          city: row.city,
          loop: 1,
          itemId: row.id,
          position: row.position,
        }));
      planned = plan.length;
      limit = resumeRun.total_planned;
      if (!plan.length) {
        this.ledger.finishRun(runId, "COMPLETED");
        const summary = this.ledger.summary(runId);
        this.emit("log", "Tidak ada item tertunda pada run ini.", "info");
        this.emit("complete", { runId, summary });
        return { cancelled: false, runId, summary };
      }
      if (!photoPaths.length) {
        throw new Error("Minimal sertakan 1 foto produk untuk melanjutkan run.");
      }
    } else {
      const built = buildPostingPlan(locationTargets, loops, maxPosts);
      plan = built.plan;
      planned = built.planned;
      capped = built.capped;
      limit = built.limit;
      if (!plan.length) throw new Error("Tidak ada posting yang dapat dijalankan.");
      if (photoPaths.length < plan.length) {
        throw new Error(
          `Butuh minimal ${plan.length} foto (1 foto per posting), baru ada ${photoPaths.length}. Tambah foto atau kurangi jumlah posting.`,
        );
      }
    }

    this.running = true;
    this.stopRequested = false;
    this.pauseRequested = false;

    if (!runId && this.ledger) {
      runId = this.ledger.createRun({
        totalPlanned: plan.length,
        listing: {
          photos: photoPaths,
          title,
          price,
          sku,
          label,
          brand,
          category,
          subcategory,
          condition,
          description,
          loops,
          maxPosts: limit,
          locationTargets,
          locations: locationTargets.map((target) => target.value),
        },
      });
    }

    const workItems = plan.map((target, index) => {
      const position = target.position ?? index + 1;
      const itemId =
        target.itemId ??
        (this.ledger && runId
          ? this.ledger.addItem(runId, {
              position,
              targetValue: target.value,
              targetKind: target.kind,
              city: target.city,
            })
          : null);
      return { ...target, position, itemId };
    });
    const totalPostings = workItems.length;
    const runTotal = this.ledger && runId
      ? this.ledger.getRun(runId)?.total_planned ?? totalPostings
      : totalPostings;

    this.emit("log", "--- MEMULAI BATCH POSTING ---", "info");
    if (resumeRunId) {
      this.emit("log", `Melanjutkan run #${runId}: ${totalPostings} item tertunda.`, "info");
    } else {
      this.emit(
        "log",
        `Foto: ${photoPaths.length} file, Lokasi: ${locationTargets.length}, Total formulir: ${totalPostings}`,
        "info",
      );
      if (capped) {
        this.emit(
          "log",
          `Rencana ${planned} posting dibatasi menjadi ${totalPostings} sesuai batas per run.`,
          "warn",
        );
      }
    }
    this.emit("run_started", {
      runId,
      total: totalPostings,
      planned,
      capped,
      limit,
      resume: Boolean(resumeRunId),
    });

    try {
      let consecutiveFailures = 0;

      for (let index = 0; index < workItems.length; index++) {
        this.throwIfCancelled();
        if (index > 0 && !(await this.checkLoginStatus())) {
          const error = new Error(
            "Sesi login Facebook tidak aktif. Batch dijeda sebelum posting berikutnya.",
          );
          error.code = "AUTH_REQUIRED";
          throw error;
        }
        const work = workItems[index];
        const tag = `[Formulir ${index + 1}/${totalPostings} | Lokasi: "${work.value}"]`;
        const photoIndex = (work.position - 1) % photoPaths.length;
        const photoForThisPost = [photoPaths[photoIndex]];

        const dynamicTitle = parseSpintax(title);
        const dynamicDescription = parseSpintax(description);
        const dynamicSku = sku ? parseSpintax(sku) : "";
        const dynamicLabel = label ? parseSpintax(label) : "";

        this.emit(
          "log",
          `${tag} Menggunakan foto ke-${photoIndex + 1} dari ${photoPaths.length}.`,
          "info",
        );
        if (dynamicTitle !== title) {
          this.emit("log", `${tag} Variasi judul: "${dynamicTitle}"`, "info");
        }

        this.currentRunItem = {
          runId,
          itemId: work.itemId,
          position: work.position,
          total: runTotal,
          targetValue: work.value,
          targetKind: work.kind,
          city: work.city,
          attempts: 0,
        };
        if (work.itemId) this.ledger?.startItem(work.itemId, { status: "FILLING" });
        this.updateRunStage("FILLING");

        const item = {
          photos: photoForThisPost,
          title: dynamicTitle,
          price,
          sku: dynamicSku,
          label: dynamicLabel,
          brand,
          category,
          subcategory,
          condition,
          description: dynamicDescription,
          expectedLocation: work.value,
          locationTarget: {
            value: work.value,
            kind: work.kind,
            city: work.city,
          },
        };

        let outcome = null;
        let attempts = 0;
        let listingCheckUsed = false;
        while (!outcome) {
          attempts++;
          this.currentRunItem.attempts = attempts;
          if (work.itemId) this.ledger?.updateItem(work.itemId, { attempts });
          this.publishAttempted = false;
          try {
            outcome = await this.executeSinglePost(item, tag);
          } catch (err) {
            if (
              err.code === "BATCH_CANCELLED" ||
              err.code === "AUTH_REQUIRED" ||
              err.code === "BROWSER_CLOSED" ||
              this.browserClosedByUser ||
              this.browserDisconnectedUnexpectedly ||
              this.stopRequested
            ) {
              throw err;
            }
            if (this.publishAttempted) {
              // Publish was clicked, so a crash may have left a live listing.
              // Never retry blindly; the evidence rule in PRD 7.2 requires
              // checking the account listings first.
              outcome = {
                status: "UNCONFIRMED",
                errorCode: "CRASH_DURING_PUBLISH",
                message: err.message,
              };
            } else if (attempts < 3) {
              this.emit(
                "log",
                `${tag} Percobaan ${attempts} gagal: ${err.message}. Mencoba ulang...`,
                "warn",
              );
              await this.waitWithCancellation(2000);
              continue;
            } else {
              await this.captureFailureScreenshot(tag);
              outcome = {
                status: "FAILED",
                errorCode: err.code || "FORM_ERROR",
                message: err.message,
              };
            }
          }

          // PRD 7.2: an unconfirmed publish may only be retried after the
          // account listings prove the item is absent. At most one retry.
          if (outcome?.status === "UNCONFIRMED" && !listingCheckUsed) {
            listingCheckUsed = true;
            const check = await this.lookupListingOnAccount(item.title, tag);
            if (check === "found") {
              outcome = {
                status: "PUBLISHED",
                evidence: "listings",
                message: "Listing ditemukan di halaman listing akun.",
              };
            } else if (check === "absent") {
              this.emit(
                "log",
                `${tag} Listing tidak ditemukan di akun; mengulang posting sekali.`,
                "warn",
              );
              await this.waitWithCancellation(3000);
              outcome = null;
            } else {
              this.emit(
                "log",
                `${tag} Halaman listing tidak dapat dipastikan; item tidak diulang.`,
                "warn",
              );
            }
          }
        }

        this.throwIfCancelled();
        this.finalizeRunItem(outcome);

        if (outcome.status === "PUBLISHED") {
          consecutiveFailures = 0;
          this.emit("log", `${tag} Penerbitan berhasil terkonfirmasi.`, "success");
        } else if (outcome.status === "SKIPPED") {
          consecutiveFailures = 0;
          this.emit(
            "log",
            `${tag} Dilewati (${outcome.errorCode}): ${outcome.message || "lokasi tidak memenuhi syarat."}`,
            "warn",
          );
        } else if (outcome.status === "UNCONFIRMED") {
          consecutiveFailures = 0;
          this.emit(
            "log",
            `${tag} Penerbitan belum terkonfirmasi; item dicatat UNCONFIRMED. Periksa daftar listing sebelum mengulang.`,
            "warn",
          );
          await this.captureFailureScreenshot(tag);
        } else {
          consecutiveFailures++;
          this.emit(
            "log",
            `${tag} Gagal (${outcome.errorCode}): ${outcome.message}`,
            "error",
          );
        }

        if (this.pauseRequested) {
          this.pauseRequested = false;
          const pausedSummary = this.ledger?.summary(runId) ?? null;
          this.emit(
            "log",
            "Batch dijeda oleh pengguna. Item berikutnya tetap di antrean; tekan Lanjutkan run untuk melanjutkan.",
            "warn",
          );
          this.emit("status", {
            state: "active",
            text: "Sudah Login (Siap Posting)",
          });
          this.emit("batch_paused", {
            runId,
            reason: "USER_PAUSE",
            message: "Batch dijeda oleh pengguna.",
            summary: pausedSummary,
          });
          return { cancelled: false, paused: true, runId, summary: pausedSummary };
        }

        if (consecutiveFailures >= 3) {
          const error = new Error(
            "Terlalu banyak kegagalan beruntun. Kemungkinan UI Facebook berubah; batch dihentikan.",
          );
          error.code = "UI_CHANGED";
          throw error;
        }

        if (index < workItems.length - 1) {
          const cooldownSeconds = randomInt(15, 30);
          this.emit(
            "log",
            `Menunggu ${cooldownSeconds} detik sebelum formulir berikutnya...`,
            "info",
          );
          await this.waitWithCancellation(cooldownSeconds * 1000);
        }
      }

      this.ledger?.finishRun(runId, "COMPLETED");
      const summary = runId && this.ledger ? this.ledger.summary(runId) : null;
      this.emit(
        "log",
        `=== ${totalPostings} FORMULIR SELESAI DIPROSES ===`,
        "success",
      );
      this.emit("status", {
        state: "active",
        text: "Sudah Login (Siap Posting)",
      });
      this.emit("complete", { runId, summary });
      return { cancelled: false, runId, summary };
    } catch (err) {
      if (
        err.code === "BROWSER_CLOSED" ||
        this.browserClosedByUser ||
        this.browserDisconnectedUnexpectedly ||
        (this.browser && !this.browserIsAlive())
      ) {
        const item = this.currentRunItem;
        const row = item?.itemId
          ? this.ledger?.listItems(item.runId)?.find((candidate) => candidate.id === item.itemId)
          : null;
        const finalStatus = new Set(["PUBLISHED", "SKIPPED", "FAILED", "UNCONFIRMED"]);
        if (row && !finalStatus.has(row.status)) {
          const publishRisked = this.publishAttempted;
          this.finalizeRunItem({
            status: publishRisked ? "UNCONFIRMED" : "FAILED",
            errorCode: publishRisked ? "CRASH_DURING_PUBLISH" : "BROWSER_CLOSED",
            message: publishRisked
              ? "Browser ditutup saat menerbitkan. Periksa daftar listing sebelum mengulang."
              : "Browser Chromium ditutup sebelum item diterbitkan.",
          });
        }
        this.ledger?.finishRun(runId, "FAILED");
        const message =
          "Browser Chromium ditutup. Run dihentikan dengan status gagal; periksa daftar listing bila publish sudah diklik.";
        this.emit("log", message, "error");
        this.emit("status", { state: "error", text: "Browser Ditutup — Run Gagal" });
        this.emit("error", message);
        const closed = new Error(message);
        closed.code = "BROWSER_CLOSED";
        throw closed;
      }
      if (err.code === "BATCH_CANCELLED" || this.stopRequested) {
        this.ledger?.finishRun(runId, "CANCELLED");
        this.emit("log", "Batch posting dibatalkan oleh pengguna.", "warn");
        const browserStillOpen =
          this.context && this.page && !this.page.isClosed() && this.isLoggedIn;
        this.emit(
          "status",
          browserStillOpen
            ? { state: "active", text: "Sudah Login (Siap Posting)" }
            : { state: "", text: "Browser Ditutup" },
        );
        this.emit("cancelled", { runId });
        return { cancelled: true, runId };
      }
      if (err.code === "AUTH_REQUIRED") {
        const item = this.currentRunItem;
        if (item?.itemId) {
          this.ledger?.updateItem(item.itemId, { status: "QUEUED" });
          this.emitRunUpdate("QUEUED");
        }
        const summary = runId && this.ledger ? this.ledger.summary(runId) : null;
        this.emit("log", `Batch dijeda: ${err.message}`, "warn");
        this.emit("status", {
          state: "error",
          text: "Batch dijeda — perlu login/verifikasi",
        });
        this.emit("batch_paused", {
          runId,
          reason: "AUTH_REQUIRED",
          message: err.message,
          summary,
        });
        return { cancelled: false, paused: true, runId, summary };
      }
      this.ledger?.finishRun(runId, "FAILED");
      this.emit("log", `Error saat posting: ${err.message}`, "error");
      this.emit("status", { state: "error", text: "Error Posting" });
      this.emit("error", err.message);
      throw err;
    } finally {
      this.running = false;
      this.currentRunItem = null;
      this.stopRequested = false;
      this.browserClosedByUser = false;
      this.browserDisconnectedUnexpectedly = false;
    }
  }
  async validatePayload(payload = {}) {
    const photoPaths = Array.isArray(payload.photos)
      ? payload.photos.filter(Boolean)
      : [];
    if (!photoPaths.length)
      throw new Error("Minimal sertakan 1 foto produk.");

    for (const photoPath of photoPaths) {
      if (typeof photoPath !== "string" || !photoPath.trim()) {
        throw new Error("Path foto tidak valid.");
      }
      const extension = path.extname(photoPath).toLowerCase();
      if (!PHOTO_EXTENSIONS.has(extension)) {
        throw new Error("Format foto harus JPG, JPEG, PNG, atau WEBP.");
      }
      try {
        const stat = await fs.stat(photoPath);
        if (!stat.isFile()) throw new Error("not-file");
        if (stat.size <= 0) throw new Error("empty");
        if (stat.size > MAX_PHOTO_BYTES) throw new Error("large");
        await fs.access(photoPath);
        const header = await fs.readFile(photoPath, { encoding: null, flag: "r" });
        if (!photoSignatureMatches(extension, header)) throw new Error("signature");
      } catch (error) {
        if (error.message === "large") throw new Error("Ukuran foto maksimal 20 MB.");
        if (error.message === "empty") throw new Error("File foto kosong dan tidak dapat digunakan.");
        if (error.message === "signature") throw new Error("Isi file foto tidak cocok dengan ekstensi.");
        throw new Error("Satu atau lebih foto tidak ditemukan atau tidak dapat dibaca. Pilih ulang foto produk.");
      }
    }

    const title = String(payload.title || "").trim();
    const price = parsePriceInput(payload.price);
    const rawTargets =
      Array.isArray(payload.locationTargets) && payload.locationTargets.length
        ? payload.locationTargets
        : (Array.isArray(payload.locations)
            ? payload.locations
            : String(payload.locations || "").split("/")
          ).map((value) => ({ value, kind: "location" }));
    const locationTargets = rawTargets
      .map((target) => ({
        value: String(target?.value ?? target ?? "").trim(),
        kind: target?.kind === "postal_code" ? "postal_code" : "location",
        city: String(target?.city ?? payload.locationCity ?? "").trim(),
      }))
      .filter((target) => target.value);
    const category = String(payload.category || "").trim();
    const subcategory = String(payload.subcategory || "").trim();
    const condition = String(payload.condition || "").trim();
    const loops = Number.parseInt(payload.loops, 10);
    const maxPosts = clampMaxPosts(payload.maxPosts ?? this.maxPostsPerRun, this.maxPostsPerRun);

    if (!title) throw new Error("Judul produk wajib diisi.");
    if (!price || Number(price) <= 0)
      throw new Error("Harga produk wajib berupa angka lebih dari 0.");
    if (!locationTargets.length)
      throw new Error(
        "Masukkan minimal satu lokasi target. Pisahkan lokasi dengan tanda /.",
      );
    const categoryDefinition = MARKETPLACE_CATEGORIES[category];

    if (!categoryDefinition) {
      throw new Error(
        "Pilih kategori utama Marketplace dari daftar yang tersedia.",
      );
    }

    if (
      category !== "vehicles" &&
      !categoryDefinition.subcategories[subcategory]
    ) {
      throw new Error("Pilih subkategori Marketplace yang sesuai.");
    }
    if (condition && !MARKETPLACE_CONDITIONS[condition])
      throw new Error("Pilih kondisi barang dari daftar yang tersedia.");
    if (!Number.isInteger(loops) || loops < 1 || loops > 150)
      throw new Error("Jumlah posting harus antara 1 sampai 150.");
    return {
      photoPaths,
      locations: locationTargets.map((target) => target.value),
      locationTargets,
      title,
      price,
      sku: String(payload.sku || "").trim(),
      label: String(payload.label || "").trim(),
      brand: String(payload.brand || "").trim(),
      category,
      subcategory,
      condition,
      description: String(payload.description || "").trim(),
      locationCity: String(payload.locationCity || "").trim(),
      loops,
      maxPosts,
    };
  }

  pauseBatch() {
    if (!this.running) return false;
    this.pauseRequested = true;
    this.emit("log", "Permintaan jeda diterima. Berhenti aman setelah item aktif selesai.", "warn");
    return true;
  }

  cancelBatch() {
    if (!this.running) return false;
    this.stopRequested = true;
    this.emit(
      "log",
      "Permintaan pembatalan diterima. Menyelesaikan tahap aktif...",
      "warn",
    );
    return true;
  }

  throwIfCancelled() {
    if (!this.stopRequested) return;
    const error = new Error("Batch dibatalkan.");
    error.code = "BATCH_CANCELLED";
    throw error;
  }

  async waitWithCancellation(milliseconds) {
    const deadline = Date.now() + milliseconds;
    while (Date.now() < deadline) {
      this.throwIfCancelled();
      await new Promise((resolve) =>
        setTimeout(resolve, Math.min(250, deadline - Date.now())),
      );
    }
    this.throwIfCancelled();
  }
  async executeSinglePost(item, tag) {
    this.throwIfCancelled();
    this.assertBrowserAvailable();
    this.publishAttempted = false;
    this.emit("log", `${tag} Membuka formulir Marketplace...`, "info");
    const postPage = await this.ensureWorkingPage();
    this.page = postPage;
    this.page.setDefaultTimeout(45000);
    this.page.setDefaultNavigationTimeout(45000);
    this.emit(
      "log",
      `${tag} Membuka halaman Marketplace Create Item...`,
      "info",
    );
    await this.page.goto("https://www.facebook.com/marketplace/create/item", {
      waitUntil: "domcontentloaded",
      timeout: 60000,
    });
    await this.detectAuthBlock(tag);

    this.updateRunStage("FILLING");
    await this.uploadPhotos(item.photos, tag);
    await this.humanDelay(200, 400);
    await this.fillTitle(item.title, tag);
    await this.humanDelay(150, 300);
    await this.fillPrice(item.price, tag);
    await this.humanDelay(150, 300);

    if (item.category !== "vehicles") {
      await this.openCategoryPicker(tag);
      await this.humanDelay(150, 300);
      await this.selectSubcategory(item.category, item.subcategory, tag);
    }

    await this.humanDelay(150, 300);
    await this.selectCondition(item.condition, tag);
    await this.humanDelay(100, 250);
    await this.fillSku(item.sku, tag);
    await this.humanDelay(100, 200);
    await this.fillLabel(item.label, tag);
    await this.humanDelay(100, 200);
    await this.fillBrand(item.brand, tag);
    await this.humanDelay(150, 350);
    await this.fillDescription(item.description, tag);
    await this.waitForUploadsToSettle(tag);
    await this.recheckCoreFields(item, tag);

    this.updateRunStage("LOCATING");
    const locationResult = await this.typeLocation(
      item.expectedLocation,
      tag,
      item.locationTarget,
    );
    if (locationResult.status === "skipped") {
      return {
        status: "SKIPPED",
        errorCode: locationResult.reason,
        message: locationResult.message,
        tier: locationResult.tier,
        label: locationResult.label,
      };
    }

    this.updateRunStage("PUBLISHING");
    const publishResult = await this.autoPublish(
      tag,
      item.locationTarget,
      locationResult,
    );

    // Formulir yang sudah meninggalkan halaman create-item tidak perlu tab
    // baru; tab yang sama dipakai ulang untuk posting berikutnya.
    if (publishResult.status === "PUBLISHED") {
      await this.closePostedTab(postPage, tag);
    }
    return publishResult;
  }
}
