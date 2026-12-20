const { app, BrowserWindow, ipcMain, shell } = require('electron');
const path = require('path');
const fsp = require('fs').promises;
const { NativeHost, defaultCacheDir } = require('./lib/native-host');
const { runScript, runStreaming } = require('./lib/powershell');
const { planResolution, planRemoval, nativeMode } = require('./lib/edid');
const { ValorantSwitch } = require('./lib/valorant-switch');
const { prepareWithWindow } = require('./lib/automatic-return');

if (process.platform === 'win32') app.setAppUserModelId('com.bku.snapres');
const gotLock = app.requestSingleInstanceLock();
const host = new NativeHost(defaultCacheDir());

let mainWindow = null;
let addInFlight = false;
let focusTimer = null;
let focusPolling = false;
let displayRevision = 0;
let quitting = false;
let autoReturnInFlight = false;
const valorantSwitch = new ValorantSwitch(host, (state) => {
  if (state.enabled && state.target) scheduleFocusPoll();
  else if (focusTimer) { clearTimeout(focusTimer); focusTimer = null; }
  if (mainWindow && !mainWindow.isDestroyed() && !mainWindow.webContents.isDestroyed())
    mainWindow.webContents.send('valorant-switch-status', state);
}, focusedSnapResHandle, () => setImmediate(() => returnAutomatically().catch(() => {})));

function focusedSnapResHandle() {
  if (!mainWindow || mainWindow.isDestroyed() || !mainWindow.isFocused()) return null;
  const handle = mainWindow.getNativeWindowHandle();
  return handle.length === 8 ? handle.readBigInt64LE().toString() : String(handle.readUInt32LE());
}

function showSnapRes() {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
}

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function scheduleFocusPoll(delay = 0) {
  if (quitting || !valorantSwitch.enabled || !valorantSwitch.target || focusTimer || focusPolling) return;
  focusTimer = setTimeout(pollFocus, delay);
}

async function pollFocus() {
  focusTimer = null;
  focusPolling = true;
  try {
    if (!addInFlight && !autoReturnInFlight) await valorantSwitch.tick();
  } catch (_) {
  } finally {
    focusPolling = false;
    scheduleFocusPoll(valorantSwitch.active ? 150 : 200);
  }
}

async function returnAutomatically() {
  if (autoReturnInFlight || quitting || !valorantSwitch.enabled || !valorantSwitch.target || !mainWindow) return;
  const win = mainWindow;
  if (win.isDestroyed()) return;
  autoReturnInFlight = true;
  try {
    const attempt = () => prepareWithWindow({
      window: win,
      isEnabled: () => !quitting && valorantSwitch.enabled && Boolean(valorantSwitch.target),
      getForeground: () => host.focusState(),
      prepare: (activate, ensureFocused) => valorantSwitch.returnToValorant(
        activate, undefined, true, { ensureFocused, revision: () => displayRevision }
      ),
      activateGame: async (ensureFocused) => {
        let result;
        try { result = await host.activateValorant(); } catch (_) {}
        if (result === 'activated' || result === 'not_found') return result;
        // A fresh child can sometimes obtain focus when the persistent host cannot.
        if (!(await ensureFocused())) return 'cancelled';
        return runScript('return-to-valorant.ps1', [], 10000);
      },
      wait,
    });
    try { if (await attempt()) return; } catch (_) {}
    await wait(500);
    if (!win.isDestroyed() && valorantSwitch.enabled) {
      try { await attempt(); } catch (_) {}
    }
  } finally {
    autoReturnInFlight = false;
    scheduleFocusPoll();
  }
}

if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    showSnapRes();
  });
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 800,
    height: 900,
    minWidth: 460,
    minHeight: 560,
    backgroundColor: '#08090b',
    show: false,
    icon: path.join(__dirname, 'build/icon.ico')
      .replace(`${path.sep}app.asar${path.sep}`, `${path.sep}app.asar.unpacked${path.sep}`),
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      spellcheck: false,
    },
  });

  mainWindow.loadFile(path.join(__dirname, 'app/index.html'));

  let readyToShow = false;
  let contentLoaded = false;
  const reveal = () => {
    if (!readyToShow || !contentLoaded) return;
    if (!mainWindow || mainWindow.isDestroyed()) return;
    mainWindow.show();
    mainWindow.setAlwaysOnTop(true);
    mainWindow.focus();
    setTimeout(() => {
      if (mainWindow && !mainWindow.isDestroyed()) mainWindow.setAlwaysOnTop(false);
    }, 250);
  };
  mainWindow.once('ready-to-show', () => {
    readyToShow = true;
    reveal();
  });
  mainWindow.webContents.once('did-finish-load', () => {
    contentLoaded = true;
    reveal();
  });
  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

app.whenReady().then(() => {
  if (gotLock) {
    const { screen } = require('electron');
    const displayChanged = () => { displayRevision++; };
    screen.on('display-metrics-changed', displayChanged);
    screen.on('display-added', displayChanged);
    screen.on('display-removed', displayChanged);
    createWindow();
    scheduleFocusPoll();
  }
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) createWindow();
});

app.on('will-quit', () => host.stop());
app.on('before-quit', (event) => {
  if (quitting || !gotLock) return;
  event.preventDefault();
  quitting = true;
  clearTimeout(focusTimer);
  valorantSwitch.shutdown().finally(() => app.quit());
});

function toDimension(value) {
  const number = Math.trunc(Number(value));
  return Number.isFinite(number) && number >= 100 && number <= 16384 ? number : null;
}

function availableKeys(context) {
  const keys = new Set();
  const modes = context.modes || [];
  for (let i = 0; i + 2 < modes.length; i += 3) keys.add(`${modes[i]}x${modes[i + 1]}`);
  return [...keys];
}

function hasMode(context, width, height) {
  return availableKeys(context).includes(`${width}x${height}`);
}

ipcMain.handle('apply-resolution', async (_event, width, height) => {
  const w = toDimension(width);
  const h = toDimension(height);
  if (w === null || h === null) return { ok: false, code: null };
  try {
    const code = await valorantSwitch.manualApply(w, h);
    return { ok: code === 0, code };
  } catch (_) {
    return { ok: false, code: null };
  }
});

ipcMain.handle('valorant-switch-enabled', (_event, enabled) =>
  valorantSwitch.setEnabled(enabled === true));
ipcMain.handle('valorant-switch-select', (_event, width, height) => {
  const w = toDimension(width);
  const h = toDimension(height);
  if (w === null || h === null) return { ok: false, ...valorantSwitch.state() };
  return valorantSwitch.select(w, h);
});
ipcMain.handle('valorant-desktop-resolution', async (_event, width, height) => {
  const w = toDimension(width);
  const h = toDimension(height);
  if (w === null || h === null) return { ok: false };
  try {
    const result = await valorantSwitch.desktopApply(w, h);
    return { ok: result.code === 0, ...result, ...valorantSwitch.state() };
  } catch (_) { return { ok: false }; }
});

ipcMain.handle('get-display-context', async () => {
  try {
    const context = await host.context();
    return { ok: true, available: availableKeys(context) };
  } catch (_) {
    return { ok: false, available: [] };
  }
});

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function goNative(hzHint) {
  let confirmed = 0;
  for (let attempt = 0; attempt < 6 && confirmed < 2; attempt++) {
    await sleep(1200);
    let context;
    try {
      context = await host.context();
    } catch (_) {
      continue;
    }
    const native = nativeMode(context);
    if (!native) return;
    const current = context.current || [];
    if (current[0] === native.width && current[1] === native.height) {
      confirmed++;
      continue;
    }
    confirmed = 0;
    try {
      await host.apply(native.width, native.height, hzHint || 0);
    } catch (_) {}
  }
}

async function stableAvailable() {
  let previous = null;
  for (let attempt = 0; attempt < 14; attempt++) {
    try {
      const keys = availableKeys(await host.context()).sort().join('|');
      if (keys && keys === previous) return keys.split('|');
      previous = keys;
    } catch (_) {
      previous = null;
    }
    await sleep(700);
  }
  return null;
}

async function finishOperation(context, fallback) {
  const hz = context.current && context.current[2] > 0 ? context.current[2] : 0;
  await goNative(hz);
  try {
    await host.restoreColor();
    await sleep(1500);
    await host.restoreColor();
  } catch (_) {}
  return (await stableAvailable()) || fallback;
}

async function verifyAdded(width, height) {
  for (let attempt = 0; attempt < 12; attempt++) {
    try {
      const context = await host.context();
      if (hasMode(context, width, height)) return availableKeys(context);
    } catch (_) {}
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  return null;
}

ipcMain.handle('add-resolution', async (event, width, height) => {
  const w = toDimension(width);
  const h = toDimension(height);
  if (w === null || h === null) return { status: 'error' };
  if (addInFlight) return { status: 'busy' };

  addInFlight = true;
  const notify = (stage) => {
    if (!event.sender.isDestroyed()) event.sender.send('add-resolution-progress', stage);
  };

  try {
    let context;
    try {
      context = await host.context();
    } catch (_) {
      return { status: 'error' };
    }

    if (hasMode(context, w, h)) return { status: 'added', available: availableKeys(context) };

    const plan = planResolution(context, w, h);
    if (!plan.ok) return { status: plan.reason };

    host.saveColor().catch(() => {});

    const variants = plan.variants.map((variant) => variant.blocks.join(',')).join('|');
    const outcome = await runStreaming(
      'add-resolution.ps1',
      ['-InstancePath', plan.instancePath, '-EdidVariants', variants, '-Width', String(w), '-Height', String(h)],
      300000,
      (line) => {
        if (line === 'granted') notify('granted');
      }
    );

    if (outcome === 'denied') return { status: 'denied' };
    if (outcome !== 'added') return { status: outcome === 'not_applied' ? 'not_applied' : 'error' };

    notify('verifying');
    const available = await verifyAdded(w, h);
    if (!available) return { status: 'not_applied' };
    return { status: 'added', available: await finishOperation(context, available) };
  } finally {
    addInFlight = false;
  }
});

async function verifyRemoved(width, height) {
  for (let attempt = 0; attempt < 12; attempt++) {
    try {
      const context = await host.context();
      if (!hasMode(context, width, height)) return availableKeys(context);
    } catch (_) {}
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  return null;
}

ipcMain.handle('remove-resolution', async (event, width, height) => {
  const w = toDimension(width);
  const h = toDimension(height);
  if (w === null || h === null) return { status: 'error' };
  if (addInFlight) return { status: 'busy' };

  addInFlight = true;
  const notify = (stage) => {
    if (!event.sender.isDestroyed()) event.sender.send('add-resolution-progress', stage);
  };

  try {
    let context;
    try {
      context = await host.context();
    } catch (_) {
      return { status: 'error' };
    }

    if (!hasMode(context, w, h)) return { status: 'removed', available: availableKeys(context) };

    const plan = planRemoval(context, w, h);
    if (!plan.ok) return { status: plan.reason };

    host.saveColor().catch(() => {});

    const outcome = await runStreaming(
      'add-resolution.ps1',
      [
        '-InstancePath', plan.instancePath,
        '-EdidVariants', plan.clear ? 'clear' : plan.blocks.join(','),
        '-Width', String(w),
        '-Height', String(h),
        '-Remove',
      ],
      300000,
      (line) => {
        if (line === 'granted') notify('granted');
      }
    );

    if (outcome === 'denied') return { status: 'denied' };
    if (outcome !== 'removed') return { status: outcome === 'not_applied' ? 'not_applied' : 'error' };

    notify('verifying');
    const available = await verifyRemoved(w, h);
    if (!available) return { status: 'not_applied' };
    return { status: 'removed', available: await finishOperation(context, available) };
  } finally {
    addInFlight = false;
  }
});

let profilesDir = null;
let profilesWrite = Promise.resolve();

async function profilesFile() {
  if (!profilesDir) {
    profilesDir = path.join(app.getPath('appData'), 'SnapRes');
    await fsp.mkdir(profilesDir, { recursive: true }).catch(() => {});
  }
  return path.join(profilesDir, 'profiles.json');
}

const isDimension = (value) => Number.isFinite(value);

ipcMain.handle('get-profiles', async () => {
  try {
    const data = JSON.parse(await fsp.readFile(await profilesFile(), 'utf-8'));
    if (!Array.isArray(data)) return [];
    return data
      .filter((item) => item && isDimension(item.width) && isDimension(item.height))
      .map((item) => ({ label: `${item.width}x${item.height}`, width: item.width, height: item.height }));
  } catch (_) {
    return [];
  }
});

ipcMain.handle('save-profiles', (_event, profiles) => {
  const cleaned = (Array.isArray(profiles) ? profiles : [])
    .filter((p) => p && isDimension(p.width) && isDimension(p.height))
    .map((p) => ({ width: p.width, height: p.height }));
  profilesWrite = profilesWrite
    .then(async () => fsp.writeFile(await profilesFile(), JSON.stringify(cleaned)))
    .then(() => true)
    .catch(() => false);
  return profilesWrite;
});

ipcMain.handle('open-external', async (_event, url) => {
  try {
    if (typeof url === 'string' && /^https?:\/\/|^mailto:/i.test(url)) {
      await shell.openExternal(url);
      return true;
    }
    return false;
  } catch (_) {
    return false;
  }
});

ipcMain.handle('check-driver-status', async () => {
  const result = await runScript('check-driver-status.ps1', [], 8000);
  return ['enabled', 'disabled', 'not_found'].includes(result) ? result : 'not_found';
});

async function currentHz() {
  try {
    const context = await host.context();
    return context.current && context.current[2] > 0 ? context.current[2] : 0;
  } catch (_) {
    return 0;
  }
}

async function toggleDriver(action) {
  const hz = action === 'Enable' ? await currentHz() : 0;
  const result = await runScript('set-driver-status.ps1', ['-Action', action], 120000);
  const outcome = ['enabled', 'disabled', 'not_found', 'denied', 'error'].includes(result) ? result : 'error';
  if (outcome === 'enabled') await goNative(hz);
  return outcome;
}

ipcMain.handle('disable-driver', () => toggleDriver('Disable'));
ipcMain.handle('enable-driver', () => toggleDriver('Enable'));

ipcMain.handle('fix-scaling', async () => {
  const result = await runScript('fix-scaling.ps1', [], 120000);
  return ['fixed', 'denied', 'error'].includes(result) ? result : 'error';
});
