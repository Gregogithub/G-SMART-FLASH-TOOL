import fs from 'fs';
import path from 'path';
import { BrowserWindow, dialog, ipcMain } from 'electron';
import { IPC_CHANNELS } from '../shared/ipc-channels';
import type { OperationRecord } from '../shared/types';
import { AppDatabase } from './database';
import { AdbExtendedService, LogcatLine } from './services/adb-extended-service';
import { AdbAdvancedService } from './services/adb-advanced-service';
import { inspectAndroidImageFile } from './services/firmware-deep-parser';
import { maskSerial } from './security';

/**
 * IPC handlers for Live Logcat, Device File Browser, App Backup/Restore, Wireless ADB,
 * and Advanced Engineering Lab.
 */
export function registerExtendedIpc(
  db: AppDatabase,
  ext: AdbExtendedService,
  adv: AdbAdvancedService,
  getMainWindow: () => BrowserWindow | null
): void {
  const send = (channel: string, payload: unknown) => {
    const win = getMainWindow();
    if (win && !win.isDestroyed()) win.webContents.send(channel, payload);
  };

  const record = (
    op: Pick<OperationRecord, 'operationType' | 'status' | 'summary' | 'details'> & {
      serial?: string | null;
      started: number;
    }
  ) => {
    db.recordOperation({
      timestamp: new Date().toISOString(),
      operationType: op.operationType,
      category: 'adb',
      deviceSerial: op.serial ? maskSerial(op.serial) : null,
      deviceModel: null,
      status: op.status,
      summary: op.summary,
      details: op.details.slice(0, 4000),
      durationMs: Date.now() - op.started,
    });
  };

  // ---------- Live Logcat ----------
  ipcMain.handle(IPC_CHANNELS.LOGCAT_START, (_e, serial: string, clearFirst = false) => {
    ext.startLogcatStream(
      serial,
      (lines: LogcatLine[]) => send(IPC_CHANNELS.LOGCAT_LINES, lines),
      (code) => send(IPC_CHANNELS.LOGCAT_EXIT, { code }),
      { clearFirst: Boolean(clearFirst) }
    );
    return { started: true };
  });

  ipcMain.handle(IPC_CHANNELS.LOGCAT_STOP, () => ({ stopped: ext.stopLogcatStream() }));

  ipcMain.handle(IPC_CHANNELS.LOGCAT_SAVE, async (_e, text: string) => {
    const win = getMainWindow();
    const res = await dialog.showSaveDialog(win || (undefined as unknown as BrowserWindow), {
      title: 'Save Logcat Capture',
      defaultPath: `G-SMART-Logcat-${Date.now()}.txt`,
      filters: [{ name: 'Text Log', extensions: ['txt', 'log'] }],
    });
    if (res.canceled || !res.filePath) return { saved: false };
    fs.writeFileSync(res.filePath, String(text || ''), 'utf8');
    return { saved: true, filePath: res.filePath };
  });

  // ---------- File Browser ----------
  ipcMain.handle(IPC_CHANNELS.FILES_LIST, (_e, serial: string, dir: string) => ext.listDirectory(serial, dir));

  ipcMain.handle(IPC_CHANNELS.FILES_DELETE, async (_e, serial: string, remotePath: string) => {
    const started = Date.now();
    const res = await ext.deleteRemotePath(serial, remotePath);
    record({
      operationType: 'Device File Delete',
      serial,
      started,
      status: res.success ? 'success' : 'failed',
      summary: remotePath,
      details: `${res.stdout}\n${res.stderr}`.trim(),
    });
    return res;
  });

  ipcMain.handle(IPC_CHANNELS.FILES_MKDIR, (_e, serial: string, remotePath: string) =>
    ext.createRemoteDirectory(serial, remotePath)
  );

  // ---------- App Backup / Restore ----------
  ipcMain.handle(IPC_CHANNELS.APPS_BACKUP, async (_e, serial: string, packageName: string) => {
    const started = Date.now();
    const settings = db.getSettings();
    try {
      const res = await ext.backupApp(serial, packageName, settings.backupDirectory);
      record({
        operationType: 'App APK Backup',
        serial,
        started,
        status: 'success',
        summary: `${packageName} v${res.versionName} (${res.files.length} APK)`,
        details: res.files.join('\n'),
      });
      return res;
    } catch (err) {
      record({
        operationType: 'App APK Backup',
        serial,
        started,
        status: 'failed',
        summary: packageName,
        details: (err as Error).message,
      });
      throw err;
    }
  });

  ipcMain.handle(IPC_CHANNELS.APPS_RESTORE, async (_e, serial: string, backupDir: string) => {
    const started = Date.now();
    const res = await ext.restoreApp(serial, backupDir);
    record({
      operationType: 'App APK Restore',
      serial,
      started,
      status: res.success ? 'success' : 'failed',
      summary: path.basename(backupDir),
      details: `${res.stdout}\n${res.stderr}`.trim(),
    });
    return res;
  });

  // ---------- Wireless ADB ----------
  ipcMain.handle(IPC_CHANNELS.WIRELESS_PAIR, async (_e, hostPort: string, code: string) => {
    const started = Date.now();
    const res = await ext.pair(hostPort, code);
    const ok = res.success && /success/i.test(res.stdout);
    record({
      operationType: 'Wireless ADB Pair',
      started,
      status: ok ? 'success' : 'failed',
      summary: hostPort,
      details: `${res.stdout}\n${res.stderr}`.trim(),
    });
    return { ...res, success: ok };
  });

  ipcMain.handle(IPC_CHANNELS.WIRELESS_CONNECT, async (_e, hostPort: string) => {
    const started = Date.now();
    const res = await ext.connect(hostPort);
    record({
      operationType: 'Wireless ADB Connect',
      started,
      status: res.success ? 'success' : 'failed',
      summary: hostPort,
      details: `${res.stdout}\n${res.stderr}`.trim(),
    });
    return res;
  });

  ipcMain.handle(IPC_CHANNELS.WIRELESS_DISCONNECT, (_e, hostPort?: string) => ext.disconnect(hostPort));

  ipcMain.handle(IPC_CHANNELS.WIRELESS_TCPIP, async (_e, serial: string, port: number) => {
    const started = Date.now();
    const res = await ext.enableTcpip(serial, port);
    record({
      operationType: 'Enable ADB over TCP/IP',
      serial,
      started,
      status: res.result.success ? 'success' : 'failed',
      summary: `Port ${port}${res.deviceIp ? ` • Device IP ${res.deviceIp}` : ''}`,
      details: `${res.result.stdout}\n${res.result.stderr}`.trim(),
    });
    return res;
  });

  // ---------- Advanced Engineering Lab ----------
  ipcMain.handle(IPC_CHANNELS.ADV_INSPECT_IMAGE, (_e, filePath: string) => inspectAndroidImageFile(filePath));
  ipcMain.handle(IPC_CHANNELS.ADV_PERF_SNAPSHOT, (_e, serial: string) => adv.getPerformanceSnapshot(serial));
  ipcMain.handle(IPC_CHANNELS.ADV_PARTITION_SNAPSHOT, (_e, serial: string) => adv.getPartitionSnapshot(serial));
  ipcMain.handle(IPC_CHANNELS.ADV_FORWARD_LIST, () => adv.listPortForwards());
  ipcMain.handle(
    IPC_CHANNELS.ADV_FORWARD_ADD,
    (_e, serial: string, localPort: number, remotePort: number, reverse = false) =>
      adv.addPortForward(serial, localPort, remotePort, reverse)
  );
  ipcMain.handle(IPC_CHANNELS.ADV_FORWARD_REMOVE_ALL, (_e, serial: string) => adv.removeAllForwards(serial));
  ipcMain.handle(IPC_CHANNELS.ADV_FASTBOOT_BOOT_IMG, async (_e, serial: string, imagePath: string) => {
    const started = Date.now();
    const res = await adv.fastbootTemporaryBoot(serial, imagePath);
    record({
      operationType: 'Fastboot Temporary RAM Boot',
      serial,
      started,
      status: res.success ? 'success' : 'failed',
      summary: path.basename(imagePath),
      details: `${res.stdout}\n${res.stderr}`.trim(),
    });
    return res;
  });
  ipcMain.handle(
    IPC_CHANNELS.ADV_MULTI_DEVICE_ACTION,
    async (
      _e,
      serials: string[],
      action: 'reboot-system' | 'reboot-recovery' | 'reboot-bootloader' | 'reboot-fastboot' | 'battery-check'
    ) => {
      const started = Date.now();
      const results = await adv.runMultiDeviceAction(serials, action);
      const okCount = results.filter((r) => r.success).length;
      record({
        operationType: `Multi-Device Batch (${action})`,
        started,
        status: okCount > 0 ? 'success' : 'failed',
        summary: `${okCount}/${results.length} device(s) succeeded`,
        details: results.map((r) => `${maskSerial(r.serial)}: ${r.output}`).join('\n'),
      });
      return results;
    }
  );
}
