import { verifySelectedLabel } from "./location-selector.js";
import { ListingForm } from "./listing-form.js";
import { detectPublishEvidence } from "./publish-verifier.js";
import { ACCOUNT_LISTINGS_URL, SELECTORS, UI_TEXT } from "./selectors.js";

function normalizeListingTitle(value) {
  return String(value || "")
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

function escapeRegExp(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export class Publisher extends ListingForm {
  async lookupListingOnAccount(title, tag) {
    const originalUrl = this.page.url();
    this.listingRestoreFailed = false;
    try {
      await this.page.goto(ACCOUNT_LISTINGS_URL, {
        waitUntil: "domcontentloaded",
        timeout: 20000,
      });
      const body = await this.page.locator(SELECTORS.body).innerText().catch(() => "");
      const markerFound = UI_TEXT.sellingPageMarkers.some((marker) =>
        body.toLowerCase().includes(marker.toLowerCase()),
      );
      if (!markerFound) return "unknown";
      if (this.listingRestoreFailed) return "unknown";
      const normalizedTitle = normalizeListingTitle(title);
      const listingText = normalizeListingTitle(body);
      const titlePattern = normalizedTitle
        ? new RegExp(`(?:^|\\s)${escapeRegExp(normalizedTitle)}(?:$|\\s)`, "i")
        : null;
      return titlePattern?.test(listingText) ? "found" : "absent";
    } catch (error) {
      this.emit("log", `${tag} Gagal memeriksa daftar listing: ${error.message}`, "warn");
      return "unknown";
    } finally {
      if (originalUrl && this.page.url() !== originalUrl) {
        try {
          await this.page.goto(originalUrl, { waitUntil: "domcontentloaded", timeout: 20000 });
        } catch (error) {
          this.emit("log", `${tag} Gagal mengembalikan halaman setelah pemeriksaan listing: ${error.message}`, "error");
          this.listingRestoreFailed = true;
        }
      }
    }
  }

  async detectAuthBlock(tag) {
    const url = String(this.page.url?.() || "");
    const bodyText = await this.page
      .locator(SELECTORS.body)
      .innerText()
      .catch(() => "");
    const blockedUrl = /\/login|\/checkpoint|\/recover|\/two_step/i.test(url);
    const blockedText =
      /(checkpoint|confirm your identity|suspicious activity|verifikasi identitas|captcha)/i.test(
        bodyText,
      );
    if (blockedUrl || blockedText) {
      const error = new Error(
        "Facebook meminta login atau verifikasi. Selesaikan di browser, lalu lanjutkan run.",
      );
      error.code = "AUTH_REQUIRED";
      this.emit("log", `${tag} ${error.message}`, "warn");
      throw error;
    }
  }
  async selectDeliveryPreferences(tag) {
    const labels = UI_TEXT.deliveryLabels;
    let clicked = 0;
    let verified = 0;

    for (const aliases of labels) {
      for (const label of aliases) {
        const node = await this.findFirstVisible(this.page.getByText(label, { exact: false }));
        if (!node) continue;
        const container = node.locator(SELECTORS.checkboxContainer);
        const checkbox = await this.findFirstVisible(
          container.locator(SELECTORS.checkbox),
        );
        if (!checkbox) continue;
        const checked =
          (await checkbox.isChecked().catch(() => false)) ||
          (await checkbox.getAttribute("aria-checked").catch(() => "")) === "true";
        if (!checked) {
          await this.humanScrollTo(checkbox);
          await checkbox.click();
          await this.humanDelay(120, 250);
          clicked++;
        }
        const verifiedChecked =
          (await checkbox.isChecked().catch(() => false)) ||
          (await checkbox.getAttribute("aria-checked").catch(() => "")) === "true";
        if (!verifiedChecked) {
          throw new Error(`Preferensi pengiriman tidak berhasil dicentang: ${aliases[0]}.`);
        }
        verified++;
        break;
      }
    }

    if (verified !== labels.length) {
      throw new Error(`Preferensi pengiriman tidak lengkap: ${verified}/${labels.length}.`);
    }
    this.emit("log", `${tag} ${verified} preferensi pengiriman terverifikasi.`, "info");
  }

  async findActionButton(pattern) {
    const buttons = this.page.locator(SELECTORS.actionButton);
    const count = await buttons.count();
    for (let index = 0; index < count; index++) {
      const button = buttons.nth(index);
      if (!(await button.isVisible().catch(() => false))) continue;
      const text = (await button.innerText().catch(() => "")).trim();
      if (!pattern.test(text)) continue;
      const disabled =
        (await button.isDisabled().catch(() => false)) ||
        (await button.getAttribute("aria-disabled").catch(() => "")) === "true";
      if (disabled) continue;
      return button;
    }
    return null;
  }

  async autoPublish(tag, locationTarget, locationResult) {
    const selected = String(locationResult?.label ?? "").trim();
    const manual = Boolean(locationResult?.manual);
    const remembered = Boolean(locationResult?.remembered);
    const verification = verifySelectedLabel(
      selected,
      locationTarget,
      this.locationPriorities,
    );
    if (!verification.ok && !manual && !remembered) {
      return {
        status: "SKIPPED",
        errorCode: "LOCATION_VERIFY_FAILED",
        message: `Label lokasi "${selected}" tidak lolos verifikasi.`,
        tier: null,
        label: selected,
      };
    }
    const selectedTier = locationResult?.tier ?? verification.tier ?? null;
    if (manual) {
      this.emit(
        "log",
        `${tag} Lokasi dipilih manual oleh pengguna: "${selected}".`,
        "info",
      );
    } else if (remembered && !verification.ok) {
      this.emit(
        "log",
        `${tag} Lokasi memakai verifikasi tersimpan: "${selected}".`,
        "info",
      );
    } else {
      this.emit("log", `${tag} Lokasi terverifikasi: "${selected}".`, "info");
    }

    await this.selectDeliveryPreferences(tag);

    const nextButton = await this.findActionButton(UI_TEXT.nextButton);
    if (nextButton) {
      await this.humanScrollTo(nextButton);
      await this.humanMouseMove(nextButton);
      await nextButton.click();
      this.emit("log", `${tag} Tombol Berikutnya diklik.`, "info");
      await this.humanDelay(500, 900);
    }

    const publishButton = await this.pollUntil(
      () => this.findActionButton(UI_TEXT.publishButton),
      { timeout: 10000, interval: 250 },
    );
    if (!publishButton) {
      const error = new Error(
        `${tag} Tombol Terbitkan tidak ditemukan; bot dihentikan.`,
      );
      error.code = "PUBLISH_BUTTON_MISSING";
      throw error;
    }

    await this.humanScrollTo(publishButton);
    await this.humanMouseMove(publishButton);
    this.publishAttempted = true;
    await publishButton.click();
    this.emit(
      "log",
      `${tag} Tombol Terbitkan diklik; menunggu bukti penerbitan.`,
      "info",
    );

    const evidence = await this.pollUntil(
      async () => {
        const url = this.page.url();
        const bodyText = await this.page
          .locator(SELECTORS.body)
          .innerText()
          .catch(() => "");
        const decision = detectPublishEvidence({ url, bodyText });
        return decision.status === "PUBLISHED" ? decision : null;
      },
      { timeout: 15000, interval: 300 },
    );

    if (evidence) {
      this.emit(
        "log",
        `${tag} Penerbitan terkonfirmasi (${evidence.evidence}).`,
        "success",
      );
      return {
        status: "PUBLISHED",
        evidence: evidence.evidence,
        tier: selectedTier,
        label: selected,
      };
    }

    const finalUrl = this.page.url();
    const finalBody = await this.page
      .locator(SELECTORS.body)
      .innerText()
      .catch(() => "");
    const finalDecision = detectPublishEvidence({
      url: finalUrl,
      bodyText: finalBody,
    });
    if (finalDecision.status === "PUBLISHED") {
      return {
        status: "PUBLISHED",
        evidence: finalDecision.evidence,
        tier: selectedTier,
        label: selected,
      };
    }

    this.emit(
      "log",
      `${tag} Penerbitan tidak terkonfirmasi; status UNCONFIRMED. Jangan ulangi sebelum memeriksa daftar listing.`,
      "warn",
    );
    return {
      status: "UNCONFIRMED",
      errorCode: "PUBLISH_UNCONFIRMED",
      message: "Tidak ada bukti URL berubah atau teks sukses.",
      tier: selectedTier,
      label: selected,
    };
  }
}
