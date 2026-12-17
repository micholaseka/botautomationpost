const MAX_POSTS = 200;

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

function parseLocationEntries(text) {
  const seen = new Set();
  const entries = [];
  for (const raw of String(text || "").split(/[\/\n]+/)) {
    const value = raw.trim();
    if (!value) continue;
    const key = value.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    entries.push(value);
  }
  return entries;
}

function getLocations() {
  return parseLocationEntries(els.location.value);
}

function getChoiceValues() {
  return new Set(
    state.locationChoices.map((item) => String(item.value).trim().toLowerCase()),
  );
}

function getCustomLocationValues() {
  const choices = getChoiceValues();
  return getLocations().filter((value) => !choices.has(value.toLowerCase()));
}

function getSelectedTargets() {
  const choiceByValue = new Map(
    state.locationChoices.map((item) => [
      String(item.value).trim().toLowerCase(),
      item,
    ]),
  );
  const selectedCity = els.citySelector?.value || "";
  return getLocations().map((value) => {
    const choice = choiceByValue.get(value.toLowerCase());
    if (choice) {
      return {
        value: choice.value,
        kind: choice.kind === "postal_code" ? "postal_code" : "location",
        city: choice.city,
      };
    }
    const looksPostal = /^\d{5}$/.test(value);
    return {
      value,
      kind: looksPostal ? "postal_code" : "location",
      city: selectedCity,
    };
  });
}

function updateChoiceCheckboxes() {
  const selected = new Set(getLocations().map((value) => value.toLowerCase()));
  for (const checkbox of els.locationChoices.querySelectorAll(
    'input[type="checkbox"]',
  )) {
    checkbox.checked = selected.has(checkbox.value.trim().toLowerCase());
  }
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
      const custom = getCustomLocationValues();
      els.location.value = [...values, ...custom].join(" / ");
      renderLocationChoices();
      updatePairingInfo();
    });
    els.locationChoices.appendChild(selectAll);
  }

  const selected = new Set(getLocations().map((value) => value.toLowerCase()));
  const selectedChoices = state.locationChoices.filter((item) =>
    selected.has(String(item.value).trim().toLowerCase()),
  ).length;
  summary.textContent = errorMessage
    ? errorMessage
    : `${selectedChoices} dari ${state.locationChoices.length} lokasi dipilih.`;

  state.locationChoices.forEach((item) => {
    const label = document.createElement("label");
    label.className = "location-choice";
    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.value = item.value;
    checkbox.checked = selected.has(String(item.value).trim().toLowerCase());
    checkbox.addEventListener("change", () => {
      const values = Array.from(
        els.locationChoices.querySelectorAll("input:checked"),
        (input) => input.value,
      );
      const custom = getCustomLocationValues();
      els.location.value = [...values, ...custom].join(" / ");
      renderLocationChoices();
      updatePairingInfo();
    });
    label.append(checkbox, document.createTextNode(` ${item.value}`));
    els.locationChoices.appendChild(label);
  });
  els.locationChoices.dataset.count = String(state.locationChoices.length);
}

async function loadLocationChoices() {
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
  els.location.value = "";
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
els.location.addEventListener("input", () => {
  updateChoiceCheckboxes();
  updatePairingInfo();
});
els.loops.addEventListener("input", updatePairingInfo);
els.maxPosts.addEventListener("input", updatePairingInfo);
els.title.addEventListener("input", updatePairingInfo);
els.price.addEventListener("input", updatePairingInfo);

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
  if (!els.price.value.trim()) return "Harga wajib diisi.";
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

async function loadCities() {
  if (!api?.listCities || !els.citySelector) return;
  let cities;
  try {
    cities = await api.listCities();
  } catch (error) {
    renderLocationChoices(error instanceof Error ? error.message : String(error));
    appendLog(`Gagal memuat database lokasi: ${error.message || error}`, "error");
    return;
  }
  for (const city of cities) {
    const option = document.createElement("option");
    option.value = city.name;
    option.textContent = `${city.name} — ${city.province}`;
    els.citySelector.appendChild(option);
  }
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
loadCities().catch((error) => appendLog(`Gagal memuat database lokasi: ${error.message}`, "error"));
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
