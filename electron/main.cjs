const { app, BrowserWindow, ipcMain, Menu, shell } = require('electron');
const fs = require('fs');
const path = require('path');

// Keep V8 heap lean on Windows 11 while preserving smooth scrolling
app.commandLine.appendSwitch('js-flags', '--max-old-space-size=256');
app.setAppUserModelId('com.pdfviewer.windows11');

/** @type {BrowserWindow | null} */
let mainWindow = null;
/** @type {string[]} */
let pendingPdfPaths = [];

function extractPdfArgs(argv) {
  const results = [];
  for (const arg of argv.slice(app.isPackaged ? 1 : 2)) {
    if (!arg || arg.startsWith('-')) continue;
    const resolved = path.resolve(arg);
    if (resolved.toLowerCase().endsWith('.pdf') && fs.existsSync(resolved)) {
      try {
        if (fs.statSync(resolved).isFile()) {
          results.push(resolved);
        }
      } catch {
        // Ignore unreadable paths
      }
    }
  }
  return results;
}

function readPdfPayload(filePath) {
  try {
    const resolved = path.resolve(filePath);
    if (!resolved.toLowerCase().endsWith('.pdf')) return null;
    if (!fs.existsSync(resolved) || !fs.statSync(resolved).isFile()) return null;
    const buf = fs.readFileSync(resolved);
    return {
      filePath: resolved,
      fileName: path.basename(resolved),
      bytes: new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength),
    };
  } catch (err) {
    console.error('Failed to read PDF:', filePath, err);
    return null;
  }
}

function sendPdfPathsToWindow(paths) {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  for (const p of paths) {
    const payload = readPdfPayload(p);
    if (payload) {
      mainWindow.webContents.send('evince:open-pdf', payload);
    }
  }
}

// Single-instance lock so double-clicking another PDF opens it in a new tab
const gotSingleLock = app.requestSingleInstanceLock();
if (!gotSingleLock) {
  app.quit();
} else {
  pendingPdfPaths = extractPdfArgs(process.argv);

  app.on('second-instance', (_event, argv) => {
    const files = extractPdfArgs(argv);
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
      if (files.length > 0) {
        if (mainWindow.webContents.isLoading()) {
          pendingPdfPaths.push(...files);
        } else {
          sendPdfPathsToWindow(files);
        }
      }
    } else if (files.length > 0) {
      pendingPdfPaths.push(...files);
    }
  });

  app.on('open-file', (event, filePath) => {
    event.preventDefault();
    if (filePath && filePath.toLowerCase().endsWith('.pdf')) {
      if (mainWindow && !mainWindow.webContents.isLoading()) {
        sendPdfPathsToWindow([filePath]);
      } else {
        pendingPdfPaths.push(filePath);
      }
    }
  });

  ipcMain.handle('evince:get-initial-pdfs', () => {
    const items = [];
    while (pendingPdfPaths.length > 0) {
      const next = pendingPdfPaths.shift();
      const payload = readPdfPayload(next);
      if (payload) items.push(payload);
    }
    return items;
  });

  ipcMain.handle('evince:read-pdf-by-path', (_event, filePath) => {
    if (typeof filePath !== 'string') return null;
    return readPdfPayload(filePath);
  });

  function createWindow() {
    Menu.setApplicationMenu(null);

    const icoPath = path.join(__dirname, '..', 'build', 'icon.ico');
    const pngFallbackPath = path.join(__dirname, '..', 'dist', 'pwa-512x512.png');
    const iconPath = fs.existsSync(icoPath)
      ? icoPath
      : fs.existsSync(pngFallbackPath)
        ? pngFallbackPath
        : undefined;
    mainWindow = new BrowserWindow({
      width: 1280,
      height: 820,
      minWidth: 720,
      minHeight: 500,
      title: 'PDF VIEWER',
      icon: iconPath,
      backgroundColor: '#f6f6f7',
      autoHideMenuBar: true,
      webPreferences: {
        preload: path.join(__dirname, 'preload.cjs'),
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: false,
        spellcheck: false,
      },
    });

    // Open external http/https links safely in Windows default browser
    mainWindow.webContents.setWindowOpenHandler(({ url }) => {
      if (url.startsWith('http://') || url.startsWith('https://')) {
        shell.openExternal(url);
      }
      return { action: 'deny' };
    });

    const indexPath = path.join(__dirname, '..', 'dist', 'index.html');
    mainWindow.loadFile(indexPath);

    mainWindow.on('closed', () => {
      mainWindow = null;
    });
  }

  app.whenReady().then(() => {
    createWindow();
    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow();
    });
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
  });
}
