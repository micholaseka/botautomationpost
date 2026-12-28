const { contextBridge, ipcRenderer, webUtils } = require('electron');

contextBridge.exposeInMainWorld('electronAPI', {
    // Invoke (request/response)
    openBrowser: () => ipcRenderer.invoke('open-browser'),
    closeBrowser: () => ipcRenderer.invoke('close-browser'),
    startPost: (listing) => ipcRenderer.invoke('start-post', listing),
    pausePost: () => ipcRenderer.invoke('pause-post'),
    cancelPost: () => ipcRenderer.invoke('cancel-post'),
    checkSession: () => ipcRenderer.invoke('check-session'),
    listCities: () => ipcRenderer.invoke('locations:list-cities'),
    listCityLocations: (city, kind) => ipcRenderer.invoke('locations:by-city', city, kind),
    searchLocations: (query) => ipcRenderer.invoke('locations:search', query),
    listLocations: (filters) => ipcRenderer.invoke('locations:list', filters),
    addLocation: (input) => ipcRenderer.invoke('locations:add', input),
    updateLocation: (id, input) => ipcRenderer.invoke('locations:update', id, input),
    deleteLocation: (id) => ipcRenderer.invoke('locations:delete', id),
    addCity: (input) => ipcRenderer.invoke('locations:add-city', input),
    updateCity: (id, input) => ipcRenderer.invoke('locations:update-city', id, input),
    deleteCity: (id) => ipcRenderer.invoke('locations:delete-city', id),
    exportLocationDatabase: (format) => ipcRenderer.invoke('locations:export', format),
    importLocationDatabase: () => ipcRenderer.invoke('locations:import'),
    getLatestRun: () => ipcRenderer.invoke('runs:latest'),
    getResumableRun: () => ipcRenderer.invoke('runs:resumable'),
    getRunCsv: (runId) => ipcRenderer.invoke('runs:csv', runId),
    getMarketplaceFields: () => ipcRenderer.invoke('marketplace-fields'),
    getSettings: () => ipcRenderer.invoke('settings:get'),
    setMaxPosts: (value) => ipcRenderer.invoke('settings:set-max-posts', value),
    setShowBrowser: (value) => ipcRenderer.invoke('settings:set-show-browser', value),
    getAlarmSong: () => ipcRenderer.invoke('alarm:get-song'),
    setAlarmSong: (filePath) => ipcRenderer.invoke('alarm:set-song', filePath),
    resetAlarmSong: () => ipcRenderer.invoke('alarm:reset-song'),
    getSecurityStatus: () => ipcRenderer.invoke('security:status'),
    onLocationDatabaseError: (callback) => {
        const listener = (_event, error) => callback(error);
        ipcRenderer.on('locations:error', listener);
        return () => ipcRenderer.removeListener('locations:error', listener);
    },
    getFilePath: (file) => webUtils.getPathForFile(file),

    // Listen (events from main)
    onLog: (callback) => {
        const listener = (_event, msg, level) => callback(msg, level);
        ipcRenderer.on('bot-log', listener);
        return () => ipcRenderer.removeListener('bot-log', listener);
    },
    onStatus: (callback) => {
        const listener = (_event, data) => callback(data);
        ipcRenderer.on('bot-status', listener);
        return () => ipcRenderer.removeListener('bot-status', listener);
    },
    onLoginStatus: (callback) => {
        const listener = (_event, data) => callback(data);
        ipcRenderer.on('bot-login-status', listener);
        return () => ipcRenderer.removeListener('bot-login-status', listener);
    },
    onComplete: (callback) => {
        const listener = (_event, data) => callback(data);
        ipcRenderer.on('bot-complete', listener);
        return () => ipcRenderer.removeListener('bot-complete', listener);
    },
    onCancelled: (callback) => {
        const listener = (_event, data) => callback(data);
        ipcRenderer.on('bot-cancelled', listener);
        return () => ipcRenderer.removeListener('bot-cancelled', listener);
    },
    onRunStarted: (callback) => {
        const listener = (_event, data) => callback(data);
        ipcRenderer.on('bot-run-started', listener);
        return () => ipcRenderer.removeListener('bot-run-started', listener);
    },
    onRunUpdate: (callback) => {
        const listener = (_event, data) => callback(data);
        ipcRenderer.on('bot-run-update', listener);
        return () => ipcRenderer.removeListener('bot-run-update', listener);
    },
    onBatchPaused: (callback) => {
        const listener = (_event, data) => callback(data);
        ipcRenderer.on('bot-batch-paused', listener);
        return () => ipcRenderer.removeListener('bot-batch-paused', listener);
    },
    onBrowserStatus: (callback) => {
        const listener = (_event, data) => callback(data);
        ipcRenderer.on('bot-browser-status', listener);
        return () => ipcRenderer.removeListener('bot-browser-status', listener);
    },
    onScreenshot: (callback) => {
        const listener = (_event, data) => callback(data);
        ipcRenderer.on('bot-screenshot', listener);
        return () => ipcRenderer.removeListener('bot-screenshot', listener);
    },
    onLocationManualRequired: (callback) => {
        const listener = (_event, data) => callback(data);
        ipcRenderer.on('location-manual-required', listener);
        return () => ipcRenderer.removeListener('location-manual-required', listener);
    },
    onLocationManualResolved: (callback) => {
        const listener = (_event, data) => callback(data);
        ipcRenderer.on('location-manual-resolved', listener);
        return () => ipcRenderer.removeListener('location-manual-resolved', listener);
    },
    onMarketplaceFieldsError: (callback) => {
        const listener = (_event, message) => callback(message);
        ipcRenderer.on('marketplace-fields-error', listener);
        return () => ipcRenderer.removeListener('marketplace-fields-error', listener);
    },
    onSecurityStatus: (callback) => {
        const listener = (_event, data) => callback(data);
        ipcRenderer.on('security-status', listener);
        return () => ipcRenderer.removeListener('security-status', listener);
    },
    onError: (callback) => {
        const listener = (_event, err) => callback(err);
        ipcRenderer.on('bot-error', listener);
        return () => ipcRenderer.removeListener('bot-error', listener);
    }
});
