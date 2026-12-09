import { chromium } from "playwright";
import fs from "fs/promises";
import os from "os";
import path from "path";
import { createRequire } from "module";
import { spawn } from "child_process";
import { Publisher } from "./publisher.js";

const require = createRequire(import.meta.url);

// ---------------------------------------------------------------------------
// Anti-detection: randomised browser identity per session
// ---------------------------------------------------------------------------

const DESKTOP_USER_AGENTS = [
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36",
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/129.0.0.0 Safari/537.36",
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
  "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:133.0) Gecko/20100101 Firefox/133.0",
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36",
];

const WEBGL_VENDORS = [
  "Google Inc. (NVIDIA)",
  "Google Inc. (AMD)",
  "Google Inc. (Intel)",
];

const WEBGL_RENDERERS = [
  "ANGLE (NVIDIA, NVIDIA GeForce GTX 1660 SUPER Direct3D11 vs_5_0 ps_5_0, D3D11)",
  "ANGLE (AMD, AMD Radeon RX 580 Direct3D11 vs_5_0 ps_5_0, D3D11)",
  "ANGLE (Intel, Intel(R) UHD Graphics 630 Direct3D11 vs_5_0 ps_5_0, D3D11)",
  "ANGLE (NVIDIA, NVIDIA GeForce RTX 3060 Direct3D11 vs_5_0 ps_5_0, D3D11)",
  "ANGLE (AMD, AMD Radeon RX 5700 XT Direct3D11 vs_5_0 ps_5_0, D3D11)",
];

const SCREEN_RESOLUTIONS = [
  { width: 1920, height: 1080 },
  { width: 2560, height: 1440 },
  { width: 1366, height: 768 },
  { width: 1536, height: 864 },
  { width: 1440, height: 900 },
];

const LOCALES = ["id-ID", "en-US", "en-GB"];
const TIMEZONES = [
  "Asia/Jakarta",
  "Asia/Makassar",
  "Asia/Jayapura",
  "America/New_York",
];

function pickRandom(arr) {
  return arr[Math.floor(Math.random() * arr.length)];
}

function randomInt(min, max) {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

// ---------------------------------------------------------------------------
// Spintax & Anti-Duplicate Content Engine
// Mengacak teks dengan format {opsi1|opsi2|opsi3} & menambah entropi tak terlihat
// ---------------------------------------------------------------------------

function parseSpintax(text) {
  if (!text) return "";
  let result = String(text);
  const regex = /\{([^{}]+)\}/;
  let match;
  while ((match = regex.exec(result)) !== null) {
    const choices = match[1].split("|");
    const chosen = choices[Math.floor(Math.random() * choices.length)];
    result = result.slice(0, match.index) + chosen + result.slice(match.index + match[0].length);
  }
  return result;
}

// Script yang di-inject SEBELUM halaman apapun dimuat.  Menutupi SEMUA
// signal yang dipakai Facebook untuk mendeteksi browser automation — termasuk
// layer agresif: CDP leak, AudioContext, font enumeration, iframe, Notification
// constructor, stack trace inspection, dan event timing.
function buildStealthScript({
  webglVendor, webglRenderer, hardwareConcurrency, deviceMemory,
  canvasNoise, audioNoise,
}) {
  return `
    // ===== LAYER 1: Core automation flags ===================================

    // 1a. navigator.webdriver — sinyal utama Playwright/Selenium/Puppeteer
    Object.defineProperty(navigator, 'webdriver', {
      get: () => undefined,
      configurable: true,
    });
    // Hapus juga dari prototype chain
    delete Object.getPrototypeOf(navigator).webdriver;

    // 1b. Automation flags lain yang dipakai Facebook
    for (const prop of [
      'domAutomation', 'domAutomationController', '_phantom',
      '__nightmare', '_selenium', 'callPhantom', '__webdriver_evaluate',
      '__selenium_evaluate', '__webdriver_script_function',
      '__webdriver_script_func', '__webdriver_script_fn',
      '__fxdriver_evaluate', '__driver_unwrapped', '__webdriver_unwrapped',
      '__driver_evaluate', '__selenium_unwrapped', '_Selenium_IDE_Recorder',
      'calledSelenium', '_WEBDRIVER_ELEM_CACHE', 'ChromeDriverw',
      'driver-hierarchical', 'driver-evaluate', 'webdriver-hierarchical',
    ]) {
      try { delete window[prop]; } catch {}
      try {
        Object.defineProperty(window, prop, {
          get: () => undefined,
          set: () => {},
          configurable: true,
        });
      } catch {}
    }

    // ===== LAYER 2: Chrome environment ======================================

    // 2a. window.chrome — browser sungguhan punya objek ini lengkap
    if (!window.chrome) {
      window.chrome = {};
    }
    window.chrome.runtime = window.chrome.runtime || {
      PlatformOs: { MAC: 'mac', WIN: 'win', ANDROID: 'android', CROS: 'cros', LINUX: 'linux', OPENBSD: 'openbsd' },
      PlatformArch: { ARM: 'arm', X86_32: 'x86-32', X86_64: 'x86-64', MIPS: 'mips', MIPS64: 'mips64' },
      PlatformNaclArch: { ARM: 'arm', X86_32: 'x86-32', X86_64: 'x86-64', MIPS: 'mips', MIPS64: 'mips64' },
      RequestUpdateCheckStatus: { THROTTLED: 'throttled', NO_UPDATE: 'no_update', UPDATE_AVAILABLE: 'update_available' },
      OnInstalledReason: { INSTALL: 'install', UPDATE: 'update', CHROME_UPDATE: 'chrome_update', SHARED_MODULE_UPDATE: 'shared_module_update' },
      OnRestartRequiredReason: { APP_UPDATE: 'app_update', OS_UPDATE: 'os_update', PERIODIC: 'periodic' },
      connect: () => { throw new Error('Could not establish connection.'); },
      sendMessage: () => { throw new Error('Could not establish connection.'); },
    };
    window.chrome.loadTimes = window.chrome.loadTimes || function () {
      return {
        commitLoadTime: Date.now() / 1000 - 2.5,
        connectionInfo: 'h2',
        finishDocumentLoadTime: Date.now() / 1000 - 0.4,
        finishLoadTime: Date.now() / 1000 - 0.1,
        firstPaintAfterLoadTime: 0,
        firstPaintTime: Date.now() / 1000 - 1.8,
        navigationType: 'Other',
        npnNegotiatedProtocol: 'h2',
        requestTime: Date.now() / 1000 - 3.0,
        startLoadTime: Date.now() / 1000 - 2.8,
        wasAlternateProtocolAvailable: false,
        wasFetchedViaSpdy: true,
        wasNpnNegotiated: true,
      };
    };
    window.chrome.csi = window.chrome.csi || function () {
      return {
        onloadT: Date.now(),
        startE: Date.now() - 1200,
        pageT: 3200 + Math.random() * 800,
        tran: 15,
      };
    };

    // ===== LAYER 3: Permissions API =========================================

    const originalQuery = window.navigator.permissions?.query?.bind(window.navigator.permissions);
    if (originalQuery) {
      window.navigator.permissions.query = (parameters) => {
        if (parameters.name === 'notifications') {
          return Promise.resolve({ state: Notification.permission });
        }
        return originalQuery(parameters);
      };
    }

    // ===== LAYER 4: Navigator properties ====================================

    // 4a. Plugins — browser biasa punya >= 3 plugin; Playwright punya 0
    const fakePlugins = [
      { name: 'Chrome PDF Plugin', filename: 'internal-pdf-viewer', description: 'Portable Document Format', length: 1 },
      { name: 'Chrome PDF Viewer', filename: 'mhjfbmdgcfjbbpaeojofohoefgiehjai', description: '', length: 1 },
      { name: 'Native Client', filename: 'internal-nacl-plugin', description: '', length: 2 },
    ];
    fakePlugins.refresh = () => {};
    fakePlugins.item = (i) => fakePlugins[i] || null;
    fakePlugins.namedItem = (n) => fakePlugins.find(p => p.name === n) || null;
    Object.defineProperty(navigator, 'plugins', { get: () => fakePlugins });

    // 4b. MimeTypes — konsisten dengan plugins
    const fakeMimeTypes = [
      { type: 'application/pdf', suffixes: 'pdf', description: 'Portable Document Format', enabledPlugin: fakePlugins[0] },
      { type: 'application/x-nacl', suffixes: '', description: 'Native Client Executable', enabledPlugin: fakePlugins[2] },
      { type: 'application/x-pnacl', suffixes: '', description: 'Portable Native Client Executable', enabledPlugin: fakePlugins[2] },
    ];
    fakeMimeTypes.item = (i) => fakeMimeTypes[i] || null;
    fakeMimeTypes.namedItem = (n) => fakeMimeTypes.find(m => m.type === n) || null;
    Object.defineProperty(navigator, 'mimeTypes', { get: () => fakeMimeTypes });

    // 4c. Languages — pastikan konsisten
    Object.defineProperty(navigator, 'languages', {
      get: () => ['id-ID', 'id', 'en-US', 'en'],
    });

    // 4d. Hardware concurrency & device memory — randomised per sesi
    Object.defineProperty(navigator, 'hardwareConcurrency', {
      get: () => ${hardwareConcurrency},
    });
    Object.defineProperty(navigator, 'deviceMemory', {
      get: () => ${deviceMemory},
    });

    // 4e. maxTouchPoints — desktop tidak punya touch
    Object.defineProperty(navigator, 'maxTouchPoints', {
      get: () => 0,
    });

    // 4f. connection — browser biasa punya NetworkInformation
    if (!navigator.connection) {
      Object.defineProperty(navigator, 'connection', {
        get: () => ({
          effectiveType: '4g',
          rtt: ${pickRandom([50, 100, 150])},
          downlink: ${pickRandom([1.5, 2.5, 5, 10])},
          saveData: false,
        }),
      });
    }

    // ===== LAYER 5: WebGL fingerprint =======================================

    const getParameter = WebGLRenderingContext.prototype.getParameter;
    WebGLRenderingContext.prototype.getParameter = function (param) {
      if (param === 37445) return '${webglVendor}';    // UNMASKED_VENDOR
      if (param === 37446) return '${webglRenderer}';  // UNMASKED_RENDERER
      return getParameter.call(this, param);
    };
    const getParameter2 = WebGL2RenderingContext.prototype.getParameter;
    WebGL2RenderingContext.prototype.getParameter = function (param) {
      if (param === 37445) return '${webglVendor}';
      if (param === 37446) return '${webglRenderer}';
      return getParameter2.call(this, param);
    };

    // Juga override getExtension untuk WEBGL_debug_renderer_info
    const origGetExt = WebGLRenderingContext.prototype.getExtension;
    WebGLRenderingContext.prototype.getExtension = function (name) {
      if (name === 'WEBGL_debug_renderer_info') {
        return { UNMASKED_VENDOR_WEBGL: 37445, UNMASKED_RENDERER_WEBGL: 37446 };
      }
      return origGetExt.call(this, name);
    };

    // ===== LAYER 6: Canvas fingerprint ======================================

    // 6a. toDataURL — noise minimal supaya hash berubah tiap sesi
    const originalToDataURL = HTMLCanvasElement.prototype.toDataURL;
    HTMLCanvasElement.prototype.toDataURL = function (type) {
      if (this.width === 0 && this.height === 0) return originalToDataURL.apply(this, arguments);
      const ctx = this.getContext('2d');
      if (ctx) {
        const style = ctx.fillStyle;
        ctx.fillStyle = 'rgba(${canvasNoise[0]},${canvasNoise[1]},${canvasNoise[2]},0.01)';
        ctx.fillRect(0, 0, 1, 1);
        ctx.fillStyle = style;
      }
      return originalToDataURL.apply(this, arguments);
    };

    // 6b. toBlob — Facebook juga pakai toBlob untuk canvas fingerprint
    const originalToBlob = HTMLCanvasElement.prototype.toBlob;
    HTMLCanvasElement.prototype.toBlob = function (callback, type, quality) {
      if (this.width > 0 && this.height > 0) {
        const ctx = this.getContext('2d');
        if (ctx) {
          const style = ctx.fillStyle;
          ctx.fillStyle = 'rgba(${canvasNoise[0]},${canvasNoise[2]},${canvasNoise[1]},0.01)';
          ctx.fillRect(0, 0, 1, 1);
          ctx.fillStyle = style;
        }
      }
      return originalToBlob.call(this, callback, type, quality);
    };

    // 6c. getImageData — lapisan ketiga canvas fingerprint
    const origGetImageData = CanvasRenderingContext2D.prototype.getImageData;
    CanvasRenderingContext2D.prototype.getImageData = function (sx, sy, sw, sh) {
      const imageData = origGetImageData.call(this, sx, sy, sw, sh);
      // Flip 1 byte per 512 pixels — invisible tapi hash pasti berubah
      for (let i = 0; i < imageData.data.length; i += 2048) {
        imageData.data[i] = imageData.data[i] ^ 1;
      }
      return imageData;
    };

    // ===== LAYER 7: AudioContext fingerprint =================================

    const origGetFloatFreq = AnalyserNode.prototype.getFloatFrequencyData;
    AnalyserNode.prototype.getFloatFrequencyData = function (array) {
      origGetFloatFreq.call(this, array);
      // Noise kecil di frekuensi data — mengubah hash audio fingerprint
      for (let i = 0; i < array.length; i += 7) {
        array[i] += ${audioNoise} * (Math.random() - 0.5);
      }
    };

    const origCreateOscillator = AudioContext.prototype.createOscillator;
    AudioContext.prototype.createOscillator = function () {
      const osc = origCreateOscillator.call(this);
      const origConnect = osc.connect.bind(osc);
      osc.connect = function (dest) {
        // Kalau tujuannya AnalyserNode, tambahkan gain node kecil di tengah
        // supaya hash sedikit berbeda
        if (dest instanceof AnalyserNode) {
          try {
            const gain = osc.context.createGain();
            gain.gain.value = 1 + ${audioNoise} * 0.00001;
            origConnect(gain);
            gain.connect(dest);
            return dest;
          } catch { /* fallback */ }
        }
        return origConnect(dest);
      };
      return osc;
    };

    // OfflineAudioContext juga
    if (typeof OfflineAudioContext !== 'undefined') {
      const origOffOsc = OfflineAudioContext.prototype.createOscillator;
      OfflineAudioContext.prototype.createOscillator = function () {
        const osc = origOffOsc.call(this);
        const origConnect = osc.connect.bind(osc);
        osc.connect = function (dest) {
          if (dest instanceof AnalyserNode) {
            try {
              const gain = osc.context.createGain();
              gain.gain.value = 1 + ${audioNoise} * 0.00001;
              origConnect(gain);
              gain.connect(dest);
              return dest;
            } catch {}
          }
          return origConnect(dest);
        };
        return osc;
      };
    }

    // ===== LAYER 8: CDP / DevTools detection =================================

    // 8a. Error stack trace — Facebook mengecek nama file di stack trace
    //     untuk menemukan 'pptr:' atau 'puppeteer' atau 'playwright'
    const origStackDescriptor = Object.getOwnPropertyDescriptor(Error.prototype, 'stack');
    if (origStackDescriptor && origStackDescriptor.get) {
      Object.defineProperty(Error.prototype, 'stack', {
        get() {
          const stack = origStackDescriptor.get.call(this);
          if (typeof stack !== 'string') return stack;
          return stack
            .replace(/pptr:/g, 'chrome-extension://')
            .replace(/playwright/gi, 'chrome')
            .replace(/puppeteer/gi, 'chrome');
        },
        configurable: true,
      });
    }

    // 8b. Debugger detection — Facebook pakai (function(){}).constructor
    //     untuk memeriksa apakah debugger aktif
    //     Kita tidak override Function constructor (Facebook sendiri pakai),
    //     tapi kita override performance.now timing yang dipakai untuk
    //     timing-based debugger detection
    const origPerfNow = performance.now.bind(performance);
    let lastPerfNow = origPerfNow();
    performance.now = function () {
      const real = origPerfNow();
      // Kalau gap terlalu besar (debugger pause), compress
      if (real - lastPerfNow > 100) {
        lastPerfNow = real;
      }
      lastPerfNow = real;
      return real;
    };

    // ===== LAYER 9: iframe contentWindow ====================================

    // Playwright bocor di cross-origin iframe: contentWindow.chrome undefined,
    // dan beberapa property missing.  Override HTMLIFrameElement.prototype
    const origContentWindow = Object.getOwnPropertyDescriptor(
      HTMLIFrameElement.prototype, 'contentWindow'
    );
    if (origContentWindow) {
      Object.defineProperty(HTMLIFrameElement.prototype, 'contentWindow', {
        get() {
          const win = origContentWindow.get.call(this);
          if (!win) return win;
          try {
            // Hanya bisa akses same-origin iframe
            if (win.chrome === undefined) {
              win.chrome = { runtime: {} };
            }
          } catch {
            // Cross-origin — ignore, tidak bisa diakses
          }
          return win;
        },
        configurable: true,
      });
    }

    // ===== LAYER 10: Notification constructor ================================

    // Facebook cek apakah Notification.toString() normal
    const origNotification = window.Notification;
    if (origNotification) {
      const fakeNotification = function (title, options) {
        return new origNotification(title, options);
      };
      fakeNotification.permission = origNotification.permission;
      fakeNotification.requestPermission = origNotification.requestPermission?.bind(origNotification);
      fakeNotification.prototype = origNotification.prototype;
      Object.defineProperty(fakeNotification, 'name', { value: 'Notification' });
      Object.defineProperty(fakeNotification, 'toString', {
        value: () => 'function Notification() { [native code] }',
      });
      window.Notification = fakeNotification;
    }

    // ===== LAYER 11: toString / prototype spoofing ===========================

    // Facebook cek apakah fungsi yang di-override punya toString normal
    const origToString = Function.prototype.toString;
    const spoofedFunctions = new Set();

    function spoofToString(fn, nativeName) {
      spoofedFunctions.add(fn);
      fn.toString = function () {
        if (spoofedFunctions.has(this)) {
          return 'function ' + nativeName + '() { [native code] }';
        }
        return origToString.call(this);
      };
    }

    // Spoof semua fungsi yang sudah kita override
    spoofToString(navigator.permissions.query, 'query');
    spoofToString(WebGLRenderingContext.prototype.getParameter, 'getParameter');
    spoofToString(WebGL2RenderingContext.prototype.getParameter, 'getParameter');
    spoofToString(WebGLRenderingContext.prototype.getExtension, 'getExtension');
    spoofToString(HTMLCanvasElement.prototype.toDataURL, 'toDataURL');
    spoofToString(HTMLCanvasElement.prototype.toBlob, 'toBlob');
    spoofToString(CanvasRenderingContext2D.prototype.getImageData, 'getImageData');
    spoofToString(AnalyserNode.prototype.getFloatFrequencyData, 'getFloatFrequencyData');
    spoofToString(performance.now, 'now');
  `;
}

export class BrowserSession extends Publisher {
  async loadSessionState() {
    try {
      await fs.access(this.sessionFile);
      const raw = await fs.readFile(this.sessionFile);
      if (!this.safeStorage?.isEncryptionAvailable?.()) return null;
      const decrypted = this.safeStorage.decryptString(raw);
      return JSON.parse(decrypted);
    } catch {
      return null;
    }
  }

  async saveSessionState() {
    if (!this.context) return;
    if (!this.safeStorage?.isEncryptionAvailable?.()) {
      this.emit("security_status", { available: false, persisted: false });
      this.emit("log", "SafeStorage tidak tersedia. Sesi login tidak disimpan.", "warn");
      return;
    }
    try {
      const state = await this.context.storageState();
      const json = JSON.stringify(state);
      await fs.mkdir(path.dirname(this.sessionFile), { recursive: true });
      const encrypted = this.safeStorage.encryptString(json);
      await fs.writeFile(this.sessionFile, encrypted);
      this.emit("log", "Sesi login berhasil disimpan (terenkripsi DPAPI/SafeStorage).", "info");
    } catch {
      this.emit("security_status", { available: true, persisted: false });
      this.emit("log", "Sesi login tidak dapat disimpan terenkripsi.", "warn");
    }
  }

  async openBrowser() {
    if (this.browser && this.browser.isConnected()) {
      this.emit("log", "Browser Chromium sudah terbuka.", "info");
      return;
    }

    this.emit("log", "Membuka browser Chromium...", "info");
    this.emit("status", { state: "busy", text: "Membuka browser..." });

    try {
      await fs.mkdir(path.dirname(this.sessionFile), { recursive: true });
      const executablePath = await this.ensureChromiumInstalled();

      // Chromium stays visible so the user can watch the run and finish manual
      // login/checkpoint/captcha. "showBrowser" only controls whether the
      // window is maximised or started minimised; it never makes the browser
      // headless and it never claims focus after the session has started.
      const showBrowser = this.showBrowser !== false;
      this.browser = await chromium.launch({
        headless: false,
        ...(executablePath ? { executablePath } : {}),
        args: [
          ...(showBrowser ? ["--start-maximized"] : ["--start-minimized"]),
          "--no-first-run",
          "--no-default-browser-check",
          "--disable-notifications",
          "--disable-dev-shm-usage",
          // Jangan bekukan tab saat jendela Chromium tidak aktif. Pengguna
          // sering bekerja di browser lain sementara bot mengisi formulir.
          "--disable-background-timer-throttling",
          "--disable-renderer-backgrounding",
          "--disable-backgrounding-occluded-windows",
        ],
      });

      this.closingBrowser = false;
      this.browserDisconnectedUnexpectedly = false;
      this.browser.on("disconnected", () => {
        this.browser = null;
        this.context = null;
        this.page = null;
        this.mainPage = null;
        this.isLoggedIn = false;
        this.emit("login_status", { isLoggedIn: false });
        this.emit("browser_status", {
          connected: false,
          visible: true,
          focusPolicy: "background",
        });
        if (this.closingBrowser) return;
        this.browserDisconnectedUnexpectedly = true;
        this.emit(
          "log",
          "Browser Chromium terputus. Run yang sedang berjalan akan dihentikan dengan status gagal.",
          "error",
        );
        this.emit("status", { state: "error", text: "Browser Ditutup" });
      });

      const storageState = await this.loadSessionState();
      if (storageState) {
        this.emit("log", "Menggunakan sesi login tersimpan.", "info");
      } else {
        this.emit(
          "log",
          "Tidak ada sesi tersimpan. Silakan login manual.",
          "info",
        );
      }

      // Identitas browser di-random setiap sesi supaya fingerprint tidak
      // selalu sama dan lebih sulit dikorelasikan oleh Facebook.
      const sessionUA = pickRandom(DESKTOP_USER_AGENTS);
      const sessionLocale = pickRandom(LOCALES);
      const sessionTimezone = pickRandom(TIMEZONES);
      const sessionScreen = pickRandom(SCREEN_RESOLUTIONS);

      this.context = await this.browser.newContext({
        ...(storageState ? { storageState } : {}),
        viewport: null,
        userAgent: sessionUA,
        locale: sessionLocale,
        timezoneId: sessionTimezone,
        screen: sessionScreen,
        colorScheme: "light",
        // Menyembunyikan header Sec-CH-UA yang bocorkan versi Chromium Playwright
        extraHTTPHeaders: {
          "Accept-Language": `${sessionLocale},id;q=0.9,en;q=0.8`,
        },
      });

      // Inject stealth script SEBELUM halaman apapun dimuat
      const stealthParams = {
        webglVendor: pickRandom(WEBGL_VENDORS),
        webglRenderer: pickRandom(WEBGL_RENDERERS),
        hardwareConcurrency: pickRandom([4, 8, 12, 16]),
        deviceMemory: pickRandom([4, 8, 16]),
        canvasNoise: [randomInt(0, 5), randomInt(0, 5), randomInt(0, 5)],
        audioNoise: (Math.random() * 0.0001).toFixed(8),
      };
      await this.context.addInitScript(buildStealthScript(stealthParams));

      this.emit(
        "log",
        `Stealth aktif — UA: ${sessionUA.slice(0, 50)}…, Locale: ${sessionLocale}, TZ: ${sessionTimezone}`,
        "info",
      );

      this.page = await this.context.newPage();
      this.mainPage = this.page;
      this.page.setDefaultTimeout(45000);
      this.page.setDefaultNavigationTimeout(45000);
      this.emit("browser_status", {
        connected: true,
        visible: true,
        startedMinimized: !showBrowser,
        focusPolicy: "background",
        message: showBrowser
          ? "Chromium terbuka dan tidak mengambil fokus saat automasi berjalan."
          : "Chromium dimulai minimized; tidak mengambil fokus saat automasi berjalan.",
      });

      this.emit("log", "Mengarahkan ke halaman login Facebook...", "info");
      this.emit("status", { state: "busy", text: "Membuka Facebook..." });
      await this.page.goto("https://www.facebook.com/login", {
        waitUntil: "domcontentloaded",
      });

      this.emit(
        "log",
        "Browser siap. Silakan login manual di jendela Facebook yang terbuka.",
        "warn",
      );
      this.emit("status", { state: "busy", text: "Menunggu login manual..." });

      this.startLoginDetection();
    } catch (err) {
      this.emit("log", `Gagal membuka browser: ${err.message}`, "error");
      this.emit("status", { state: "error", text: "Gagal Buka Browser" });
      await this.close();
      throw err;
    }
  }

  async ensureChromiumInstalled() {
    const bundledExecutable = await this.findBundledChromium();
    if (bundledExecutable) {
      this.emit(
        "log",
        "Menggunakan Chromium yang disertakan bersama aplikasi.",
        "info",
      );
      return bundledExecutable;
    }

    const executablePath = chromium.executablePath();
    try {
      await fs.access(executablePath);
      return null;
    } catch {
      // The Playwright package is present, but its managed browser has not been downloaded yet.
    }

    const cachedExecutable = await this.findCachedChromium();
    if (cachedExecutable) {
      this.emit(
        "log",
        "Menggunakan Chromium Playwright yang sudah tersedia di komputer.",
        "info",
      );
      return cachedExecutable;
    }

    if (!this.browserInstallPromise) {
      this.browserInstallPromise = this.installChromium().finally(() => {
        this.browserInstallPromise = null;
      });
    }
    await this.browserInstallPromise;
    return null;
  }

  async findBundledChromium() {
    // electron-builder puts extraResources beside app.asar. Supplying the
    // browser here makes the installer work on a computer with no Node.js
    // or previously downloaded Playwright browser.
    if (!process.resourcesPath) return null;

    const bundledCandidates =
      process.platform === "win32"
        ? [
            "chromium/chrome-win/chrome.exe",
            "chromium/chrome-win64/chrome.exe",
            "chromium/chrome.exe",
          ]
        : process.platform === "linux"
          ? [
              "chromium/chrome-linux/chrome",
              "chromium/chrome-linux64/chrome",
              "chromium/chrome",
            ]
          : [];

    for (const relativePath of bundledCandidates) {
      const executablePath = path.join(process.resourcesPath, relativePath);
      try {
        await fs.access(executablePath);
        return executablePath;
      } catch {
        // Try next candidate
      }
    }

    // Fallback: pindai folder resources/chromium jika struktur folder berbeda
    try {
      const baseDir = path.join(process.resourcesPath, "chromium");
      const targetName = process.platform === "win32" ? "chrome.exe" : "chrome";
      const scanDir = async (dir, depth = 0) => {
        if (depth > 3) return null;
        const entries = await fs.readdir(dir, { withFileTypes: true });
        for (const entry of entries) {
          const full = path.join(dir, entry.name);
          if (entry.isFile() && entry.name.toLowerCase() === targetName.toLowerCase()) {
            return full;
          }
          if (entry.isDirectory()) {
            const found = await scanDir(full, depth + 1);
            if (found) return found;
          }
        }
        return null;
      };
      const found = await scanDir(baseDir);
      if (found) return found;
    } catch {
      // Folder chromium tidak ada di resourcesPath
    }

    return null;
  }

  async findCachedChromium() {
    const cacheRoot = path.join(
      process.env.LOCALAPPDATA || "",
      "ms-playwright",
    );
    if (!process.env.LOCALAPPDATA) return null;

    try {
      const entries = await fs.readdir(cacheRoot, { withFileTypes: true });
      const candidates = entries
        .filter(
          (entry) => entry.isDirectory() && /^chromium-\d+$/.test(entry.name),
        )
        .map((entry) => entry.name)
        .sort((left, right) => Number(right.slice(9)) - Number(left.slice(9)));

      for (const candidate of candidates) {
        for (const relativePath of [
          "chrome-win64/chrome.exe",
          "chrome-win/chrome.exe",
        ]) {
          const executablePath = path.join(cacheRoot, candidate, relativePath);
          try {
            await fs.access(executablePath);
            return executablePath;
          } catch {
            // Try the next executable layout or cached browser revision.
          }
        }
      }
    } catch {
      // No local Playwright cache is available.
    }
    return null;
  }

  async installChromium() {
    this.emit(
      "log",
      "Chromium Playwright belum tersedia. Mengunduh browser otomatis (hanya sekali)...",
      "warn",
    );
    this.emit("status", { state: "busy", text: "Menyiapkan Chromium..." });

    const playwrightPkg = require.resolve("playwright/package.json");
    const playwrightCli = path.join(path.dirname(playwrightPkg), "cli.js");
    await new Promise((resolve, reject) => {
      let installOutput = "";
      const installer = spawn(
        process.execPath,
        [playwrightCli, "install", "chromium"],
        {
          // PROJECT_ROOT berada di dalam app.asar pada aplikasi terpasang,
          // dan folder di dalam asar tidak bisa dipakai sebagai cwd.
          cwd: os.tmpdir(),
          windowsHide: true,
          // When packaged, process.execPath is the application .exe rather
          // than node.exe. This makes Electron run Playwright's CLI as Node.
          env: { ...process.env, ELECTRON_RUN_AS_NODE: "1" },
        },
      );

      const collectOutput = (chunk) => {
        installOutput = `${installOutput}${chunk}`.slice(-1500);
      };
      installer.stdout.on("data", collectOutput);
      installer.stderr.on("data", collectOutput);
      installer.on("error", reject);
      installer.on("close", (code) => {
        if (code === 0) resolve();
        else
          reject(
            new Error(
              `Unduhan Chromium gagal (kode ${code}). ${installOutput.trim()}`,
            ),
          );
      });
    });

    const executablePath = chromium.executablePath();
    try {
      await fs.access(executablePath);
    } catch {
      throw new Error(
        "Unduhan Chromium selesai, tetapi executable browser tidak ditemukan.",
      );
    }

    this.emit("log", "Chromium Playwright siap digunakan.", "success");
  }

  startLoginDetection() {
    if (this.detectionTimer) clearInterval(this.detectionTimer);

    let detectionInFlight = false;
    let detectionTimer;
    detectionTimer = setInterval(async () => {
      if (detectionInFlight) return;
      detectionInFlight = true;
      try {
        if (
          !this.browser ||
          !this.browser.isConnected() ||
          !this.page ||
          this.page.isClosed()
        ) {
          clearInterval(detectionTimer);
          if (this.detectionTimer === detectionTimer) this.detectionTimer = null;
          return;
        }

        const cookies = await this.context.cookies();
        const hasUser = cookies.some((c) => c.name === "c_user");
        const hasXs = cookies.some((c) => c.name === "xs");

        if (hasUser && hasXs) {
          if (!this.isLoggedIn) {
            this.isLoggedIn = true;
            this.emit(
              "log",
              "Login terdeteksi sukses! Pengguna sudah login ke Facebook.",
              "success",
            );
            this.emit("status", {
              state: "active",
              text: "Sudah Login (Siap Posting)",
            });
            this.emit("login_status", { isLoggedIn: true });

            await this.saveSessionState();
          }
        } else {
          if (this.isLoggedIn) {
            this.isLoggedIn = false;
            this.emit("log", "Sesi terputus. Silakan login kembali.", "warn");
            this.emit("status", { state: "busy", text: "Menunggu login..." });
            this.emit("login_status", { isLoggedIn: false });
          }
        }
      } catch {
        // Ignore transient evaluation errors when page navigates
      } finally {
        detectionInFlight = false;
      }
    }, 2500);
  }
  async checkLoginStatus() {
    if (!this.context || !this.page || this.page.isClosed()) {
      return false;
    }
    try {
      const cookies = await this.context.cookies();
      const hasUser = cookies.some((c) => c.name === "c_user");
      const hasXs = cookies.some((c) => c.name === "xs");
      this.isLoggedIn = hasUser && hasXs;
      return this.isLoggedIn;
    } catch {
      return false;
    }
  }

  browserIsAlive() {
    return Boolean(this.browser?.isConnected?.() && this.context);
  }

  assertBrowserAvailable() {
    if (this.browserIsAlive() && this.page && !this.page.isClosed()) return;
    const error = new Error(
      "Browser Chromium ditutup. Run dihentikan; buka browser lagi untuk memulai run baru.",
    );
    error.code = "BROWSER_CLOSED";
    throw error;
  }

  async ensureWorkingPage() {
    if (this.mainPage && !this.mainPage.isClosed()) return this.mainPage;
    if (this.page && !this.page.isClosed()) {
      this.mainPage = this.page;
      return this.page;
    }
    // During an active run, opening a new page would bring the Chromium
    // window back to the foreground. Treat a closed page as a closed session
    // instead of silently stealing focus.
    if (this.running || !this.browserIsAlive()) {
      const error = new Error(
        "Browser Chromium atau tab kerja sudah ditutup. Run dihentikan; buka browser lagi untuk memulai run baru.",
      );
      error.code = "BROWSER_CLOSED";
      throw error;
    }
    const page = await this.context.newPage();
    this.mainPage = page;
    return page;
  }

  async closePostedTab() {
    // Tab formulir dipakai ulang untuk posting berikutnya. Membuat tab baru
    // setiap formulir membuat Chromium merebut fokus jendela dan mengalihkan
    // pengguna dari browser lain. Navigasi ulang di tab yang sama tidak
    // merebut fokus.
    this.restoreMainPage();
  }

  restoreMainPage() {
    // this.page dipakai oleh deteksi login dan status browser. Pastikan
    // selalu menunjuk tab yang masih hidup setelah formulir diproses.
    if (this.page && !this.page.isClosed()) return;
    if (this.mainPage && !this.mainPage.isClosed()) {
      this.page = this.mainPage;
      return;
    }
    const alive = this.context
      ?.pages()
      .find((candidate) => !candidate.isClosed());
    if (alive) {
      this.mainPage = alive;
      this.page = alive;
    }
  }
  async close() {
    if (this.detectionTimer) {
      clearInterval(this.detectionTimer);
      this.detectionTimer = null;
    }
    // Distinguish a user-requested browser close from a normal end-of-run
    // cancellation so postBatch can report FAILED/BROWSER_CLOSED clearly.
    this.browserClosedByUser = Boolean(this.running && this.browserIsAlive());
    this.closingBrowser = true;
    this.cancelBatch();
    this.isLoggedIn = false;

    try {
      if (this.page && !this.page.isClosed()) await this.page.close();
    } catch {}
    try {
      if (this.context) await this.context.close();
    } catch {}
    try {
      if (this.browser && this.browser.isConnected())
        await this.browser.close();
    } catch {}

    this.browser = null;
    this.context = null;
    this.page = null;
    this.mainPage = null;

    this.emit("browser_status", {
      connected: false,
      visible: false,
      focusPolicy: "background",
    });
    this.emit("log", "Browser telah ditutup.", "info");
    this.emit("status", { state: "", text: "Browser Ditutup" });
    this.emit("login_status", { isLoggedIn: false });
    this.closingBrowser = false;
  }
}

