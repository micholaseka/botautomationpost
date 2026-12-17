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

api?.getSettings?.().then((settings) => {
  if (settings?.maxPosts && els.maxPosts) els.maxPosts.value = settings.maxPosts;
  if (els.showBrowser && typeof settings?.showBrowser === "boolean") {
    els.showBrowser.checked = settings.showBrowser;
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
  return els.location.value.split("/").map((value) => value.trim()).filter(Boolean);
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
els.location.addEventListener("input", updatePairingInfo);
els.loops.addEventListener("input", updatePairingInfo);
els.maxPosts.addEventListener("input", updatePairingInfo);
els.title.addEventListener("input", updatePairingInfo);
els.price.addEventListener("input", updatePairingInfo);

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
  api.onComplete((data) => {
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
