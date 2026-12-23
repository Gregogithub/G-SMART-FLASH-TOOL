import path from 'path';
import { app, BrowserWindow, Menu } from 'electron';
import { AppDatabase } from './database';
import { AdbService } from './services/adb-service';
import { FastbootService } from './services/fastboot-service';
import { IpcController } from './ipc-handlers';
import { AdbExtendedService } from './services/adb-extended-service';
import { AdbAdvancedService } from './services/adb-advanced-service';
import { registerExtendedIpc } from './ipc-extended';

let adbExtended: AdbExtendedService | null = null;

let mainWindow: BrowserWindow | null = null;
let db: AppDatabase | null = null;

async function createMainWindow(): Promise<void> {
  const iconPath = path.join(__dirname, '..', '..', 'assets', 'icon.png');

  mainWindow = new BrowserWindow({
    width: 1380,
    height: 860,
    minWidth: 1120,
    minHeight: 720,
    backgroundColor: '#080c14',
    title: 'G-SMART FLASH — GREG-SMART IMARA TECHNOLOGIES',
    icon: iconPath,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, '..', 'preload', 'index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      allowRunningInsecureContent: false,
    },
  });

  Menu.setApplicationMenu(null);

  mainWindow.once('ready-to-show', () => {
    mainWindow?.show();
  });

  // Prevent arbitrary external navigation inside the Electron shell
  mainWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  mainWindow.webContents.on('will-navigate', (event, url) => {
    if (!url.startsWith('http://localhost:5173') && !url.startsWith('file://')) {
      event.preventDefault();
    }
  });

  const isDev = !app.isPackaged && process.env.NODE_ENV !== 'production';
  if (isDev && process.env.VITE_DEV_SERVER_URL) {
    await mainWindow.loadURL(process.env.VITE_DEV_SERVER_URL);
  } else {
    const indexHtml = path.join(__dirname, '..', '..', 'dist-renderer', 'index.html');
    await mainWindow.loadFile(indexHtml);
  }

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

app.whenReady().then(async () => {
  db = new AppDatabase(app.getPath('userData'));
  await db.init();
  db.addLog('info', 'system', `G-SMART FLASH v${app.getVersion()} started.`);

  const adbService = new AdbService();
  const fastbootService = new FastbootService();
  const ipc = new IpcController(db, adbService, fastbootService, () => mainWindow);
  ipc.registerAll();
  adbExtended = new AdbExtendedService(adbService);
  const adbAdvanced = new AdbAdvancedService(adbService, fastbootService);
  registerExtendedIpc(db, adbExtended, adbAdvanced, () => mainWindow);
  await ipc.refreshToolPaths();

  await createMainWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createMainWindow();
    }
  });
});

app.on('window-all-closed', () => {
  adbExtended?.stopLogcatStream();
  if (db) {
    db.close();
    db = null;
  }
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
