const MAX_POSTS = 200;
const MAX_TITLE_LENGTH = 99;

const state = {
  photos: [],
  locationChoices: [],
  isLoggedIn: false,
  isPosting: false,
  totalPosts: 0,
  logFilter: "",
  currentRun: null,
  currentRunItems: [],
  currentCounts: null,
  resumableRun: null,
  alarmSongUrl: null,
  alarmSongName: "",
  alarmSongCustom: false,
  alarmLoadPromise: null,
  alarmEventActive: false,
  alarmMuted: false,
  alarmPreviewTimer: null,
  locationDbRows: [],
  locationDbCities: [],
  locationDbSearchTimer: null,
};

const els = {
  btnOpenBrowser: document.getElementById("btnOpenBrowser"),
  btnCloseBrowser: document.getElementById("btnCloseBrowser"),
  citySelector: document.getElementById("citySelector"),
  locationChoices: document.getElementById("locationChoices"),
  btnPost: document.getElementById("btnPost"),
  btnPausePost: document.getElementById("btnPausePost"),
  btnCancelPost: document.getElementById("btnCancelPost"),
  btnClearLog: document.getElementById("btnClearLog"),
  logLevelFilter: document.getElementById("logLevelFilter"),
  uploadArea: document.getElementById("uploadArea"),
  photosInput: document.getElementById("photos"),
  previewGrid: document.getElementById("previewGrid"),
  formBody: document.getElementById("formBody"),
  formLockBadge: document.getElementById("formLockBadge"),
  title: document.getElementById("title"),
  price: document.getElementById("price"),
  sku: document.getElementById("sku"),
  label: document.getElementById("label"),
  brand: document.getElementById("brand"),
  category: document.getElementById("category"),
  subcategory: document.getElementById("subcategory"),
  condition: document.getElementById("condition"),
  location: document.getElementById("location"),
  description: document.getElementById("description"),
  loops: document.getElementById("loops"),
  maxPosts: document.getElementById("maxPosts"),
  showBrowser: document.getElementById("showBrowser"),
  alarmSongName: document.getElementById("alarmSongName"),
  alarmSongFile: document.getElementById("alarmSongFile"),
  btnChooseAlarmSong: document.getElementById("btnChooseAlarmSong"),
  btnResetAlarmSong: document.getElementById("btnResetAlarmSong"),
  btnTestAlarmSong: document.getElementById("btnTestAlarmSong"),
  alarmStatus: document.getElementById("alarmStatus"),
  alarmMessage: document.getElementById("alarmMessage"),
  btnDismissAlarm: document.getElementById("btnDismissAlarm"),
  locationDbCount: document.getElementById("locationDbCount"),
  cityDbId: document.getElementById("cityDbId"),
  cityDbName: document.getElementById("cityDbName"),
  cityDbProvince: document.getElementById("cityDbProvince"),
  btnSaveCityDb: document.getElementById("btnSaveCityDb"),
  btnCancelCityEdit: document.getElementById("btnCancelCityEdit"),
  cityDbStatus: document.getElementById("cityDbStatus"),
  cityDbTableBody: document.getElementById("cityDbTableBody"),
  locationDbId: document.getElementById("locationDbId"),
  locationDbCity: document.getElementById("locationDbCity"),
  locationDbProvince: document.getElementById("locationDbProvince"),
  locationDbKind: document.getElementById("locationDbKind"),
  locationDbValue: document.getElementById("locationDbValue"),
  locationDbVerifiedLabel: document.getElementById("locationDbVerifiedLabel"),
  cityDbList: document.getElementById("cityDbList"),
  locationDbSearch: document.getElementById("locationDbSearch"),
  locationDbCityFilter: document.getElementById("locationDbCityFilter"),
  locationDbKindFilter: document.getElementById("locationDbKindFilter"),
  btnSaveLocationDb: document.getElementById("btnSaveLocationDb"),
  btnCancelLocationEdit: document.getElementById("btnCancelLocationEdit"),
  btnReloadLocationDb: document.getElementById("btnReloadLocationDb"),
  btnImportLocationDb: document.getElementById("btnImportLocationDb"),
  btnExportLocationDbCsv: document.getElementById("btnExportLocationDbCsv"),
  btnExportLocationDbXlsx: document.getElementById("btnExportLocationDbXlsx"),
  btnExportLocationDbDb: document.getElementById("btnExportLocationDbDb"),
  locationDbStatus: document.getElementById("locationDbStatus"),
  locationDbTableBody: document.getElementById("locationDbTableBody"),
  logContainer: document.getElementById("logContainer"),
  statusBadge: document.getElementById("statusBadge"),
  statusDot: document.getElementById("statusDot"),
  statusText: document.getElementById("statusText"),
  loginStatusBox: document.getElementById("loginStatusBox"),
  loginStatusLabel: document.getElementById("loginStatusLabel"),
  loginIcon: document.getElementById("loginIcon"),
  pairingDetail: document.getElementById("pairingDetail"),
  metricPhotos: document.getElementById("metricPhotos"),
  metricPosts: document.getElementById("metricPosts"),
  progressBar: document.getElementById("progressBar"),
  progressFill: document.getElementById("progressFill"),
  progressLabel: document.getElementById("progressLabel"),
  runIdLabel: document.getElementById("runIdLabel"),
  countPublished: document.getElementById("countPublished"),
  countSkipped: document.getElementById("countSkipped"),
  countFailed: document.getElementById("countFailed"),
  countUnconfirmed: document.getElementById("countUnconfirmed"),
  countQueued: document.getElementById("countQueued"),
  monitorBanner: document.getElementById("monitorBanner"),
  monitorActive: document.getElementById("monitorActive"),
  runTableBody: document.getElementById("runTableBody"),
  btnExportCsv: document.getElementById("btnExportCsv"),
  btnExportJson: document.getElementById("btnExportJson"),
  btnResumeRun: document.getElementById("btnResumeRun"),
  screenshotBox: document.getElementById("screenshotBox"),
  screenshotImage: document.getElementById("screenshotImage"),
};

const panelTabs = Array.from(document.querySelectorAll("[data-panel-tab]"));

function activateWorkspacePanel(name, { focusTab = false } = {}) {
  const tabs = document.querySelectorAll("[data-panel-tab]");
  const panels = document.querySelectorAll("[data-panel-view]");
  const exists = Array.from(tabs).some((tab) => tab.dataset.panelTab === name);
  if (!exists) return;
  for (const tab of tabs) {
    const active = tab.dataset.panelTab === name;
    tab.classList.toggle("active", active);
    tab.setAttribute("aria-selected", String(active));
    tab.tabIndex = active ? 0 : -1;
    if (active && focusTab) tab.focus();
  }
  for (const panel of panels) {
    const active = panel.dataset.panelView === name;
    panel.classList.toggle("active", active);
    panel.hidden = !active;
  }
  if (name === "log") {
    els.logContainer.scrollTop = els.logContainer.scrollHeight;
  }
}

panelTabs.forEach((tab, index) => {
  tab.addEventListener("click", () => {
    activateWorkspacePanel(tab.dataset.panelTab);
  });
  tab.addEventListener("keydown", (event) => {
    if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) return;
    event.preventDefault();
    let nextIndex = index;
    if (event.key === "ArrowDown") nextIndex = (index + 1) % panelTabs.length;
    if (event.key === "ArrowUp") {
      nextIndex = (index - 1 + panelTabs.length) % panelTabs.length;
    }
    if (event.key === "Home") nextIndex = 0;
    if (event.key === "End") nextIndex = panelTabs.length - 1;
    activateWorkspacePanel(panelTabs[nextIndex].dataset.panelTab, {
      focusTab: true,
    });
  });
});

const api = window.electronAPI;
const alarmAudio = new Audio();
alarmAudio.loop = true;
alarmAudio.preload = "auto";

api?.getSettings?.().then((settings) => {
  if (settings?.maxPosts && els.maxPosts) els.maxPosts.value = settings.maxPosts;
  if (els.showBrowser && typeof settings?.showBrowser === "boolean") {
    els.showBrowser.checked = settings.showBrowser;
  }
  if (settings?.alarmSongName && els.alarmSongName) {
    els.alarmSongName.textContent = settings.alarmSongName;
  }
  if (els.btnResetAlarmSong) {
    els.btnResetAlarmSong.hidden = !settings?.alarmSongCustom;
  }
});
api?.onBrowserStatus?.((status) => {
  if (status?.message) appendLog(status.message, "info");
});
api?.getSecurityStatus?.().then((status) => {
  if (!status?.available) appendLog("SafeStorage tidak tersedia. Sesi login tidak akan disimpan.", "warn");
});
api?.onSecurityStatus?.((status) => {
  if (!status?.available) appendLog("SafeStorage tidak tersedia. Sesi login tidak akan disimpan.", "warn");
});
els.maxPosts?.addEventListener("change", () => api?.setMaxPosts?.(getMaxPosts()));
els.showBrowser?.addEventListener("change", () => api?.setShowBrowser?.(els.showBrowser.checked));

let MARKETPLACE_CATEGORY_TREE = {};
let marketplaceFieldsReady = false;
let marketplaceFieldsError = false;
api?.getMarketplaceFields?.().then((fields) => {
  if (!fields?.categories) throw new Error("Data Marketplace tidak tersedia.");
  MARKETPLACE_CATEGORY_TREE = Object.fromEntries(Object.entries(fields?.categories || {}).map(([code, category]) => [code, {
    label: category.label,
    subcategories: Object.fromEntries(Object.entries(category.subcategories || {}).map(([subcode, item]) => [subcode, item.label])),
  }]));
  marketplaceFieldsReady = true;
  updateSubcategoryOptions();
}).catch((error) => {
  marketplaceFieldsError = true;
  appendLog(`Gagal memuat data Marketplace: ${error.message}`, "error");
  showBanner("Data kategori Marketplace gagal dimuat. Muat ulang aplikasi.", "error");
});
api?.onMarketplaceFieldsError?.(() => {
  marketplaceFieldsError = true;
  appendLog("Data kategori Marketplace gagal dimuat.", "error");
  showBanner("Data kategori Marketplace gagal dimuat. Muat ulang aplikasi.", "error");
});

function updateSubcategoryOptions() {
  const categoryCode = els.category.value;
  const category = MARKETPLACE_CATEGORY_TREE[categoryCode];

  els.subcategory.replaceChildren();

  if (!category) {
    els.subcategory.disabled = true;

    const option = document.createElement("option");
    option.value = "";
    option.textContent = "Pilih kategori utama terlebih dahulu";

    els.subcategory.appendChild(option);
    return;
  }

  const entries = Object.entries(category.subcategories);

  if (!entries.length) {
    els.subcategory.disabled = true;

    const option = document.createElement("option");
    option.value = "";
    option.textContent = "Tidak ada subkategori";

    els.subcategory.appendChild(option);
    return;
  }

  els.subcategory.disabled = false;

  const placeholder = document.createElement("option");
  placeholder.value = "";
  placeholder.textContent = "Pilih subkategori";

  els.subcategory.appendChild(placeholder);

  for (const [value, label] of entries) {
    const option = document.createElement("option");
    option.value = value;
    option.textContent = label;
    els.subcategory.appendChild(option);
  }
}

els.category.addEventListener("change", () => {
  updateSubcategoryOptions();
});
els.citySelector?.addEventListener("change", loadLocationChoices);
document.querySelectorAll('input[name="locationMode"]').forEach((input) =>
  input.addEventListener("change", loadLocationChoices),
);

function getLocations() {
  return els.location.value
    .split("/")
    .map((value) => value.trim())
    .filter(Boolean);
}

function getSelectedTargets() {
  const selected = new Set(getLocations());
  return state.locationChoices
    .filter((item) => selected.has(item.value))
    .map((item) => ({
      value: item.value,
      kind: item.kind === "postal_code" ? "postal_code" : "location",
      city: item.city,
    }));
}

function renderLocationChoices(errorMessage = "") {
  els.locationChoices.replaceChildren();
  const summary = document.createElement("p");
  summary.className = errorMessage ? "help-text error" : "help-text";
  summary.textContent = errorMessage || `${state.locationChoices.length} pilihan tersedia.`;
  els.locationChoices.appendChild(summary);

  if (!errorMessage && state.locationChoices.length) {
    const selectAll = document.createElement("button");
    selectAll.type = "button";
    selectAll.className = "secondary-btn";
    selectAll.textContent = "Centang semua";
    selectAll.addEventListener("click", () => {
      const values = state.locationChoices.map((item) => item.value);
      els.location.value = values.join(" / ");
      renderLocationChoices();
      updatePairingInfo();
    });
    els.locationChoices.appendChild(selectAll);
  }

  const selected = new Set(getLocations());
  summary.textContent = errorMessage
    ? errorMessage
    : `${selected.size} dari ${state.locationChoices.length} lokasi dipilih.`;

  state.locationChoices.forEach((item) => {
    const label = document.createElement("label");
    label.className = "location-choice";
    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.value = item.value;
    checkbox.checked = selected.has(item.value);
    checkbox.addEventListener("change", () => {
      const values = Array.from(
        els.locationChoices.querySelectorAll("input:checked"),
        (input) => input.value,
      );
      els.location.value = values.join(" / ");
      renderLocationChoices();
      updatePairingInfo();
    });
    label.append(checkbox, document.createTextNode(` ${item.value}`));
    els.locationChoices.appendChild(label);
  });
  els.locationChoices.dataset.count = String(state.locationChoices.length);
}

async function loadLocationChoices(options = {}) {
  const preserveText = Boolean(options?.preserveText);
  const city = els.citySelector.value;
  if (!city || !api?.listCityLocations) {
    state.locationChoices = [];
    renderLocationChoices();
    return;
  }
  const kind = document.querySelector('input[name="locationMode"]:checked')?.value || "location";
  try {
    state.locationChoices = await api.listCityLocations(city, kind);
  } catch (error) {
    state.locationChoices = [];
    renderLocationChoices(error instanceof Error ? error.message : String(error));
    appendLog(`Gagal memuat database lokasi: ${error.message || error}`, "error");
    return;
  }
  if (!state.locationChoices.length && kind === "postal") {
    appendLog(`Tidak ada kode pos untuk ${city}.`, "warn");
  }
  if (preserveText) {
    const available = new Set(state.locationChoices.map((item) => item.value));
    els.location.value = getLocations()
      .filter((value) => available.has(value))
      .join(" / ");
  } else {
    els.location.value = "";
  }
  renderLocationChoices();
  updatePairingInfo();
}

function getMaxPosts() {
  return Math.max(1, Math.min(MAX_POSTS, Number.parseInt(els.maxPosts.value, 10) || 1));
}

function getPlannedPostings() {
  return getLocations().length * Math.max(1, Number.parseInt(els.loops.value, 10) || 1);
}

function getEffectivePostings() {
  return Math.min(getPlannedPostings(), getMaxPosts());
}

function estimateMinutes(total) {
  if (!total) return 0;
  return Math.max(1, Math.ceil((total * 45) / 60));
}

function formatPriceInput(value) {
  const digits = String(value ?? "")
    .replace(/\D/g, "")
    .replace(/^0+(?=\d)/, "");
  if (!digits) return "";
  return digits.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
}

function handlePriceInput() {
  const input = els.price;
  const raw = input.value;
  const caret = input.selectionStart ?? raw.length;
  const digitsBeforeCaret = raw.slice(0, caret).replace(/\D/g, "").length;
  const formatted = formatPriceInput(raw);
  input.value = formatted;
  if (document.activeElement === input) {
    let position = 0;
    if (digitsBeforeCaret > 0) {
      let seen = 0;
      position = formatted.length;
      for (let index = 0; index < formatted.length; index += 1) {
        if (/\d/.test(formatted[index])) seen += 1;
        if (seen === digitsBeforeCaret) {
          position = index + 1;
          break;
        }
      }
    }
    input.setSelectionRange(position, position);
  }
  updatePairingInfo();
}

function updateMetrics() {
  const total = getEffectivePostings();
  state.totalPosts = total;
  els.metricPhotos.textContent = state.photos.length;
  els.metricPosts.textContent = total;
  if (!state.isPosting) {
    setProgress(0, total, total ? "Siap diproses" : "Menunggu data");
  }
}

function addPhotos(files) {
  const imageFiles = files.filter((file) => file.type.startsWith("image/"));
  if (!imageFiles.length) {
    appendLog("Hanya file gambar yang dapat ditambahkan.", "warn");
    return;
  }
  state.photos.push(
    ...imageFiles.map((file) => ({ file, url: URL.createObjectURL(file) })),
  );
  renderPreviews();
  updatePairingInfo();
}

function renderPreviews() {
  els.previewGrid.replaceChildren();
  els.uploadArea.classList.toggle("has-files", state.photos.length > 0);

  state.photos.forEach((photo, index) => {
    const item = document.createElement("div");
    item.className = "preview-item";
    const image = document.createElement("img");
    image.src = photo.url;
    image.alt = `Foto produk ${index + 1}`;
    const removeButton = document.createElement("button");
    removeButton.type = "button";
    removeButton.className = "remove-btn";
    removeButton.title = "Hapus foto";
    removeButton.textContent = "×";
    removeButton.addEventListener("click", (event) => {
      event.stopPropagation();
      URL.revokeObjectURL(photo.url);
      state.photos.splice(index, 1);
      renderPreviews();
      updatePairingInfo();
    });
    item.append(image, removeButton);
    els.previewGrid.appendChild(item);
  });
}

function updatePairingInfo() {
  const locations = getLocations();
  const loops = Math.max(1, Number.parseInt(els.loops.value, 10) || 1);
  const planned = locations.length * loops;
  const effective = Math.min(planned, getMaxPosts());
  updateMetrics();

  if (!state.photos.length) {
    els.pairingDetail.textContent =
      "Belum ada foto. Upload foto untuk melihat pratinjau run.";
    return;
  }
  if (!locations.length) {
    els.pairingDetail.textContent = `${state.photos.length} foto siap. Pilih minimal satu lokasi target.`;
    return;
  }

  const title = els.title.value.trim() || "(judul belum diisi)";
  const price = els.price.value.trim() || "(harga belum diisi)";
  const capped = planned > effective ? ` (dibatasi dari ${planned})` : "";
  els.pairingDetail.textContent =
    `${effective} posting${capped} · ${locations.length} lokasi × ${loops} putaran · estimasi ${estimateMinutes(effective)} menit · ${title} @ Rp${price}.`;
}

els.uploadArea.addEventListener("click", () => els.photosInput.click());
els.uploadArea.addEventListener("dragover", (event) => {
  event.preventDefault();
  els.uploadArea.classList.add("dragover");
});
els.uploadArea.addEventListener("dragleave", () =>
  els.uploadArea.classList.remove("dragover"),
);
els.uploadArea.addEventListener("drop", (event) => {
  event.preventDefault();
  els.uploadArea.classList.remove("dragover");
  addPhotos(Array.from(event.dataTransfer.files));
});
els.photosInput.addEventListener("change", () => {
  addPhotos(Array.from(els.photosInput.files));
  els.photosInput.value = "";
});
els.location.addEventListener("input", updatePairingInfo);
els.loops.addEventListener("input", updatePairingInfo);
els.maxPosts.addEventListener("input", updatePairingInfo);
els.title.addEventListener("input", updatePairingInfo);
els.price.addEventListener("input", handlePriceInput);

els.btnChooseAlarmSong?.addEventListener("click", () => {
  els.alarmSongFile?.click();
});
els.alarmSongFile?.addEventListener("change", async () => {
  const file = els.alarmSongFile.files?.[0];
  els.alarmSongFile.value = "";
  if (!file || !api?.setAlarmSong) return;
  try {
    const sourcePath = api.getFilePath?.(file) || file.path || "";
    if (!sourcePath) throw new Error("Path lagu alarm tidak dapat dibaca.");
    const result = await api.setAlarmSong(sourcePath);
    if (!result?.success) {
      throw new Error(result?.error || "Lagu alarm gagal disimpan.");
    }
    appendLog(`Lagu alarm diganti: ${result.name}.`, "success");
    await loadAlarmSong();
  } catch (error) {
    appendLog(`Gagal mengganti lagu alarm: ${error.message}`, "error");
  }
});
els.btnResetAlarmSong?.addEventListener("click", async () => {
  if (!api?.resetAlarmSong) return;
  try {
    const result = await api.resetAlarmSong();
    if (!result?.success) {
      throw new Error(result?.error || "Lagu alarm default gagal dipulihkan.");
    }
    await loadAlarmSong();
    appendLog("Lagu alarm dikembalikan ke default.", "info");
  } catch (error) {
    appendLog(`Gagal mengembalikan lagu alarm default: ${error.message}`, "error");
  }
});
els.btnTestAlarmSong?.addEventListener("click", async () => {
  if (state.alarmEventActive && !state.alarmMuted) return;
  const loaded = await ensureAlarmSong();
  if (!loaded) return;
  stopAlarmSound();
  alarmAudio.loop = false;
  try {
    alarmAudio.currentTime = 0;
    await alarmAudio.play();
  } catch (error) {
    appendLog(`Tes lagu alarm gagal diputar: ${error.message}`, "error");
    return;
  }
  appendLog("Tes lagu alarm diputar (maksimal 4 detik).", "info");
  state.alarmPreviewTimer = setTimeout(() => {
    state.alarmPreviewTimer = null;
    if (!state.alarmEventActive) stopAlarmSound();
  }, 4000);
});
els.btnDismissAlarm?.addEventListener("click", () => {
  if (!state.alarmEventActive) return;
  state.alarmMuted = true;
  stopAlarmSound();
  if (els.btnDismissAlarm) els.btnDismissAlarm.hidden = true;
  if (els.alarmMessage) {
    els.alarmMessage.textContent =
      "Suara alarm dimatikan. Pilih lokasi manual di Chromium; bot akan lanjut setelah lokasi terverifikasi.";
  }
});

function appendLog(message, type = "") {
  els.logContainer.querySelector(".log-placeholder")?.remove();
  const entry = document.createElement("div");
  entry.className = `log-entry ${type}`.trim();
  entry.dataset.level = type || "info";
  const time = new Date().toLocaleTimeString("id-ID", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
  entry.textContent = `[${time}] ${message}`;
  if (state.logFilter && state.logFilter !== (type || "info")) {
    entry.hidden = true;
  }
  els.logContainer.appendChild(entry);
  els.logContainer.scrollTop = els.logContainer.scrollHeight;
}

function applyLogFilter() {
  state.logFilter = els.logLevelFilter.value;
  for (const entry of els.logContainer.querySelectorAll(".log-entry")) {
    entry.hidden = Boolean(state.logFilter) && entry.dataset.level !== state.logFilter;
  }
}

els.logLevelFilter.addEventListener("change", applyLogFilter);

els.btnClearLog.addEventListener("click", () => {
  els.logContainer.replaceChildren();
  const placeholder = document.createElement("div");
  placeholder.className = "log-placeholder";
  placeholder.textContent = "Log dibersihkan.";
  els.logContainer.appendChild(placeholder);
});

function setStatus(stateValue, text) {
  els.statusBadge.className = "status-badge";
  els.statusDot.className = `status-dot${stateValue ? ` ${stateValue}` : ""}`;
  els.statusText.textContent = text;
}

function setProgress(current, total, label) {
  const percentage = total
    ? Math.min(100, Math.round((current / total) * 100))
    : 0;
  els.progressFill.style.width = `${percentage}%`;
  els.progressBar.classList.toggle("active", state.isPosting);
  els.progressLabel.textContent = label;
}

function setPostingState(isPosting) {
  state.isPosting = isPosting;
  els.btnPausePost.disabled = !isPosting;
  els.btnCancelPost.classList.toggle("visible", isPosting);
  els.btnCancelPost.disabled = !isPosting;
  els.btnPost.disabled = isPosting || !state.isLoggedIn;
  els.btnOpenBrowser.disabled = isPosting || state.isLoggedIn;
  els.btnCloseBrowser.disabled = !state.isLoggedIn;
  if (!isPosting) updateMetrics();
}

function setLoginState(isLoggedIn) {
  state.isLoggedIn = isLoggedIn;
  els.loginStatusBox.classList.toggle("logged-in", isLoggedIn);
  els.formBody.classList.toggle("form-disabled", !isLoggedIn);
  els.loginIcon.innerHTML = isLoggedIn ? "&#x2705;" : "&#x1F512;";
  els.loginStatusLabel.textContent = isLoggedIn
    ? "Status Login: Terdeteksi Login (Sesi Aktif)"
    : "Status Login: Belum Login";
  els.formLockBadge.innerHTML = isLoggedIn
    ? "&#x2705; Login Terdeteksi"
    : "&#x1F512; Login Diperlukan";
  els.formLockBadge.classList.toggle("unlocked", isLoggedIn);
  setPostingState(state.isPosting);
  els.btnPost.disabled = !isLoggedIn || state.isPosting;
  els.btnOpenBrowser.disabled = isLoggedIn || state.isPosting;
  els.btnCloseBrowser.disabled = !isLoggedIn;
  if (isLoggedIn && !state.isPosting)
    setStatus("active", "Sudah Login · Siap Posting");
}

function validateListing() {
  if (marketplaceFieldsError) return "Data kategori Marketplace gagal dimuat. Muat ulang aplikasi.";
  if (!marketplaceFieldsReady) return "Data kategori Marketplace masih dimuat. Tunggu sebentar.";
  if (!state.photos.length) return "Pilih minimal satu foto produk.";
  if (!els.title.value.trim()) return "Judul produk wajib diisi.";
  if (els.title.value.trim().length > MAX_TITLE_LENGTH) {
    return `Judul produk maksimal ${MAX_TITLE_LENGTH} karakter.`;
  }
  if (!els.price.value.trim()) return "Harga wajib diisi.";
  if (Number(els.price.value.replace(/\D/g, "")) <= 0) {
    return "Harga produk wajib berupa angka lebih dari 0.";
  }
  if (!els.category.value) return "Pilih kategori utama Marketplace.";

  if (els.category.value !== "vehicles" && !els.subcategory.value) {
    return "Pilih subkategori Marketplace.";
  }

  if (!getLocations().length) {
    return "Isi minimal satu lokasi target. Pisahkan dengan tanda /.";
  }

  const loops = Number.parseInt(els.loops.value, 10);
  if (Number.isNaN(loops) || loops < 1 || loops > 150) {
    return "Jumlah posting harus antara 1 sampai 150.";
  }

  const maxPosts = Number.parseInt(els.maxPosts.value, 10);
  if (Number.isNaN(maxPosts) || maxPosts < 1 || maxPosts > MAX_POSTS) {
    return `Batas posting per run harus antara 1 sampai ${MAX_POSTS}.`;
  }

  const effective = getEffectivePostings();
  if (state.photos.length < effective) {
    return `Butuh minimal ${effective} foto (1 foto per posting), baru ada ${state.photos.length}.`;
  }

  return "";
}

function buildListing() {
  return {
    photos: state.photos.map(
      ({ file }) => api.getFilePath?.(file) || file.path,
    ),
    title: els.title.value.trim(),
    price: els.price.value.trim(),
    sku: els.sku.value.trim(),
    label: els.label.value.trim(),
    brand: els.brand.value.trim(),
    category: els.category.value.trim(),
    subcategory: els.subcategory.value.trim(),
    condition: els.condition.value,
    description: els.description.value.trim(),
    locations: getLocations(),
    locationTargets: getSelectedTargets(),
    loops: Number.parseInt(els.loops.value, 10) || 1,
    maxPosts: getMaxPosts(),
  };
}

function setLocationDbStatus(element, message = "", level = "") {
  if (!element) return;
  element.textContent = message;
  element.className = level ? `help-text db-status ${level}` : "help-text db-status";
}

function makeDbActionButton(label, className, handler) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = className;
  button.textContent = label;
  button.addEventListener("click", handler);
  return button;
}

function renderCityDbTable() {
  if (!els.cityDbTableBody) return;
  els.cityDbTableBody.replaceChildren();
  if (!state.locationDbCities.length) {
    const row = document.createElement("tr");
    const cell = document.createElement("td");
    cell.colSpan = 4;
    cell.textContent = "Belum ada kota di database.";
    row.appendChild(cell);
    els.cityDbTableBody.appendChild(row);
    return;
  }
  for (const city of state.locationDbCities) {
    const row = document.createElement("tr");
    for (const value of [city.name, city.province, String(city.valueCount ?? 0)]) {
      const cell = document.createElement("td");
      cell.textContent = value;
      row.appendChild(cell);
    }
    const actionCell = document.createElement("td");
    const actions = document.createElement("div");
    actions.className = "db-table-actions";
    actions.append(
      makeDbActionButton("Edit", "secondary-btn", () => startEditCity(city)),
      makeDbActionButton("Hapus", "secondary-btn db-danger", () => deleteCityRow(city)),
    );
    actionCell.appendChild(actions);
    row.appendChild(actionCell);
    els.cityDbTableBody.appendChild(row);
  }
}

function renderLocationDbRows() {
  if (!els.locationDbTableBody) return;
  els.locationDbTableBody.replaceChildren();
  const rows = state.locationDbRows;
  if (els.locationDbCount) {
    els.locationDbCount.textContent = `${rows.length} lokasi`;
  }
  if (!rows.length) {
    const row = document.createElement("tr");
    const cell = document.createElement("td");
    cell.colSpan = 6;
    cell.textContent = "Tidak ada data lokasi yang cocok.";
    row.appendChild(cell);
    els.locationDbTableBody.appendChild(row);
    return;
  }
  for (const item of rows) {
    const row = document.createElement("tr");
    const kindLabel = item.kind === "postal_code" ? "Kode pos" : "Lokasi";
    const verifiedLabel = item.verifiedLabel || "-";
    for (const value of [item.city, item.province, item.value, kindLabel, verifiedLabel]) {
      const cell = document.createElement("td");
      cell.textContent = value;
      row.appendChild(cell);
    }
    const actionCell = document.createElement("td");
    const actions = document.createElement("div");
    actions.className = "db-table-actions";
    actions.append(
      makeDbActionButton("Edit", "secondary-btn", () => startEditLocation(item)),
      makeDbActionButton("Hapus", "secondary-btn db-danger", () => deleteLocationRow(item)),
    );
    actionCell.appendChild(actions);
    row.appendChild(actionCell);
    els.locationDbTableBody.appendChild(row);
  }
}

function resetCityForm() {
  if (els.cityDbId) els.cityDbId.value = "";
  if (els.cityDbName) els.cityDbName.value = "";
  if (els.cityDbProvince) els.cityDbProvince.value = "";
  if (els.btnSaveCityDb) els.btnSaveCityDb.textContent = "Tambah Kota";
  if (els.btnCancelCityEdit) els.btnCancelCityEdit.hidden = true;
}

function resetLocationForm() {
  if (els.locationDbId) els.locationDbId.value = "";
  if (els.locationDbCity) els.locationDbCity.value = "";
  if (els.locationDbProvince) els.locationDbProvince.value = "";
  if (els.locationDbKind) els.locationDbKind.value = "location";
  if (els.locationDbValue) els.locationDbValue.value = "";
  if (els.locationDbVerifiedLabel) els.locationDbVerifiedLabel.value = "";
  if (els.btnSaveLocationDb) els.btnSaveLocationDb.textContent = "Tambah Lokasi";
  if (els.btnCancelLocationEdit) els.btnCancelLocationEdit.hidden = true;
}

function startEditCity(city) {
  if (els.cityDbId) els.cityDbId.value = String(city.id);
  if (els.cityDbName) els.cityDbName.value = city.name;
  if (els.cityDbProvince) els.cityDbProvince.value = city.province;
  if (els.btnSaveCityDb) els.btnSaveCityDb.textContent = "Simpan Perubahan";
  if (els.btnCancelCityEdit) els.btnCancelCityEdit.hidden = false;
  setLocationDbStatus(
    els.cityDbStatus,
    `Mengedit kota ${city.name}. Ubah data lalu klik Simpan Perubahan.`,
  );
}

function startEditLocation(item) {
  if (els.locationDbId) els.locationDbId.value = String(item.id);
  if (els.locationDbCity) els.locationDbCity.value = item.city;
  if (els.locationDbProvince) els.locationDbProvince.value = item.province;
  if (els.locationDbKind) {
    els.locationDbKind.value = item.kind === "postal_code" ? "postal_code" : "location";
  }
  if (els.locationDbValue) els.locationDbValue.value = item.value;
  if (els.locationDbVerifiedLabel) {
    els.locationDbVerifiedLabel.value = item.verifiedLabel || "";
  }
  if (els.btnSaveLocationDb) els.btnSaveLocationDb.textContent = "Simpan Perubahan";
  if (els.btnCancelLocationEdit) els.btnCancelLocationEdit.hidden = false;
  setLocationDbStatus(
    els.locationDbStatus,
    `Mengedit ${item.value} (${item.city}). Ubah data lalu klik Simpan Perubahan.`,
  );
}

async function loadLocationDatabaseRows() {
  if (!api?.listLocations || !els.locationDbTableBody) return;
  const filters = {
    query: els.locationDbSearch?.value.trim() || "",
    city: els.locationDbCityFilter?.value || "",
    kind: els.locationDbKindFilter?.value || "",
    limit: 5000,
  };
  try {
    const rows = await api.listLocations(filters);
    state.locationDbRows = Array.isArray(rows) ? rows : [];
    renderLocationDbRows();
  } catch (error) {
    state.locationDbRows = [];
    renderLocationDbRows();
    const message = error instanceof Error ? error.message : String(error);
    setLocationDbStatus(els.locationDbStatus, message, "error");
    appendLog(`Gagal memuat daftar lokasi: ${message}`, "error");
  }
}

async function refreshLocationDatabaseData({ preserveText = true } = {}) {
  const loaded = await loadCities();
  if (loaded) await loadLocationDatabaseRows();
  if (!els.citySelector) return;
  if (els.citySelector.value) {
    await loadLocationChoices({ preserveText });
  } else {
    state.locationChoices = [];
    els.location.value = "";
    renderLocationChoices();
    updatePairingInfo();
  }
}

async function saveCityRow() {
  if (!api) return;
  const id = Number.parseInt(els.cityDbId?.value || "", 10);
  const isEdit = Number.isInteger(id) && id > 0;
  const payload = {
    name: els.cityDbName?.value.trim() || "",
    province: els.cityDbProvince?.value.trim() || "",
  };
  if (!payload.name) {
    setLocationDbStatus(els.cityDbStatus, "Nama kota wajib diisi.", "error");
    return;
  }
  if (!payload.province) {
    setLocationDbStatus(els.cityDbStatus, "Provinsi wajib diisi.", "error");
    return;
  }
  try {
    const result = isEdit
      ? await api.updateCity(id, payload)
      : await api.addCity(payload);
    if (!result?.success) {
      throw new Error(result?.error || "Kota gagal disimpan.");
    }
    resetCityForm();
    setLocationDbStatus(
      els.cityDbStatus,
      isEdit ? "Kota berhasil diperbarui." : "Kota berhasil ditambahkan.",
      "success",
    );
    appendLog(
      `Database lokasi: kota ${payload.name} ${isEdit ? "diperbarui" : "ditambahkan"}.`,
      "success",
    );
    await refreshLocationDatabaseData();
  } catch (error) {
    setLocationDbStatus(
      els.cityDbStatus,
      error instanceof Error ? error.message : String(error),
      "error",
    );
  }
}

async function deleteCityRow(city) {
  if (!api?.deleteCity) return;
  const count = Number(city.valueCount) || 0;
  if (!window.confirm(`Hapus kota ${city.name} beserta ${count} lokasi di dalamnya?`)) {
    return;
  }
  try {
    const result = await api.deleteCity(city.id);
    if (!result?.success) {
      throw new Error(result?.error || "Kota gagal dihapus.");
    }
    if (els.cityDbId?.value === String(city.id)) resetCityForm();
    setLocationDbStatus(
      els.cityDbStatus,
      `Kota ${city.name} dihapus (${result.data?.deletedLocations ?? count} lokasi).`,
      "success",
    );
    appendLog(`Database lokasi: kota ${city.name} dihapus.`, "warn");
    await refreshLocationDatabaseData();
  } catch (error) {
    setLocationDbStatus(
      els.cityDbStatus,
      error instanceof Error ? error.message : String(error),
      "error",
    );
  }
}

async function saveLocationRow() {
  if (!api) return;
  const id = Number.parseInt(els.locationDbId?.value || "", 10);
  const isEdit = Number.isInteger(id) && id > 0;
  const payload = {
    city: els.locationDbCity?.value.trim() || "",
    province: els.locationDbProvince?.value.trim() || "",
    value: els.locationDbValue?.value.trim() || "",
    kind: els.locationDbKind?.value || "location",
    verifiedLabel: els.locationDbVerifiedLabel?.value.trim() || "",
  };
  if (!payload.city) {
    setLocationDbStatus(els.locationDbStatus, "Nama kota wajib diisi.", "error");
    return;
  }
  if (!payload.value) {
    setLocationDbStatus(els.locationDbStatus, "Nilai lokasi atau kode pos wajib diisi.", "error");
    return;
  }
  try {
    const result = isEdit
      ? await api.updateLocation(id, payload)
      : await api.addLocation(payload);
    if (!result?.success) {
      throw new Error(result?.error || "Lokasi gagal disimpan.");
    }
    resetLocationForm();
    setLocationDbStatus(
      els.locationDbStatus,
      isEdit ? "Lokasi berhasil diperbarui." : "Lokasi berhasil ditambahkan.",
      "success",
    );
    appendLog(
      `Database lokasi: ${payload.kind === "postal_code" ? "kode pos" : "lokasi"} ${payload.value} (${payload.city}) ${isEdit ? "diperbarui" : "ditambahkan"}.`,
      "success",
    );
    await refreshLocationDatabaseData();
  } catch (error) {
    setLocationDbStatus(
      els.locationDbStatus,
      error instanceof Error ? error.message : String(error),
      "error",
    );
  }
}

async function deleteLocationRow(item) {
  if (!api?.deleteLocation) return;
  const kindLabel = item.kind === "postal_code" ? "kode pos" : "lokasi";
  if (!window.confirm(`Hapus ${kindLabel} "${item.value}" di ${item.city}?`)) return;
  try {
    const result = await api.deleteLocation(item.id);
    if (!result?.success) {
      throw new Error(result?.error || "Lokasi gagal dihapus.");
    }
    if (els.locationDbId?.value === String(item.id)) resetLocationForm();
    setLocationDbStatus(
      els.locationDbStatus,
      `${item.kind === "postal_code" ? "Kode pos" : "Lokasi"} ${item.value} dihapus.`,
      "success",
    );
    appendLog(
      `Database lokasi: ${kindLabel} ${item.value} (${item.city}) dihapus.`,
      "warn",
    );
    await refreshLocationDatabaseData();
  } catch (error) {
    setLocationDbStatus(
      els.locationDbStatus,
      error instanceof Error ? error.message : String(error),
      "error",
    );
  }
}

function scheduleLocationDbSearch() {
  if (state.locationDbSearchTimer) clearTimeout(state.locationDbSearchTimer);
  state.locationDbSearchTimer = setTimeout(() => {
    state.locationDbSearchTimer = null;
    loadLocationDatabaseRows();
  }, 250);
}

els.btnSaveCityDb?.addEventListener("click", saveCityRow);
els.btnCancelCityEdit?.addEventListener("click", resetCityForm);
els.btnSaveLocationDb?.addEventListener("click", saveLocationRow);
els.btnCancelLocationEdit?.addEventListener("click", resetLocationForm);
els.btnReloadLocationDb?.addEventListener("click", () => loadLocationDatabaseRows());
els.btnImportLocationDb?.addEventListener("click", importLocationDatabase);
els.btnExportLocationDbCsv?.addEventListener("click", () => exportLocationDatabase("csv"));
els.btnExportLocationDbXlsx?.addEventListener("click", () => exportLocationDatabase("xlsx"));
els.btnExportLocationDbDb?.addEventListener("click", () => exportLocationDatabase("db"));
els.locationDbSearch?.addEventListener("input", scheduleLocationDbSearch);
els.locationDbCityFilter?.addEventListener("change", () => loadLocationDatabaseRows());
els.locationDbKindFilter?.addEventListener("change", () => loadLocationDatabaseRows());
els.locationDbCity?.addEventListener("change", () => {
  const cityName = els.locationDbCity.value.trim().toLowerCase();
  const match = state.locationDbCities.find(
    (city) => String(city.name).toLowerCase() === cityName,
  );
  if (match && els.locationDbProvince && !els.locationDbProvince.value.trim()) {
    els.locationDbProvince.value = match.province;
  }
});

async function importLocationDatabase() {
  if (!api?.importLocationDatabase) return;
  setLocationDbStatus(els.locationDbStatus, "Memilih file impor...");
  try {
    const result = await api.importLocationDatabase();
    if (!result?.success) {
      throw new Error(result?.error || "Impor database lokasi gagal.");
    }
    if (result.data?.canceled) {
      setLocationDbStatus(els.locationDbStatus, "Impor dibatalkan.");
      return;
    }
    const data = result.data || {};
    const summary = `${data.citiesAdded ?? 0} kota baru, ${data.locationsAdded ?? 0} lokasi baru, ${data.locationsUpdated ?? 0} diperbarui, ${data.skipped ?? 0} dilewati`;
    setLocationDbStatus(
      els.locationDbStatus,
      `Impor ${data.fileName || "file"} selesai (${data.replace ? "ganti semua" : "gabung"}): ${summary}.`,
      "success",
    );
    appendLog(
      `Database lokasi: impor ${data.fileName || "file"} (${data.replace ? "ganti semua" : "gabung"}) — ${summary}.`,
      "success",
    );
    await refreshLocationDatabaseData();
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    setLocationDbStatus(els.locationDbStatus, message, "error");
    appendLog(message, "error");
  }
}

async function exportLocationDatabase(format) {
  if (!api?.exportLocationDatabase) return;
  const label = String(format || "").toUpperCase();
  setLocationDbStatus(els.locationDbStatus, `Menyiapkan ekspor ${label}...`);
  try {
    const result = await api.exportLocationDatabase(format);
    if (!result?.success) {
      throw new Error(result?.error || "Ekspor database lokasi gagal.");
    }
    if (result.data?.canceled) {
      setLocationDbStatus(els.locationDbStatus, "Ekspor dibatalkan.");
      return;
    }
    const data = result.data || {};
    setLocationDbStatus(
      els.locationDbStatus,
      `Ekspor ${label} berhasil: ${data.rows ?? 0} lokasi dari ${data.cities ?? 0} kota disimpan ke ${data.path}.`,
      "success",
    );
    appendLog(
      `Database lokasi: ekspor ${label} ke ${data.path} (${data.rows ?? 0} lokasi, ${data.cities ?? 0} kota).`,
      "success",
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    setLocationDbStatus(els.locationDbStatus, message, "error");
    appendLog(message, "error");
  }
}

async function loadCities() {
  if (!api?.listCities) return false;
  let cities;
  try {
    cities = await api.listCities();
  } catch (error) {
    renderLocationChoices(error instanceof Error ? error.message : String(error));
    appendLog(`Gagal memuat database lokasi: ${error.message || error}`, "error");
    return false;
  }
  state.locationDbCities = Array.isArray(cities) ? cities : [];

  if (els.citySelector) {
    const selectedCity = els.citySelector.value;
    els.citySelector.replaceChildren();
    const placeholder = document.createElement("option");
    placeholder.value = "";
    placeholder.textContent = "Pilih kota...";
    els.citySelector.appendChild(placeholder);
    for (const city of state.locationDbCities) {
      const option = document.createElement("option");
      option.value = city.name;
      option.textContent = `${city.name} — ${city.province}`;
      els.citySelector.appendChild(option);
    }
    if (
      selectedCity &&
      state.locationDbCities.some((city) => city.name === selectedCity)
    ) {
      els.citySelector.value = selectedCity;
    }
  }

  if (els.locationDbCityFilter) {
    const selectedFilter = els.locationDbCityFilter.value;
    els.locationDbCityFilter.replaceChildren();
    const all = document.createElement("option");
    all.value = "";
    all.textContent = "Semua kota";
    els.locationDbCityFilter.appendChild(all);
    for (const city of state.locationDbCities) {
      const option = document.createElement("option");
      option.value = city.name;
      option.textContent = `${city.name} (${city.valueCount ?? 0})`;
      els.locationDbCityFilter.appendChild(option);
    }
    if (
      selectedFilter &&
      state.locationDbCities.some((city) => city.name === selectedFilter)
    ) {
      els.locationDbCityFilter.value = selectedFilter;
    }
  }

  if (els.cityDbList) {
    els.cityDbList.replaceChildren();
    for (const city of state.locationDbCities) {
      const option = document.createElement("option");
      option.value = city.name;
      els.cityDbList.appendChild(option);
    }
  }

  renderCityDbTable();
  return true;
}

const STATUS_LABELS = {
  QUEUED: "Antre",
  FILLING: "Mengisi form",
  LOCATING: "Memilih lokasi",
  PUBLISHING: "Menerbitkan",
  PUBLISHED: "Published",
  SKIPPED: "Skipped",
  FAILED: "Failed",
  UNCONFIRMED: "Unconfirmed",
};

function normalizeCounts(counts) {
  const base = {
    PUBLISHED: 0,
    SKIPPED: 0,
    FAILED: 0,
    UNCONFIRMED: 0,
    QUEUED: 0,
    FILLING: 0,
    LOCATING: 0,
    PUBLISHING: 0,
    total: 0,
  };
  return { ...base, ...(counts || {}) };
}

function updateCounters(counts) {
  const safe = normalizeCounts(counts);
  state.currentCounts = safe;
  els.countPublished.textContent = safe.PUBLISHED;
  els.countSkipped.textContent = safe.SKIPPED;
  els.countFailed.textContent = safe.FAILED;
  els.countUnconfirmed.textContent = safe.UNCONFIRMED;
  els.countQueued.textContent =
    safe.QUEUED + safe.FILLING + safe.LOCATING + safe.PUBLISHING;
}

function updateProgressFromCounts(counts) {
  const safe = normalizeCounts(counts);
  const done = safe.PUBLISHED + safe.SKIPPED + safe.FAILED + safe.UNCONFIRMED;
  const total = safe.total || state.totalPosts || done;
  if (total) {
    const percent = Math.min(100, Math.round((done / total) * 100));
    const startedAt = state.currentRun?.started_at;
    const parsedStart = startedAt ? new Date(startedAt).getTime() : NaN;
    const elapsed = Number.isFinite(parsedStart) && parsedStart <= Date.now()
      ? Date.now() - parsedStart
      : 0;
    const eta = done > 0 && elapsed > 0 && done < total
      ? ` · sisa sekitar ${Math.ceil(((elapsed / done) * (total - done)) / 60000)} mnt`
      : "";
    setProgress(done, total, `${percent}% · ${done}/${total} selesai${eta}`);
  }
}

function formatMonitorTime(value) {
  if (!value) return "-";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? String(value) : date.toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit", second: "2-digit" });
}

function statusCell(status) {
  const cell = document.createElement("td");
  const badge = document.createElement("span");
  badge.className = `run-status ${String(status || "").toLowerCase()}`;
  badge.textContent = STATUS_LABELS[status] || status || "-";
  cell.appendChild(badge);
  return cell;
}

function renderRunItems(items) {
  state.currentRunItems = Array.isArray(items) ? items : [];
  els.runTableBody.replaceChildren();
  if (!state.currentRunItems.length) {
    const row = document.createElement("tr");
    const cell = document.createElement("td");
    cell.colSpan = 7;
    cell.textContent = "Belum ada item pada run ini.";
    row.appendChild(cell);
    els.runTableBody.appendChild(row);
    return;
  }

  for (const item of [...state.currentRunItems].sort((a, b) => a.position - b.position)) {
    const row = document.createElement("tr");
    const position = document.createElement("td");
    position.textContent = item.position;
    const target = document.createElement("td");
    target.textContent = item.target_value || item.targetValue || "-";
    const started = document.createElement("td");
    started.textContent = formatMonitorTime(item.started_at || item.startedAt);
    const finished = document.createElement("td");
    finished.textContent = formatMonitorTime(item.finished_at || item.finishedAt);
    const tier = document.createElement("td");
    tier.textContent = item.selected_tier ?? item.selectedTier ?? "-";
    const label = document.createElement("td");
    label.className = "label-cell";
    label.textContent = item.selected_label || item.selectedLabel || item.message || item.error_code || "-";
    label.title = item.message || item.error_code || item.selected_label || "";
    row.append(position, target, statusCell(item.status), started, finished, tier, label);
    els.runTableBody.appendChild(row);
  }
}

function renderRunData(data) {
  if (!data || data.error || !data.run) return;
  state.currentRun = data.run;
  els.runIdLabel.textContent = `Run #${data.run.id}`;
  renderRunItems(data.items);
  updateCounters(data.counts);
  updateProgressFromCounts(data.counts);
  els.btnExportCsv.disabled = false;
  els.btnExportJson.disabled = false;
}

function upsertRunItem(item) {
  if (!item) return;
  const index = state.currentRunItems.findIndex(
    (candidate) => candidate.position === item.position,
  );
  if (index === -1) {
    state.currentRunItems.push(item);
  } else {
    state.currentRunItems[index] = item;
  }
  renderRunItems(state.currentRunItems);
}

function setMonitorActive(item) {
  if (!item) {
    els.monitorActive.textContent = "Belum ada item yang diproses.";
    return;
  }
  const label = STATUS_LABELS[item.status] || item.status || "-";
  const suffix = item.selected_label || item.selectedLabel
    ? ` · ${item.selected_label || item.selectedLabel}`
    : "";
  els.monitorActive.textContent =
    `#${item.position} ${item.target_value || item.targetValue || ""} · ${label}${suffix}`;
}

function showBanner(message, level = "warn") {
  if (!message) {
    els.monitorBanner.hidden = true;
    els.monitorBanner.textContent = "";
    return;
  }
  els.monitorBanner.hidden = false;
  els.monitorBanner.className = `monitor-banner ${level}`;
  els.monitorBanner.textContent = message;
}

function toAudioBytes(data) {
  if (data instanceof Uint8Array) return data;
  if (data instanceof ArrayBuffer) return new Uint8Array(data);
  if (Array.isArray(data)) return new Uint8Array(data);
  if (data?.type === "Buffer" && Array.isArray(data.data)) {
    return new Uint8Array(data.data);
  }
  return new Uint8Array(0);
}

function stopAlarmSound() {
  alarmAudio.pause();
  try {
    alarmAudio.currentTime = 0;
  } catch {
    /* Audio may not have media loaded yet. */
  }
  if (state.alarmPreviewTimer) {
    clearTimeout(state.alarmPreviewTimer);
    state.alarmPreviewTimer = null;
  }
}

function playAlarmSound() {
  if (!state.alarmSongUrl) {
    ensureAlarmSong().then((loaded) => {
      if (loaded && state.alarmEventActive && !state.alarmMuted) {
        playAlarmSound();
      }
    });
    return;
  }
  alarmAudio.loop = true;
  try {
    alarmAudio.currentTime = 0;
  } catch {
    /* Audio may not have media loaded yet. */
  }
  alarmAudio.play().catch((error) => {
    appendLog(`Alarm gagal diputar: ${error.message}`, "error");
  });
}

async function loadAlarmSong() {
  if (!api?.getAlarmSong) return false;
  try {
    const result = await api.getAlarmSong();
    if (!result?.success) {
      throw new Error(result?.error || "Lagu alarm tidak dapat dimuat.");
    }
    const bytes = toAudioBytes(result.data);
    if (!bytes.length) throw new Error("Data lagu alarm kosong.");
    if (state.alarmSongUrl) URL.revokeObjectURL(state.alarmSongUrl);
    state.alarmSongUrl = URL.createObjectURL(
      new Blob([bytes], { type: result.mimeType || "audio/mpeg" }),
    );
    alarmAudio.src = state.alarmSongUrl;
    alarmAudio.loop = true;
    alarmAudio.load();
    state.alarmSongName = result.name || "";
    state.alarmSongCustom = Boolean(result.custom);
    if (els.alarmSongName && result.name) {
      els.alarmSongName.textContent = result.name;
    }
    if (els.btnResetAlarmSong) {
      els.btnResetAlarmSong.hidden = !result.custom;
    }
    if (state.alarmEventActive && !state.alarmMuted) {
      playAlarmSound();
    }
    return true;
  } catch (error) {
    appendLog(`Gagal memuat lagu alarm: ${error.message}`, "error");
    return false;
  }
}

function ensureAlarmSong() {
  if (state.alarmSongUrl) return Promise.resolve(true);
  if (!state.alarmLoadPromise) {
    state.alarmLoadPromise = loadAlarmSong().finally(() => {
      state.alarmLoadPromise = null;
    });
  }
  return state.alarmLoadPromise;
}

function clearManualAlarm() {
  state.alarmEventActive = false;
  state.alarmMuted = false;
  stopAlarmSound();
  if (els.alarmStatus) els.alarmStatus.hidden = true;
}

function showManualAlarm(data) {
  activateWorkspacePanel("monitor");
  state.alarmEventActive = true;
  state.alarmMuted = false;
  const target = data?.target?.value || "-";
  const message = data?.message || "Bot tidak yakin memilih lokasi.";
  const suggestions = Array.isArray(data?.suggestions)
    ? data.suggestions.filter(Boolean)
    : [];
  const suggestionText = suggestions.length
    ? ` Saran yang terlihat: ${suggestions.join(", ")}.`
    : "";
  if (els.alarmMessage) {
    els.alarmMessage.textContent =
      `Lokasi "${target}" perlu dipilih manual di Chromium. ${message}${suggestionText}`;
  }
  if (els.alarmStatus) els.alarmStatus.hidden = false;
  if (els.btnDismissAlarm) els.btnDismissAlarm.hidden = false;
  showBanner(
    `Alarm lokasi manual: "${target}" perlu dipilih langsung di jendela Chromium.`,
    "warn",
  );
  playAlarmSound();
}

function downloadFile(filename, content, mime) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

function exportCsv() {
  const runId = state.currentRun?.id;
  if (!runId || !api?.getRunCsv) return;
  api
    .getRunCsv(runId)
    .then((csv) => {
      if (!csv) throw new Error("CSV run tidak tersedia.");
      downloadFile(`run-${runId}.csv`, csv, "text/csv;charset=utf-8");
    })
    .catch((error) => appendLog(`Gagal ekspor CSV: ${error.message}`, "error"));
}

function exportJson() {
  if (!state.currentRun) return;
  const payload = {
    run: state.currentRun,
    items: state.currentRunItems,
    counts: normalizeCounts(state.currentCounts),
  };
  downloadFile(
    `run-${state.currentRun.id}.json`,
    JSON.stringify(payload, null, 2),
    "application/json",
  );
}

function bridgeIpc() {
  if (!api) {
    appendLog(
      "electronAPI tidak tersedia. Jalankan aplikasi melalui Electron.",
      "error",
    );
    return;
  }
  api.onLog((message, level) => appendLog(message, level));
  api.onStatus((status) => {
    setStatus(status.state, status.text);
    const match = /(?:Posting|FILLING|LOCATING|PUBLISHING) (\d+)\/(\d+)/.exec(status.text);
    if (match) setProgress(Number(match[1]) - 1, Number(match[2]), status.text);
  });
  api.onLoginStatus((data) => setLoginState(data.isLoggedIn));
  api.onRunStarted((data) => {
    clearManualAlarm();
    const sameRun = Boolean(data.resume) && state.currentRun?.id === data.runId;
    state.currentRun = { ...(state.currentRun || {}), id: data.runId };
    if (!sameRun) {
      state.currentRunItems = [];
      renderRunItems([]);
      updateCounters(null);
      updateProgressFromCounts(null);
    }
    els.runIdLabel.textContent = `Run #${data.runId}`;
    els.btnExportCsv.disabled = false;
    els.btnExportJson.disabled = false;
    showBanner("");
    appendLog(
      `Run #${data.runId} dimulai: ${data.total} posting (batas ${data.limit}).`,
      "info",
    );
  });
  api.onRunUpdate((data) => {
    if (data.runId) state.currentRun = { ...(state.currentRun || {}), id: data.runId };
    upsertRunItem(data.item);
    updateCounters(data.counts);
    updateProgressFromCounts(data.counts);
    setMonitorActive(data.item);
    if (data.item?.status === "UNCONFIRMED") {
      showBanner(
        "Ada posting yang belum terkonfirmasi. Periksa daftar listing akun sebelum mengulang.",
        "warn",
      );
    }
    if (data.item?.status === "PUBLISHED" && !data.counts?.UNCONFIRMED) {
      showBanner("");
    }
  });
  api.onBatchPaused(async (data) => {
    clearManualAlarm();
    setPostingState(false);
    setStatus("error", "Batch dijeda");
    showBanner(
      data?.message || "Batch dijeda. Selesaikan login/verifikasi di browser lalu lanjutkan run.",
      "error",
    );
    appendLog(
      `Batch dijeda: ${data?.message || "perlu login/verifikasi"}. Item aktif dikembalikan ke antrean.`,
      "warn",
    );
    if (data?.runId) {
      els.runIdLabel.textContent = `Run #${data.runId} (dijeda)`;
      try {
        const resumable = await api.getResumableRun();
        if (resumable?.run) {
          state.resumableRun = resumable.run;
          els.btnResumeRun.hidden = false;
        }
      } catch {
        /* Resume data stays unavailable; the user can start a new run. */
      }
    }
  });
  api.onScreenshot((data) => {
    if (!data?.dataUrl) return;
    els.screenshotImage.src = data.dataUrl;
    els.screenshotBox.hidden = false;
  });
  api.onLocationManualRequired?.((data) => {
    showManualAlarm(data);
  });
  api.onLocationManualResolved?.(() => {
    const wasActive = state.alarmEventActive;
    clearManualAlarm();
    if (wasActive) showBanner("");
    // The bot saves the verified label into the location database. Refresh
    // the editor so the remembered choice is visible immediately.
    loadLocationDatabaseRows();
  });
  api.onComplete((data) => {
    clearManualAlarm();
    setPostingState(false);
    if (data?.summary?.counts) updateCounters(data.summary.counts);
    updateProgressFromCounts(data?.summary?.counts || state.currentCounts);
    setProgress(
      state.currentCounts?.total || state.totalPosts,
      state.currentCounts?.total || state.totalPosts,
      "Batch selesai",
    );
    appendLog("Batch selesai diproses.", "success");
    if (data?.runId) {
      els.runIdLabel.textContent = `Run #${data.runId}`;
      els.btnExportCsv.disabled = false;
      els.btnExportJson.disabled = false;
    }
    if (data?.summary?.counts?.UNCONFIRMED) {
      showBanner(
        `${data.summary.counts.UNCONFIRMED} listing UNCONFIRMED. Ekspor CSV dan periksa daftar listing akun.`,
        "warn",
      );
    }
  });
  api.onCancelled((data) => {
    clearManualAlarm();
    setPostingState(false);
    setProgress(0, state.totalPosts, "Batch dibatalkan");
    appendLog("Batch dihentikan oleh pengguna.", "warn");
    if (data?.runId) els.runIdLabel.textContent = `Run #${data.runId} (dibatalkan)`;
  });
  api.onLocationDatabaseError?.((error) => {
    state.locationChoices = [];
    renderLocationChoices(String(error));
    appendLog(`Gagal memuat database lokasi: ${error}`, "error");
  });
  api.onError((error) => {
    clearManualAlarm();
    setPostingState(false);
    appendLog(`Error: ${error}`, "error");
    setStatus("error", "Proses perlu diperiksa");
    showBanner(`Error: ${error}`, "error");
  });
}

els.btnOpenBrowser.addEventListener("click", async () => {
  if (!api) return;
  els.btnOpenBrowser.disabled = true;
  setStatus("busy", "Membuka browser…");
  try {
    const result = await api.openBrowser();
    if (!result.success)
      throw new Error(result.error || "Browser tidak dapat dibuka.");
    els.btnCloseBrowser.disabled = false;
    appendLog(
      "Browser terbuka. Selesaikan login Facebook secara manual.",
      "warn",
    );
    if (result.isLoggedIn) setLoginState(true);
  } catch (error) {
    appendLog(`Gagal membuka browser: ${error.message}`, "error");
    setStatus("error", "Browser gagal dibuka");
    els.btnOpenBrowser.disabled = false;
  }
});

els.btnCloseBrowser.addEventListener("click", async () => {
  if (!api) return;
  try {
    if (state.isPosting) await api.cancelPost();
    const result = await api.closeBrowser();
    if (!result.success)
      throw new Error(result.error || "Browser tidak dapat ditutup.");
  } catch (error) {
    appendLog(`Gagal menutup browser: ${error.message}`, "error");
  }
});

async function startListing(listing) {
  state.totalPosts = Math.min(
    (listing.locationTargets?.length || listing.locations.length || 1) * listing.loops,
    listing.maxPosts || getMaxPosts(),
  );
  setPostingState(true);
  setProgress(0, state.totalPosts, `Menyiapkan ${state.totalPosts} formulir`);
  setStatus("busy", "Memulai batch…");
  appendLog(
    `Memulai batch: ${state.totalPosts} formulir, ${listing.photos.length} foto.`,
    "info",
  );
  try {
    const result = await api.startPost(listing);
    if (!result.success && !result.cancelled)
      throw new Error(result.error || "Batch gagal dimulai.");
    if (result.cancelled) {
      setPostingState(false);
      appendLog("Batch dibatalkan sebelum selesai.", "warn");
    }
  } catch (error) {
    setPostingState(false);
    appendLog(`Gagal menjalankan batch: ${error.message}`, "error");
  }
}

els.btnPost.addEventListener("click", async () => {
  if (!state.isLoggedIn || state.isPosting) return;
  const validationMessage = validateListing();
  if (validationMessage) {
    appendLog(validationMessage, "error");
    return;
  }
  if (!api) {
    appendLog("electronAPI tidak tersedia.", "error");
    return;
  }
  await startListing(buildListing());
});

els.btnPausePost.addEventListener("click", async () => {
  if (!api || !state.isPosting) return;
  els.btnPausePost.disabled = true;
  try {
    const result = await api.pausePost();
    if (!result.success) throw new Error(result.error || "Batch tidak dapat dijeda.");
    appendLog("Permintaan jeda dikirim.", "warn");
  } catch (error) {
    appendLog(`Gagal menjeda batch: ${error.message}`, "error");
    els.btnPausePost.disabled = false;
  }
});

els.btnCancelPost.addEventListener("click", async () => {
  if (!api || !state.isPosting) return;
  els.btnCancelPost.disabled = true;
  els.btnCancelPost.textContent = "Membatalkan…";
  try {
    const result = await api.cancelPost();
    if (!result.success)
      throw new Error(result.error || "Batch tidak dapat dibatalkan.");
    appendLog(
      "Permintaan pembatalan dikirim. Menyelesaikan tahap aktif…",
      "warn",
    );
  } catch (error) {
    appendLog(`Gagal membatalkan batch: ${error.message}`, "error");
    els.btnCancelPost.disabled = false;
  } finally {
    els.btnCancelPost.textContent = "Batalkan batch";
  }
});

els.btnExportCsv.addEventListener("click", exportCsv);
els.btnExportJson.addEventListener("click", exportJson);

els.btnResumeRun.addEventListener("click", async () => {
  if (!state.resumableRun || state.isPosting || !api) return;
  let summary;
  try {
    summary = JSON.parse(state.resumableRun.listing_summary || "{}");
  } catch {
    appendLog("Ringkasan run terakhir tidak bisa dibaca.", "error");
    return;
  }
  if (!summary.photos?.length) {
    appendLog("Run terakhir tidak menyimpan path foto; isi form lalu jalankan ulang.", "error");
    return;
  }
  const resumeRunId = state.resumableRun.id;
  state.resumableRun = null;
  els.btnResumeRun.hidden = true;
  appendLog(`Melanjutkan run #${resumeRunId}.`, "info");
  await startListing({ ...summary, resumeRunId });
});

async function loadRunHistory() {
  if (!api?.getLatestRun) return;
  try {
    const latest = await api.getLatestRun();
    if (latest && !latest.error) {
      renderRunData(latest);
      setMonitorActive(
        [...state.currentRunItems].reverse().find((item) => item.status !== "QUEUED") || null,
      );
    }
  } catch (error) {
    appendLog(`Gagal memuat riwayat run: ${error.message}`, "error");
  }

  if (!api.getResumableRun) return;
  try {
    const resumable = await api.getResumableRun();
    if (resumable?.run) {
      state.resumableRun = resumable.run;
      els.btnResumeRun.hidden = false;
      appendLog(
        `Run #${resumable.run.id} belum selesai dan dapat dilanjutkan.`,
        "warn",
      );
    }
  } catch {
    /* Resume is optional. */
  }
}

bridgeIpc();
loadAlarmSong();
loadCities()
  .then((loaded) => {
    if (loaded) return loadLocationDatabaseRows();
    return undefined;
  })
  .catch((error) => appendLog(`Gagal memuat database lokasi: ${error.message}`, "error"));
loadRunHistory();

(async () => {
  if (!api) return;
  try {
    const result = await api.checkSession();
    if (result.success && result.isLoggedIn) {
      setLoginState(true);
      appendLog("Sesi login aktif ditemukan.", "success");
    }
  } catch {
    /* Initial status is already rendered. */
  }
})();

window.addEventListener("beforeunload", () =>
  state.photos.forEach((photo) => URL.revokeObjectURL(photo.url)),
);
updateSubcategoryOptions();
updatePairingInfo();
