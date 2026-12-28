import { app, BrowserWindow, ipcMain, safeStorage, dialog } from 'electron';
import path from 'path';
import fs from 'node:fs';
import { fileURLToPath } from 'url';
import { AutomationService } from './services/automation.js';
import { openLocationDatabase } from './services/location-db.js';
import { importLocationsFromFile, writeLocationsExport } from './services/location-transfer.js';
import { MAX_POSTS, MAX_TITLE_LENGTH } from './services/listing-utils.js';
import { RunLedger } from './services/run-ledger.js';
import {
    DEFAULT_ALARM_FILENAME,
    clearCustomAlarm,
    readAlarmFile,
    resolveAlarmPath,
    saveCustomAlarm
} from './services/alarm-sound.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// The manual-location alarm must be able to play without a fresh click in the
// Electron window, even while the user is working in Chromium.
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');

let mainWindow = null;
// Each Windows account gets an independent login session. In a packaged app
// this resolves to AppData\Roaming\<app name>, not the installed application.
const userDataDirectory = app.getPath('userData');

let ledger = null;
let ledgerError = '';
try {
    ledger = new RunLedger(path.join(userDataDirectory, 'runs.sqlite'));
} catch (err) {
    ledgerError = err instanceof Error ? err.message : String(err);
}

const marketplaceFieldsPath = app.isPackaged
    ? path.join(process.resourcesPath, 'marketplace-fields.json')
    : path.join(__dirname, '..', 'config', 'marketplace-fields.json');
let marketplaceFields = { categories: {}, conditions: {} };
let marketplaceFieldsError = '';
try {
    marketplaceFields = JSON.parse(fs.readFileSync(marketplaceFieldsPath, 'utf8'));
} catch (err) {
    marketplaceFieldsError = err instanceof Error ? err.message : String(err);
}

const settingsPath = path.join(userDataDirectory, 'settings.json');
const defaultAlarmPath = path.join(__dirname, 'assets', DEFAULT_ALARM_FILENAME);
const customAlarmDirectory = path.join(userDataDirectory, 'alarm-sounds');
const DEFAULT_MAX_POSTS = 100;
const DEFAULT_SHOW_BROWSER = true;
function readSettings() {
    try {
        const value = JSON.parse(fs.readFileSync(settingsPath, 'utf8'));
        return {
            maxPosts: Math.min(MAX_POSTS, Math.max(1, Number.parseInt(value.maxPosts, 10) || DEFAULT_MAX_POSTS)),
            showBrowser: value.showBrowser !== false,
            alarmSongPath: typeof value.alarmSongPath === 'string' ? value.alarmSongPath : '',
            alarmSongName: typeof value.alarmSongName === 'string' ? value.alarmSongName : ''
        };
    } catch {
        return {
            maxPosts: DEFAULT_MAX_POSTS,
            showBrowser: DEFAULT_SHOW_BROWSER,
            alarmSongPath: '',
            alarmSongName: ''
        };
    }
}
function writeSettings(settings) {
    fs.mkdirSync(userDataDirectory, { recursive: true });
    fs.writeFileSync(settingsPath, JSON.stringify(settings), 'utf8');
}
function currentAlarmSelection() {
    return resolveAlarmPath({
        customPath: settings.alarmSongPath,
        customName: settings.alarmSongName,
        defaultPath: defaultAlarmPath
    });
}
function publicSettings() {
    const alarm = currentAlarmSelection();
    return {
        maxPosts: settings.maxPosts,
        showBrowser: settings.showBrowser,
        alarmSongName: alarm.name,
        alarmSongCustom: alarm.custom
    };
}
const settings = readSettings();

const bundledLocationDbPath = app.isPackaged
    ? path.join(process.resourcesPath, 'locations.sqlite')
    : path.join(__dirname, '..', 'data', 'locations.sqlite');
const editableLocationDbPath = app.isPackaged
    ? path.join(userDataDirectory, 'locations.sqlite')
    : bundledLocationDbPath;

let locations = null;
let locationDbError = '';
try {
    if (app.isPackaged && !fs.existsSync(editableLocationDbPath) && fs.existsSync(bundledLocationDbPath)) {
        fs.mkdirSync(userDataDirectory, { recursive: true });
        fs.copyFileSync(bundledLocationDbPath, editableLocationDbPath);
    }
    locations = openLocationDatabase(editableLocationDbPath);
} catch (err) {
    locationDbError = err instanceof Error ? err.message : String(err);
}

const automation = new AutomationService({
    sessionDirectory: userDataDirectory,
    safeStorage,
    ledger,
    maxPostsPerRun: settings.maxPosts,
    showBrowser: settings.showBrowser,
    locations
});

automation.on('security_status', (data) => sendToRenderer('security-status', data));
if (marketplaceFieldsError) {
    setImmediate(() => sendToRenderer('marketplace-fields-error', 'Data kategori Marketplace gagal dimuat.'));
}

function createWindow() {
    mainWindow = new BrowserWindow({
        width: 1100,
        height: 750,
        minWidth: 900,
        minHeight: 600,
        title: 'Marketplace AutoPost Bot 3',
        webPreferences: {
            preload: path.join(__dirname, 'preload.cjs'),
            nodeIntegration: false,
            contextIsolation: true
        }
    });

    // The renderer is a local file. Never let it open a new window or navigate
    // away; all Facebook traffic belongs to Playwright's own browser.
    mainWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    mainWindow.webContents.on('will-navigate', (event, url) => {
        if (url !== mainWindow.webContents.getURL()) event.preventDefault();
    });

    mainWindow.loadFile(path.join(__dirname, 'renderer', 'index.html'));

    mainWindow.on('closed', () => {
        mainWindow = null;
    });
}

function sendToRenderer(channel, ...args) {
    if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send(channel, ...args);
    }
}

automation.on('log', (msg, level = '') => sendToRenderer('bot-log', msg, level));
automation.on('status', (data) => sendToRenderer('bot-status', data));
automation.on('login_status', (data) => sendToRenderer('bot-login-status', data));
automation.on('complete', (data) => sendToRenderer('bot-complete', data));
automation.on('cancelled', (data) => sendToRenderer('bot-cancelled', data));
automation.on('run_started', (data) => sendToRenderer('bot-run-started', data));
automation.on('run_update', (data) => sendToRenderer('bot-run-update', data));
automation.on('batch_paused', (data) => sendToRenderer('bot-batch-paused', data));
automation.on('browser_status', (data) => sendToRenderer('bot-browser-status', data));
automation.on('screenshot', (data) => sendToRenderer('bot-screenshot', data));
automation.on('location_manual_required', (data) => sendToRenderer('location-manual-required', data));
automation.on('location_manual_resolved', (data) => sendToRenderer('location-manual-resolved', data));
automation.on('error', (err) => {
    sendToRenderer('bot-error', typeof err === 'string' ? err : (err.message || 'Unknown error'));
});

function ensureStartPayload(payload) {
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
        throw new Error('Payload listing tidak valid.');
    }
    if (!Array.isArray(payload.photos) || payload.photos.length === 0) {
        throw new Error('Minimal sertakan 1 foto produk.');
    }
    if (payload.photos.length > 200) {
        throw new Error('Jumlah foto melebihi batas 200 file.');
    }
    if (payload.photos.some((photo) => typeof photo !== 'string' || !photo.trim())) {
        throw new Error('Path foto tidak valid.');
    }
    if (typeof payload.title !== 'string' || payload.title.trim().length > MAX_TITLE_LENGTH) {
        throw new Error(`Judul produk tidak valid atau lebih dari ${MAX_TITLE_LENGTH} karakter.`);
    }
    if (typeof payload.description !== 'string' || payload.description.length > 10000) {
        throw new Error('Deskripsi produk lebih dari 10000 karakter.');
    }
    if (Array.isArray(payload.locationTargets) && payload.locationTargets.length > 500) {
        throw new Error('Jumlah lokasi melebihi batas 500 item.');
    }
    if (payload.resumeRunId !== undefined && !Number.isInteger(Number(payload.resumeRunId))) {
        throw new Error('ID run untuk dilanjutkan tidak valid.');
    }
    return payload;
}

ipcMain.handle('open-browser', async () => {
    try {
        await automation.openBrowser();
        return { success: true, isLoggedIn: automation.isLoggedIn };
    } catch (err) {
        return { success: false, error: err.message };
    }
});

ipcMain.handle('close-browser', async () => {
    try {
        await automation.close();
        return { success: true };
    } catch (err) {
        return { success: false, error: err.message };
    }
});

ipcMain.handle('start-post', async (_event, listing) => {
    try {
        const payload = ensureStartPayload(listing);
        const result = await automation.postBatch(payload);
        return { success: true, ...result };
    } catch (err) {
        return { success: false, error: err.message };
    }
});

ipcMain.handle('pause-post', async () => {
    try {
        return { success: true, paused: automation.pauseBatch() };
    } catch (err) {
        return { success: false, error: err.message };
    }
});

ipcMain.handle('cancel-post', async () => {
    try {
        const cancelled = automation.cancelBatch();
        return { success: true, cancelled };
    } catch (err) {
        return { success: false, error: err.message };
    }
});

function locationDatabaseErrorMessage(operation, err) {
    const message = err instanceof Error ? err.message : String(err);
    return `Gagal ${operation} database lokasi: ${message}`;
}

function locationDatabaseError(operation, err) {
    const error = locationDatabaseErrorMessage(operation, err);
    sendToRenderer('locations:error', error);
    throw new Error(error);
}

function runLocationMutation(operation, callback) {
    if (!locations) {
        return {
            success: false,
            error: locationDatabaseErrorMessage(operation, locationDbError)
        };
    }
    try {
        return { success: true, data: callback(locations) };
    } catch (err) {
        return { success: false, error: locationDatabaseErrorMessage(operation, err) };
    }
}

ipcMain.handle('locations:list-cities', () => {
    if (!locations) return locationDatabaseError('memuat kota dari', locationDbError);
    try {
        return locations.listCities();
    } catch (err) {
        return locationDatabaseError('memuat kota dari', err);
    }
});
ipcMain.handle('locations:by-city', (_event, city, kind = 'location') => {
    if (!locations) return locationDatabaseError('memuat pilihan lokasi dari', locationDbError);
    try {
        const databaseKind = kind === 'postal' ? 'postal_code' : 'location';
        return locations.byCity(city, 1000).filter((item) => item.kind === databaseKind);
    } catch (err) {
        return locationDatabaseError('memuat pilihan lokasi dari', err);
    }
});
ipcMain.handle('locations:search', (_event, query) => {
    if (!locations) return locationDatabaseError('mencari di', locationDbError);
    try {
        return locations.search(query);
    } catch (err) {
        return locationDatabaseError('mencari di', err);
    }
});
ipcMain.handle('locations:list', (_event, filters = {}) => {
    if (!locations) return locationDatabaseError('memuat daftar lokasi dari', locationDbError);
    try {
        return locations.listLocations(filters || {});
    } catch (err) {
        return locationDatabaseError('memuat daftar lokasi dari', err);
    }
});
ipcMain.handle('locations:add', (_event, input) =>
    runLocationMutation('menambah lokasi ke', (database) => database.addLocation(input))
);
ipcMain.handle('locations:update', (_event, id, input) =>
    runLocationMutation('mengubah lokasi di', (database) => database.updateLocation(id, input))
);
ipcMain.handle('locations:delete', (_event, id) =>
    runLocationMutation('menghapus lokasi dari', (database) => database.deleteLocation(id))
);
ipcMain.handle('locations:add-city', (_event, input) =>
    runLocationMutation('menambah kota ke', (database) => database.addCity(input))
);
ipcMain.handle('locations:update-city', (_event, id, input) =>
    runLocationMutation('mengubah kota di', (database) => database.updateCity(id, input))
);
ipcMain.handle('locations:delete-city', (_event, id) =>
    runLocationMutation('menghapus kota dari', (database) => database.deleteCity(id))
);

ipcMain.handle('locations:export', async (_event, format = 'csv') => {
    if (!locations) {
        return { success: false, error: locationDatabaseErrorMessage('mengekspor', locationDbError) };
    }
    const normalized = String(format).toLowerCase();
    const extensions = { csv: ['csv'], xlsx: ['xlsx'], db: ['db'] };
    if (!extensions[normalized]) {
        return { success: false, error: `Format ekspor tidak didukung: ${format}.` };
    }
    try {
        const stamp = new Date().toISOString().slice(0, 10);
        const result = await dialog.showSaveDialog(mainWindow, {
            title: 'Ekspor Database Lokasi',
            defaultPath: path.join(app.getPath('documents'), `locations-${stamp}.${normalized}`),
            filters: [
                { name: normalized === 'db' ? 'SQLite Database' : normalized.toUpperCase(), extensions: extensions[normalized] }
            ]
        });
        if (result.canceled || !result.filePath) {
            return { success: true, data: { canceled: true } };
        }
        const data = writeLocationsExport(locations, normalized, result.filePath);
        return { success: true, data };
    } catch (err) {
        return { success: false, error: locationDatabaseErrorMessage('mengekspor', err) };
    }
});

ipcMain.handle('locations:import', async () => {
    if (!locations) {
        return { success: false, error: locationDatabaseErrorMessage('mengimpor', locationDbError) };
    }
    try {
        const picked = await dialog.showOpenDialog(mainWindow, {
            title: 'Impor Database Lokasi',
            properties: ['openFile'],
            filters: [
                { name: 'Database Lokasi (CSV, XLSX, DB)', extensions: ['csv', 'xlsx', 'xls', 'db', 'sqlite', 'sqlite3'] },
                { name: 'CSV', extensions: ['csv'] },
                { name: 'Excel', extensions: ['xlsx', 'xls'] },
                { name: 'SQLite Database', extensions: ['db', 'sqlite', 'sqlite3'] }
            ]
        });
        if (picked.canceled || !picked.filePaths?.length) {
            return { success: true, data: { canceled: true } };
        }
        const filePath = picked.filePaths[0];
        const rows = importLocationsFromFile(filePath);
        if (!rows.length) {
            throw new Error('File tidak berisi data lokasi.');
        }
        const choice = await dialog.showMessageBox(mainWindow, {
            type: 'question',
            title: 'Mode Impor',
            message: `Impor ${rows.length} baris dari ${path.basename(filePath)}?`,
            detail: 'Pilih "Gabung" untuk menambahkan ke data yang ada, atau "Ganti Semua" untuk menghapus database lokasi saat ini lalu mengimpor file.',
            buttons: ['Gabung', 'Ganti Semua', 'Batal'],
            defaultId: 0,
            cancelId: 2
        });
        if (choice.response === 2) {
            return { success: true, data: { canceled: true } };
        }
        const replace = choice.response === 1;
        const stats = locations.importRows(rows, { replace });
        return {
            success: true,
            data: { fileName: path.basename(filePath), replace, ...stats }
        };
    } catch (err) {
        return { success: false, error: locationDatabaseErrorMessage('mengimpor', err) };
    }
});

ipcMain.handle('runs:latest', () => {
    if (!ledger) return { error: ledgerError || 'Ledger run tidak tersedia.' };
    try {
        return ledger.getLatestRun();
    } catch (err) {
        return { error: err.message };
    }
});

ipcMain.handle('runs:resumable', () => {
    if (!ledger) return null;
    try {
        return ledger.findResumableRun();
    } catch {
        return null;
    }
});

ipcMain.handle('runs:csv', (_event, runId) => {
    if (!ledger) return '';
    try {
        return ledger.toCsv(runId);
    } catch {
        return '';
    }
});

ipcMain.handle('marketplace-fields', () => marketplaceFields);
ipcMain.handle('settings:get', () => publicSettings());
ipcMain.handle('settings:set-max-posts', (_event, value) => {
    const maxPosts = Math.min(MAX_POSTS, Math.max(1, Number.parseInt(value, 10) || DEFAULT_MAX_POSTS));
    settings.maxPosts = maxPosts;
    automation.maxPostsPerRun = maxPosts;
    writeSettings(settings);
    return { maxPosts };
});
ipcMain.handle('settings:set-show-browser', (_event, value) => {
    const showBrowser = Boolean(value);
    settings.showBrowser = showBrowser;
    automation.showBrowser = showBrowser;
    writeSettings(settings);
    return { showBrowser };
});
ipcMain.handle('alarm:get-song', async () => {
    try {
        const selection = currentAlarmSelection();
        const song = await readAlarmFile(selection.path);
        return {
            success: true,
            name: selection.custom ? selection.name : song.name,
            custom: selection.custom,
            mimeType: song.mimeType,
            data: song.bytes
        };
    } catch (err) {
        return { success: false, error: err instanceof Error ? err.message : String(err) };
    }
});
ipcMain.handle('alarm:set-song', async (_event, sourcePath) => {
    try {
        if (typeof sourcePath !== 'string' || !sourcePath.trim()) {
            throw new Error('Pilih file lagu alarm terlebih dahulu.');
        }
        const saved = await saveCustomAlarm(sourcePath, customAlarmDirectory);
        settings.alarmSongPath = saved.path;
        settings.alarmSongName = saved.name;
        writeSettings(settings);
        return {
            success: true,
            name: saved.name,
            custom: true,
            mimeType: saved.mimeType
        };
    } catch (err) {
        return { success: false, error: err instanceof Error ? err.message : String(err) };
    }
});
ipcMain.handle('alarm:reset-song', async () => {
    try {
        await clearCustomAlarm(customAlarmDirectory);
        settings.alarmSongPath = '';
        settings.alarmSongName = '';
        writeSettings(settings);
        return {
            success: true,
            name: currentAlarmSelection().name,
            custom: false
        };
    } catch (err) {
        return { success: false, error: err instanceof Error ? err.message : String(err) };
    }
});

ipcMain.handle('security:status', () => ({
    available: Boolean(safeStorage?.isEncryptionAvailable?.()),
}));

ipcMain.handle('check-session', async () => {
    try {
        const isLoggedIn = await automation.checkLoginStatus();
        return { success: true, isLoggedIn };
    } catch {
        return { success: true, isLoggedIn: false };
    }
});

app.whenReady().then(() => {
    try {
        ledger?.recoverInterrupted();
    } catch (err) {
        console.error('Gagal memulihkan run yang terputus:', err);
    }
    createWindow();

    if (locationDbError) {
        dialog.showErrorBox(
            'Database lokasi tidak dapat dibuka',
            `${locationDbError}\n\nJalankan "npm run import:locations" dari root project.`
        );
    }
    if (ledgerError) {
        dialog.showErrorBox(
            'Ledger run tidak dapat dibuka',
            `Riwayat run tidak akan tercatat: ${ledgerError}`
        );
    }

    app.on('activate', () => {
        if (BrowserWindow.getAllWindows().length === 0) {
            createWindow();
        }
    });
});

app.on('window-all-closed', async () => {
    await automation.close();
    if (process.platform !== 'darwin') {
        app.quit();
    }
});

app.on('before-quit', async () => {
    await automation.close();
    try {
        locations?.close();
    } catch {
        /* Location database may already be closed. */
    }
    try {
        ledger?.close();
    } catch {
        /* Ledger may already be closed. */
    }
});
