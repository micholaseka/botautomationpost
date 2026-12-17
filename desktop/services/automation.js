import path from "path";
import { fileURLToPath } from "url";
import { RunController } from "./run-controller.js";
import {
  DEFAULT_CONFIG_PATH,
  loadLocationPriorities,
} from "./location-selector.js";
import {
  clampMaxPosts,
  DEFAULT_MAX_POSTS_PER_RUN,
} from "./listing-utils.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(__dirname, "..", "..");

// Public facade kept for desktop/main.js. Responsibilities live in the
// browser, form, location, publisher, and run-controller modules.
export class AutomationService extends RunController {
  constructor({
    sessionDirectory,
    safeStorage = null,
    ledger = null,
    maxPostsPerRun = DEFAULT_MAX_POSTS_PER_RUN,
    locationConfigPath = DEFAULT_CONFIG_PATH,
    showBrowser = true,
    locations = null,
  } = {}) {
    super();
    this.browser = null;
    // Shared read-write location database. Manual verifications are remembered
    // here so the same target does not trigger the alarm on every run.
    this.locations = locations;
    this.context = null;
    this.page = null;
    // Tab utama (halaman login). Tab ini juga dipakai ulang untuk semua
    // formulir supaya Chromium tidak membuat tab baru di tengah batch.
    this.mainPage = null;
    this.safeStorage = safeStorage;
    this.ledger = ledger;
    this.maxPostsPerRun = clampMaxPosts(maxPostsPerRun);
    this.locationPriorities = loadLocationPriorities(locationConfigPath);
    // Chromium is always visible. This flag only decides whether its window
    // starts maximised or minimised; it never enables headless mode.
    this.showBrowser = showBrowser !== false;
    this.publishAttempted = false;
    this.currentRunItem = null;
    this.pauseRequested = false;
    // Login cookies are personal data. Keep them in Electron's per-user data
    // directory instead of the application bundle, which is read-only after
    // installation and may be copied to another computer.
    this.sessionFile = path.join(
      sessionDirectory || path.join(PROJECT_ROOT, "storage"),
      "sessions",
      "default.json",
    );
    this.isLoggedIn = false;
    this.running = false;
    this.stopRequested = false;
    this.detectionTimer = null;
    this.browserInstallPromise = null;
    this.browserClosedByUser = false;
    this.browserDisconnectedUnexpectedly = false;
    this.closingBrowser = false;
  }
}
