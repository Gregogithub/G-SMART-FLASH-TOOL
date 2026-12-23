import fs from 'fs';
import path from 'path';
import { app, BrowserWindow, dialog, ipcMain, shell } from 'electron';
import { IPC_CHANNELS } from '../shared/ipc-channels';
import type {
  AppSettings,
  BatchFlashRequest,
  ConnectedDevice,
  DeviceDetectionResult,
  DeviceHealthStatus,
  DiagnosticReport,
  FlashOperationRequest,
  FlashPrecheck,
  FlashProgressEvent,
  ServiceTicket,
} from '../shared/types';
import { AppDatabase } from './database';
import { AdbService } from './services/adb-service';
import { FastbootService } from './services/fastboot-service';
import { resolvePlatformTool } from './services/tool-resolver';
import { scanWindowsUsbDrivers } from './services/usb-driver-service';
import {
  checkFirmwareCompatibility,
  extractFirmwarePackage,
  inspectFirmwareFile,
} from './services/firmware-service';
import { deepInspectFirmware, parseChecksumSidecar } from './services/firmware-deep-parser';
import { runDeviceDiagnostics } from './services/diagnostics-service';
import {
  inspectMediaTekStatus,
  inspectQualcommStatus,
  inspectSamsungStatus,
} from './services/vendor-service';
import { renderDiagnosticReportHtml, renderServiceTicketHtml } from './services/report-html';
import { APPROVED_ADB_COMMANDS, isValidPartitionName, maskSerial } from './security';

export class IpcController {
  private lastDetection: DeviceDetectionResult | null = null;

  constructor(
    private db: AppDatabase,
    private adb: AdbService,
    private fastboot: FastbootService,
    private getMainWindow: () => BrowserWindow | null
  ) {}

  registerAll(): void {
    // --- App & Dialogs ---
    ipcMain.handle(IPC_CHANNELS.APP_GET_INFO, () => ({
      name: 'G-SMART FLASH',
      developer: 'GREG-SMART IMARA TECHNOLOGIES',
      tagline: 'SMART DEVICE SERVICING & RECOVERY',
      version: app.getVersion(),
      electronVersion: process.versions.electron,
      nodeVersion: process.versions.node,
      platform: process.platform,
      arch: process.arch,
      approvedAdbCommands: APPROVED_ADB_COMMANDS,
    }));

    ipcMain.handle(
      IPC_CHANNELS.APP_SELECT_FILE,
      async (_event, options?: { title?: string; filters?: { name: string; extensions: string[] }[] }) => {
        const win = this.getMainWindow();
        const res = await dialog.showOpenDialog(win || undefined as unknown as BrowserWindow, {
          title: options?.title || 'Select File',
          properties: ['openFile'],
          filters: options?.filters,
        });
        return res.canceled ? null : res.filePaths[0] || null;
      }
    );

    ipcMain.handle(IPC_CHANNELS.APP_SELECT_DIRECTORY, async (_event, title?: string) => {
      const win = this.getMainWindow();
      const res = await dialog.showOpenDialog(win || undefined as unknown as BrowserWindow, {
        title: title || 'Select Directory',
        properties: ['openDirectory', 'createDirectory'],
      });
      return res.canceled ? null : res.filePaths[0] || null;
    });

    ipcMain.handle(
      IPC_CHANNELS.APP_SAVE_FILE,
      async (_event, options: { title?: string; defaultPath?: string; filters?: { name: string; extensions: string[] }[] }) => {
        const win = this.getMainWindow();
        const res = await dialog.showSaveDialog(win || undefined as unknown as BrowserWindow, {
          title: options?.title || 'Save File',
          defaultPath: options?.defaultPath,
          filters: options?.filters,
        });
        return res.canceled ? null : res.filePath || null;
      }
    );

    ipcMain.handle(IPC_CHANNELS.APP_OPEN_PATH, async (_event, targetPath: string) => {
      if (!targetPath || !fs.existsSync(targetPath)) {
        return { success: false, error: 'Target path does not exist.' };
      }
      const err = await shell.openPath(targetPath);
      return { success: !err, error: err || undefined };
    });

    ipcMain.handle(IPC_CHANNELS.APP_OPEN_DEVICE_MANAGER, async () => {
      if (process.platform !== 'win32') {
        return { success: false, error: 'Device Manager is only available on Windows.' };
      }
      const sysRoot = process.env.SystemRoot || 'C:\\Windows';
      const devmgmt = path.join(sysRoot, 'System32', 'devmgmt.msc');
      const err = await shell.openPath(devmgmt);
      return { success: !err, error: err || undefined };
    });

    ipcMain.handle(IPC_CHANNELS.APP_CHECK_UPDATES, async () => {
      return {
        currentVersion: app.getVersion(),
        latestVersion: app.getVersion(),
        updateAvailable: false,
        checkedAt: new Date().toISOString(),
        message: 'You are running G-SMART FLASH v' + app.getVersion() + '. Offline/manual update verification active.',
      };
    });

    // --- Device Detection ---
    ipcMain.handle(IPC_CHANNELS.DEVICE_SCAN, async () => {
      return this.scanDevices();
    });

    ipcMain.handle(IPC_CHANNELS.DEVICE_GET_HISTORY, () => this.db.getDeviceHistory());
    ipcMain.handle(IPC_CHANNELS.DEVICE_GET_PROFILES, () => this.db.getDeviceProfiles());

    // --- ADB Toolkit ---
    ipcMain.handle(IPC_CHANNELS.ADB_GET_PROPERTIES, async (_event, serial: string) => {
      return this.adb.getDeviceProperties(serial);
    });

    ipcMain.handle(
      IPC_CHANNELS.ADB_REBOOT,
      async (_event, serial: string, target: 'system' | 'recovery' | 'bootloader' | 'fastboot') => {
        const started = Date.now();
        const res = await this.adb.reboot(serial, target);
        this.db.recordOperation({
          timestamp: new Date().toISOString(),
          operationType: `ADB Reboot (${target})`,
          category: 'adb',
          deviceSerial: maskSerial(serial),
          deviceModel: this.findDeviceModel(serial),
          status: res.success ? 'success' : 'failed',
          summary: res.success ? `Sent reboot (${target}) command` : `Reboot (${target}) failed`,
          details: res.stderr || res.stdout || res.command,
          durationMs: Date.now() - started,
        });
        return res;
      }
    );

    ipcMain.handle(IPC_CHANNELS.ADB_INSTALL_APK, async (_event, serial: string, apkPath: string) => {
      const started = Date.now();
      const res = await this.adb.installApk(serial, apkPath);
      this.db.recordOperation({
        timestamp: new Date().toISOString(),
        operationType: 'ADB Install APK',
        category: 'adb',
        deviceSerial: maskSerial(serial),
        deviceModel: this.findDeviceModel(serial),
        status: res.success ? 'success' : 'failed',
        summary: res.success
          ? `Installed ${path.basename(apkPath)}`
          : `Failed to install ${path.basename(apkPath)}`,
        details: `${res.stdout}\n${res.stderr}`.trim(),
        durationMs: Date.now() - started,
      });
      return res;
    });

    ipcMain.handle(
      IPC_CHANNELS.ADB_LIST_PACKAGES,
      async (_event, serial: string, thirdPartyOnly = true) => {
        return this.adb.listPackages(serial, thirdPartyOnly);
      }
    );

    ipcMain.handle(
      IPC_CHANNELS.ADB_UNINSTALL_APP,
      async (_event, serial: string, packageName: string) => {
        const started = Date.now();
        const res = await this.adb.uninstallPackage(serial, packageName);
        this.db.recordOperation({
          timestamp: new Date().toISOString(),
          operationType: 'ADB Uninstall Package',
          category: 'adb',
          deviceSerial: maskSerial(serial),
          deviceModel: this.findDeviceModel(serial),
          status: res.success ? 'success' : 'failed',
          summary: res.success ? `Uninstalled ${packageName}` : `Failed to uninstall ${packageName}`,
          details: `${res.stdout}\n${res.stderr}`.trim(),
          durationMs: Date.now() - started,
        });
        return res;
      }
    );

    ipcMain.handle(
      IPC_CHANNELS.ADB_PUSH_FILE,
      async (_event, serial: string, localPath: string, remotePath: string) => {
        const started = Date.now();
        const res = await this.adb.pushFile(serial, localPath, remotePath);
        this.db.recordOperation({
          timestamp: new Date().toISOString(),
          operationType: 'ADB Push File',
          category: 'adb',
          deviceSerial: maskSerial(serial),
          deviceModel: this.findDeviceModel(serial),
          status: res.success ? 'success' : 'failed',
          summary: `${path.basename(localPath)} → ${remotePath}`,
          details: `${res.stdout}\n${res.stderr}`.trim(),
          durationMs: Date.now() - started,
        });
        return res;
      }
    );

    ipcMain.handle(
      IPC_CHANNELS.ADB_PULL_FILE,
      async (_event, serial: string, remotePath: string, localPath: string) => {
        const started = Date.now();
        const res = await this.adb.pullFile(serial, remotePath, localPath);
        this.db.recordOperation({
          timestamp: new Date().toISOString(),
          operationType: 'ADB Pull File',
          category: 'adb',
          deviceSerial: maskSerial(serial),
          deviceModel: this.findDeviceModel(serial),
          status: res.success ? 'success' : 'failed',
          summary: `${remotePath} → ${path.basename(localPath)}`,
          details: `${res.stdout}\n${res.stderr}`.trim(),
          durationMs: Date.now() - started,
        });
        return res;
      }
    );

    ipcMain.handle(
      IPC_CHANNELS.ADB_RUN_APPROVED_COMMAND,
      async (_event, serial: string, commandId: string) => {
        const started = Date.now();
        const res = await this.adb.runApprovedCommand(serial, commandId);
        this.db.recordOperation({
          timestamp: new Date().toISOString(),
          operationType: `ADB Command (${commandId})`,
          category: 'adb',
          deviceSerial: maskSerial(serial),
          deviceModel: this.findDeviceModel(serial),
          status: res.success ? 'success' : 'failed',
          summary: res.command,
          details: (res.stdout || res.stderr).slice(0, 2000),
          durationMs: Date.now() - started,
        });
        return res;
      }
    );

    ipcMain.handle(IPC_CHANNELS.ADB_SIDELOAD, async (_event, serial: string, otaZipPath: string) => {
      const started = Date.now();
      const win = this.getMainWindow();
      const res = await this.adb.sideloadOta(serial, otaZipPath, (ev) => {
        if (win && !win.isDestroyed()) {
          win.webContents.send(IPC_CHANNELS.ADB_SIDELOAD_PROGRESS, ev);
        }
      });
      this.db.recordOperation({
        timestamp: new Date().toISOString(),
        operationType: 'ADB Sideload OTA',
        category: 'adb',
        deviceSerial: maskSerial(serial),
        deviceModel: this.findDeviceModel(serial),
        status: res.success ? 'success' : 'failed',
        summary: `Sideload ${path.basename(otaZipPath)}`,
        details: res.output.slice(0, 4000),
        durationMs: Date.now() - started,
      });
      return res;
    });

    ipcMain.handle(IPC_CHANNELS.ADB_SCREENSHOT, async (_event, serial: string) => {
      return this.adb.captureScreenshot(serial);
    });

    ipcMain.handle(
      IPC_CHANNELS.ADB_LOGCAT,
      async (
        _event,
        serial: string,
        options: { level?: 'V' | 'D' | 'I' | 'W' | 'E' | 'F'; lines?: number; filterText?: string }
      ) => {
        return this.adb.captureLogcat(serial, options || {});
      }
    );

    ipcMain.handle(IPC_CHANNELS.ADB_BUGREPORT, async (_event, serial: string) => {
      const win = this.getMainWindow();
      const saveRes = await dialog.showSaveDialog(win || (undefined as unknown as BrowserWindow), {
        title: 'Save Android Bugreport Archive',
        defaultPath: `G-SMART-Bugreport-${Date.now()}.zip`,
        filters: [{ name: 'ZIP Archive', extensions: ['zip'] }],
      });
      if (saveRes.canceled || !saveRes.filePath) return { canceled: true };
      const started = Date.now();
      const res = await this.adb.captureBugreport(serial, saveRes.filePath);
      this.db.recordOperation({
        timestamp: new Date().toISOString(),
        operationType: 'ADB Bugreport Capture',
        category: 'adb',
        deviceSerial: maskSerial(serial),
        deviceModel: this.findDeviceModel(serial),
        status: res.success ? 'success' : 'failed',
        summary: path.basename(saveRes.filePath),
        details: `${res.stdout}\n${res.stderr}`.trim(),
        durationMs: Date.now() - started,
      });
      return { canceled: false, filePath: saveRes.filePath, ...res };
    });

    ipcMain.handle(
      IPC_CHANNELS.ADB_BACKUP_USER_DATA,
      async (_event, serial: string, folders: string[]) => {
        const started = Date.now();
        const settings = this.db.getSettings();
        const res = await this.adb.backupUserData(serial, settings.backupDirectory, folders);
        const okCount = res.results.filter((r) => r.success).length;
        this.db.recordOperation({
          timestamp: new Date().toISOString(),
          operationType: 'Pre-Flash User Data Backup',
          category: 'adb',
          deviceSerial: maskSerial(serial),
          deviceModel: this.findDeviceModel(serial),
          status: okCount > 0 ? 'success' : 'failed',
          summary: `Backed up ${okCount}/${res.results.length} folder(s) to ${path.basename(res.backupPath)}`,
          details: res.results.map((r) => `${r.folder}: ${r.detail}`).join('\n'),
          durationMs: Date.now() - started,
        });
        return res;
      }
    );

    // --- Fastboot Toolkit ---
    ipcMain.handle(IPC_CHANNELS.FASTBOOT_GET_VARS, async (_event, serial: string) => {
      return this.fastboot.getVars(serial);
    });

    ipcMain.handle(IPC_CHANNELS.FASTBOOT_GET_PARTITIONS, async (_event, serial: string) => {
      return this.fastboot.getLivePartitions(serial);
    });

    ipcMain.handle(IPC_CHANNELS.FASTBOOT_ERASE, async (_event, serial: string, partition: string) => {
      const started = Date.now();
      const res = await this.fastboot.erasePartition(serial, partition);
      this.db.recordOperation({
        timestamp: new Date().toISOString(),
        operationType: `Fastboot Erase (${partition})`,
        category: 'fastboot',
        deviceSerial: maskSerial(serial),
        deviceModel: this.findDeviceModel(serial),
        status: res.success ? 'success' : 'failed',
        summary: res.success ? `Erased ${partition}` : `Erase ${partition} failed`,
        details: `${res.stdout}\n${res.stderr}`.trim(),
        durationMs: Date.now() - started,
      });
      return res;
    });

    ipcMain.handle(IPC_CHANNELS.FASTBOOT_SLOT_INFO, async (_event, serial: string) => {
      return this.fastboot.getSlotInfo(serial);
    });

    ipcMain.handle(IPC_CHANNELS.FASTBOOT_SET_ACTIVE_SLOT, async (_event, serial: string, slot: 'a' | 'b') => {
      const started = Date.now();
      const res = await this.fastboot.setActiveSlot(serial, slot);
      this.db.recordOperation({
        timestamp: new Date().toISOString(),
        operationType: `Fastboot Set Active Slot (${slot.toUpperCase()})`,
        category: 'fastboot',
        deviceSerial: maskSerial(serial),
        deviceModel: this.findDeviceModel(serial),
        status: res.success ? 'success' : 'failed',
        summary: res.success ? `Active slot switched to ${slot.toUpperCase()}` : `Slot switch failed`,
        details: `${res.stdout}\n${res.stderr}`.trim(),
        durationMs: Date.now() - started,
      });
      return res;
    });

    ipcMain.handle(
      IPC_CHANNELS.FASTBOOT_REBOOT,
      async (_event, serial: string, target: 'system' | 'bootloader' | 'recovery' | 'fastboot') => {
        const started = Date.now();
        const res = await this.fastboot.reboot(serial, target);
        this.db.recordOperation({
          timestamp: new Date().toISOString(),
          operationType: `Fastboot Reboot (${target})`,
          category: 'fastboot',
          deviceSerial: maskSerial(serial),
          deviceModel: this.findDeviceModel(serial),
          status: res.success ? 'success' : 'failed',
          summary: res.success ? `Fastboot reboot (${target}) sent` : `Fastboot reboot failed`,
          details: `${res.stdout}\n${res.stderr}`.trim(),
          durationMs: Date.now() - started,
        });
        return res;
      }
    );

    ipcMain.handle(
      IPC_CHANNELS.FASTBOOT_PRECHECK,
      async (_event, serial: string, firmwareId: number, partition: string): Promise<FlashPrecheck> => {
        return this.runFlashPrecheck(serial, firmwareId, partition);
      }
    );

    ipcMain.handle(IPC_CHANNELS.FASTBOOT_FLASH, async (_event, req: FlashOperationRequest) => {
      if (!req.userConfirmed || !req.wipeDataWarningAcknowledged) {
        throw new Error('Explicit user confirmation and data-loss warning acknowledgment are required.');
      }

      const precheck = await this.runFlashPrecheck(req.serial, req.firmwareId, req.partition);
      if (!precheck.canProceed) {
        throw new Error(`Pre-flash checks blocked operation: ${precheck.blockers.join(' ')}`);
      }

      const fw = this.db.getFirmwareById(req.firmwareId);
      if (!fw) throw new Error('Selected firmware package not found in library.');

      let imagePath = fw.filePath;
      if (fw.format === 'zip') {
        if (!req.imageEntryPath) {
          throw new Error('Select a specific .img entry from the ZIP package or extract it before flashing.');
        }
        const extractDir = path.join(app.getPath('temp'), 'gsmart-flash-stage', String(fw.id));
        const extractedFiles = await extractFirmwarePackage(fw, extractDir);
        const match = extractedFiles.find((f) =>
          f.replace(/\\/g, '/').endsWith(req.imageEntryPath!.replace(/\\/g, '/'))
        );
        if (!match) throw new Error(`Image entry "${req.imageEntryPath}" not found after extraction.`);
        imagePath = match;
      }

      const started = Date.now();
      const op = this.db.recordOperation({
        timestamp: new Date().toISOString(),
        operationType: `Fastboot Flash (${req.partition})`,
        category: 'fastboot',
        deviceSerial: maskSerial(req.serial),
        deviceModel: this.findDeviceModel(req.serial),
        status: 'running',
        summary: `Flashing ${path.basename(imagePath)} → ${req.partition}`,
        details: '',
        durationMs: 0,
      });

      const win = this.getMainWindow();
      const emit = (ev: FlashProgressEvent) => {
        if (win && !win.isDestroyed()) {
          win.webContents.send(IPC_CHANNELS.FASTBOOT_PROGRESS, ev);
        }
      };

      const result = await this.fastboot.flashPartition(op.id, req.serial, req.partition, imagePath, emit);

      this.db.updateOperation(op.id, {
        status: result.success ? 'success' : 'failed',
        details: result.output.slice(0, 4000),
        durationMs: Date.now() - started,
      });

      this.db.addLog(
        result.success ? 'info' : 'error',
        'fastboot',
        `Flash ${req.partition} on ${maskSerial(req.serial)}: ${result.success ? 'SUCCESS' : 'FAILED'}`
      );

      return { ...result, operationId: op.id };
    });

    ipcMain.handle(IPC_CHANNELS.FASTBOOT_CANCEL, () => {
      return { cancelled: this.fastboot.cancelActiveFlash() };
    });

    ipcMain.handle(IPC_CHANNELS.FASTBOOT_BATCH_FLASH, async (_event, req: BatchFlashRequest) => {
      if (!req.userConfirmed || !req.wipeDataWarningAcknowledged) {
        throw new Error('Explicit user confirmation and data-loss acknowledgment are required.');
      }
      if (!req.items || req.items.length === 0) {
        throw new Error('Select at least one partition image for batch flashing.');
      }

      const fw = this.db.getFirmwareById(req.firmwareId);
      if (!fw || fw.format !== 'zip') {
        throw new Error('Batch flashing requires a verified ZIP firmware package from the library.');
      }

      for (const item of req.items) {
        const pre = await this.runFlashPrecheck(req.serial, req.firmwareId, item.partition);
        if (!pre.canProceed) {
          throw new Error(`Batch flash blocked for "${item.partition}": ${pre.blockers.join(' ')}`);
        }
      }

      const extractDir = path.join(app.getPath('temp'), 'gsmart-batch-stage', String(fw.id));
      const extractedFiles = await extractFirmwarePackage(fw, extractDir);

      const started = Date.now();
      const op = this.db.recordOperation({
        timestamp: new Date().toISOString(),
        operationType: `Fastboot Batch Flash (${req.items.length} partitions)`,
        category: 'fastboot',
        deviceSerial: maskSerial(req.serial),
        deviceModel: this.findDeviceModel(req.serial),
        status: 'running',
        summary: `Batch flashing ${req.items.map((i) => i.partition).join(', ')}`,
        details: '',
        durationMs: 0,
      });

      const win = this.getMainWindow();
      const emit = (ev: FlashProgressEvent) => {
        if (win && !win.isDestroyed()) {
          win.webContents.send(IPC_CHANNELS.FASTBOOT_PROGRESS, ev);
        }
      };

      let combinedOutput = '';
      let allSuccess = true;
      for (let idx = 0; idx < req.items.length; idx++) {
        const item = req.items[idx];
        const match = extractedFiles.find((f) =>
          f.replace(/\\/g, '/').endsWith(item.imageEntryPath.replace(/\\/g, '/'))
        );
        if (!match) {
          allSuccess = false;
          combinedOutput += `\n[ERROR] Missing extracted entry: ${item.imageEntryPath}`;
          break;
        }
        const res = await this.fastboot.flashPartition(op.id, req.serial, item.partition, match, (ev) => {
          const overallProgress = Math.round(((idx + ev.progress / 100) / req.items.length) * 100);
          emit({
            ...ev,
            stage: `[${idx + 1}/${req.items.length}] ${item.partition}: ${ev.stage}`,
            progress: overallProgress,
            done: false,
          });
        });
        combinedOutput += `\n--- ${item.partition} ---\n${res.output}`;
        if (!res.success) {
          allSuccess = false;
          break;
        }
      }

      emit({
        operationId: op.id,
        stage: allSuccess ? 'Batch Flash Completed Successfully' : 'Batch Flash Failed',
        progress: 100,
        logLine: allSuccess
          ? `Successfully flashed ${req.items.length} partition(s).`
          : 'Batch flashing stopped due to an error.',
        level: allSuccess ? 'success' : 'error',
        cancellable: false,
        done: true,
        success: allSuccess,
      });

      this.db.updateOperation(op.id, {
        status: allSuccess ? 'success' : 'failed',
        details: combinedOutput.slice(0, 6000),
        durationMs: Date.now() - started,
      });

      return { success: allSuccess, output: combinedOutput, operationId: op.id };
    });

    // --- Firmware Manager ---
    ipcMain.handle(IPC_CHANNELS.FIRMWARE_LIST, () => this.db.listFirmware());

    ipcMain.handle(IPC_CHANNELS.FIRMWARE_IMPORT, async (_event, filePath: string) => {
      const started = Date.now();
      const inspected = await inspectFirmwareFile(filePath);
      const saved = this.db.saveFirmware(inspected);
      this.db.recordOperation({
        timestamp: new Date().toISOString(),
        operationType: 'Import Firmware Package',
        category: 'firmware',
        deviceSerial: null,
        deviceModel: saved.targetModel,
        status: saved.checksumVerified ? 'success' : 'failed',
        summary: `Imported ${saved.name} (${saved.format.toUpperCase()})`,
        details: `SHA-256: ${saved.sha256}\nWarnings: ${saved.warnings.join('; ') || 'None'}`,
        durationMs: Date.now() - started,
      });
      this.db.addLog('info', 'firmware', `Imported firmware package: ${saved.name}`);
      return saved;
    });

    ipcMain.handle(IPC_CHANNELS.FIRMWARE_VERIFY_CHECKSUM, async (_event, id: number, expectedHash?: string) => {
      const fw = this.db.getFirmwareById(id);
      if (!fw) throw new Error('Firmware package not found.');
      const reInspected = await inspectFirmwareFile(fw.filePath);
      let verified = reInspected.checksumVerified && reInspected.sha256 === fw.sha256;
      if (expectedHash && expectedHash.trim()) {
        const clean = expectedHash.trim().toLowerCase();
        verified = verified && (reInspected.sha256.toLowerCase() === clean || reInspected.md5?.toLowerCase() === clean);
      }
      this.db.updateFirmwareChecksum(id, verified);
      return {
        verified,
        sha256: reInspected.sha256,
        md5: reInspected.md5,
        warnings: reInspected.warnings,
      };
    });

    ipcMain.handle(IPC_CHANNELS.FIRMWARE_CHECK_COMPATIBILITY, (_event, firmwareId: number, serial: string | null) => {
      const fw = this.db.getFirmwareById(firmwareId);
      if (!fw) throw new Error('Firmware package not found.');
      const device = serial ? this.findDevice(serial) : null;
      return checkFirmwareCompatibility(fw, device);
    });

    ipcMain.handle(IPC_CHANNELS.FIRMWARE_DELETE, (_event, id: number) => {
      this.db.deleteFirmware(id);
      return { deleted: true };
    });

    ipcMain.handle(IPC_CHANNELS.FIRMWARE_DEEP_INSPECT, (_event, id: number) => {
      const fw = this.db.getFirmwareById(id);
      if (!fw) throw new Error('Firmware package not found.');
      return deepInspectFirmware(fw.filePath);
    });

    ipcMain.handle(IPC_CHANNELS.FIRMWARE_VERIFY_SIDECAR, async (_event, id: number, sidecarPath: string) => {
      const fw = this.db.getFirmwareById(id);
      if (!fw) throw new Error('Firmware package not found.');
      if (!sidecarPath || !fs.existsSync(sidecarPath)) {
        throw new Error('Selected checksum file does not exist.');
      }
      const parsed = parseChecksumSidecar(fs.readFileSync(sidecarPath, 'utf8'), fw.name);
      if (!parsed) {
        return {
          matched: false,
          verified: false,
          algorithm: null,
          expectedHash: null,
          actualHash: fw.sha256,
          message: `No matching SHA-256 or MD5 entry for "${fw.name}" found in ${path.basename(sidecarPath)}.`,
        };
      }
      const actual = parsed.algorithm === 'sha256' ? fw.sha256.toLowerCase() : (fw.md5 || '').toLowerCase();
      const verified = Boolean(actual && actual === parsed.hash);
      this.db.updateFirmwareChecksum(id, verified);
      return {
        matched: true,
        verified,
        algorithm: parsed.algorithm,
        expectedHash: parsed.hash,
        actualHash: actual,
        message: verified
          ? `${parsed.algorithm.toUpperCase()} matches ${path.basename(sidecarPath)}!`
          : `${parsed.algorithm.toUpperCase()} MISMATCH! Expected ${parsed.hash.slice(0, 16)}…, got ${actual.slice(0, 16)}…`,
      };
    });

    // --- Quick Servicing: Authorized Debloater & Hardware Self-Test ---
    ipcMain.handle(
      IPC_CHANNELS.ADB_SET_PACKAGE_STATE,
      async (_event, serial: string, packageName: string, enabled: boolean) => {
        const started = Date.now();
        const res = await this.adb.setPackageState(serial, packageName, enabled);
        this.db.recordOperation({
          timestamp: new Date().toISOString(),
          operationType: enabled ? 'Enable Package' : 'Freeze / Disable Package',
          category: 'adb',
          deviceSerial: maskSerial(serial),
          deviceModel: this.findDeviceModel(serial),
          status: res.success ? 'success' : 'failed',
          summary: `${enabled ? 'Enabled' : 'Disabled'} ${packageName}`,
          details: `${res.stdout}\n${res.stderr}`.trim(),
          durationMs: Date.now() - started,
        });
        return res;
      }
    );

    ipcMain.handle(IPC_CHANNELS.ADB_LIST_DISABLED_PACKAGES, async (_event, serial: string) => {
      return this.adb.listDisabledPackages(serial);
    });

    ipcMain.handle(IPC_CHANNELS.ADB_HARDWARE_SELFTEST, async (_event, serial: string) => {
      const started = Date.now();
      const res = await this.adb.runHardwareSelfTest(serial);
      this.db.recordOperation({
        timestamp: new Date().toISOString(),
        operationType: 'Hardware & Sensor Self-Test',
        category: 'diagnostics',
        deviceSerial: maskSerial(serial),
        deviceModel: this.findDeviceModel(serial),
        status: 'success',
        summary: `Battery ${res.batteryLevel} (${res.batteryHealth}), ${res.sensorsCount} sensors`,
        details: `Display: ${res.displaySize} | Wi-Fi: ${res.wifiState} | Storage: ${res.storageSummary}`,
        durationMs: Date.now() - started,
      });
      return res;
    });

    ipcMain.handle(IPC_CHANNELS.FIRMWARE_EXTRACT, async (_event, id: number, destDir: string) => {
      const fw = this.db.getFirmwareById(id);
      if (!fw) throw new Error('Firmware package not found.');
      const files = await extractFirmwarePackage(fw, destDir);
      this.db.recordOperation({
        timestamp: new Date().toISOString(),
        operationType: 'Extract Firmware Package',
        category: 'firmware',
        deviceSerial: null,
        deviceModel: fw.targetModel,
        status: 'success',
        summary: `Extracted ${files.length} file(s) from ${fw.name}`,
        details: destDir,
        durationMs: 0,
      });
      return { extractedCount: files.length, files: files.slice(0, 50) };
    });

    // --- Vendor Modules ---
    ipcMain.handle(IPC_CHANNELS.VENDOR_INSPECT_SAMSUNG, async () => {
      const detection = this.lastDetection || (await this.scanDevices());
      const settings = this.db.getSettings();
      return inspectSamsungStatus(
        detection.devices,
        detection.usbDevices,
        this.db.listFirmware(),
        settings.samsungOdinToolPath
      );
    });

    ipcMain.handle(IPC_CHANNELS.VENDOR_INSPECT_MEDIATEK, async () => {
      const detection = this.lastDetection || (await this.scanDevices());
      const settings = this.db.getSettings();
      return inspectMediaTekStatus(
        detection.devices,
        detection.usbDevices,
        this.db.listFirmware(),
        settings.mtkAuthorizedToolPath
      );
    });

    ipcMain.handle(IPC_CHANNELS.VENDOR_INSPECT_QUALCOMM, async () => {
      const detection = this.lastDetection || (await this.scanDevices());
      const settings = this.db.getSettings();
      return inspectQualcommStatus(
        detection.devices,
        detection.usbDevices,
        this.db.listFirmware(),
        settings.qualcommAuthorizedToolPath
      );
    });

    // --- Diagnostics ---
    ipcMain.handle(IPC_CHANNELS.DIAGNOSTICS_RUN, async (_event, serial: string | null) => {
      const started = Date.now();
      const detection = await this.scanDevices();
      const device = serial ? detection.devices.find((d) => d.serial === serial) || null : detection.devices[0] || null;
      const report = await runDeviceDiagnostics(
        app.getVersion(),
        detection,
        device,
        this.adb,
        this.fastboot
      );
      const saved = this.db.saveDiagnosticReport(report);
      this.db.recordOperation({
        timestamp: new Date().toISOString(),
        operationType: 'Device Diagnostics',
        category: 'diagnostics',
        deviceSerial: device ? device.maskedSerial : null,
        deviceModel: device ? `${device.manufacturer} ${device.model}` : null,
        status: report.overallStatus === 'critical' ? 'failed' : 'success',
        summary: `Diagnostic check completed (${report.overallStatus.toUpperCase()})`,
        details: `${report.checks.length} checks executed.`,
        durationMs: Date.now() - started,
      });
      return saved;
    });

    ipcMain.handle(
      IPC_CHANNELS.DIAGNOSTICS_EXPORT,
      async (_event, report: DiagnosticReport, format: 'json' | 'txt' | 'html') => {
        const win = this.getMainWindow();
        const ext = format;
        const filterMap = {
          json: { name: 'JSON Report', extensions: ['json'] },
          txt: { name: 'Text Report', extensions: ['txt'] },
          html: { name: 'Branded Printable HTML Report', extensions: ['html'] },
        };
        const res = await dialog.showSaveDialog(win || (undefined as unknown as BrowserWindow), {
          title: 'Export Diagnostic Report',
          defaultPath: `G-SMART-FLASH-Diagnostic-${Date.now()}.${ext}`,
          filters: [filterMap[format]],
        });
        if (res.canceled || !res.filePath) return { exported: false };

        const content =
          format === 'json'
            ? JSON.stringify(report, null, 2)
            : format === 'html'
              ? renderDiagnosticReportHtml(report)
              : formatDiagnosticText(report);
        fs.writeFileSync(res.filePath, content, 'utf8');
        if (format === 'html') {
          await shell.openPath(res.filePath);
        }
        return { exported: true, filePath: res.filePath };
      }
    );

    ipcMain.handle(IPC_CHANNELS.DIAGNOSTICS_HISTORY, () => this.db.listDiagnosticReports());

    // --- Operations & Logs ---
    ipcMain.handle(IPC_CHANNELS.OPERATIONS_LIST, () => this.db.listOperations());
    ipcMain.handle(IPC_CHANNELS.OPERATIONS_CLEAR, () => {
      this.db.clearOperations();
      return { cleared: true };
    });
    ipcMain.handle(IPC_CHANNELS.LOGS_LIST, () => this.db.listLogs());
    ipcMain.handle(IPC_CHANNELS.LOGS_CLEAR, () => {
      this.db.clearLogs();
      return { cleared: true };
    });

    // --- Service Tickets (Work Orders) ---
    ipcMain.handle(IPC_CHANNELS.TICKETS_LIST, () => this.db.listServiceTickets());
    ipcMain.handle(
      IPC_CHANNELS.TICKETS_CREATE,
      (_event, input: Omit<ServiceTicket, 'id' | 'ticketNumber' | 'createdAt' | 'updatedAt'>) => {
        const ticket = this.db.createServiceTicket(input);
        this.db.addLog('info', 'tickets', `Created service ticket ${ticket.ticketNumber} for ${ticket.customerName}`);
        return ticket;
      }
    );
    ipcMain.handle(
      IPC_CHANNELS.TICKETS_UPDATE,
      (
        _event,
        id: number,
        update: Partial<Pick<ServiceTicket, 'status' | 'technicianNotes' | 'reportedIssue' | 'deviceModel'>>
      ) => {
        this.db.updateServiceTicket(id, update);
        return { updated: true };
      }
    );
    ipcMain.handle(IPC_CHANNELS.TICKETS_DELETE, (_event, id: number) => {
      this.db.deleteServiceTicket(id);
      return { deleted: true };
    });
    ipcMain.handle(IPC_CHANNELS.TICKETS_EXPORT_HTML, async (_event, ticket: ServiceTicket) => {
      const win = this.getMainWindow();
      const res = await dialog.showSaveDialog(win || (undefined as unknown as BrowserWindow), {
        title: 'Export Branded Service Work Order',
        defaultPath: `G-SMART-Ticket-${ticket.ticketNumber}.html`,
        filters: [{ name: 'Printable HTML Work Order', extensions: ['html'] }],
      });
      if (res.canceled || !res.filePath) return { exported: false };

      const ops = this.db
        .listOperations(100)
        .filter((o) => ticket.deviceSerial && o.deviceSerial === ticket.deviceSerial);
      const html = renderServiceTicketHtml(ticket, ops);
      fs.writeFileSync(res.filePath, html, 'utf8');
      await shell.openPath(res.filePath);
      return { exported: true, filePath: res.filePath };
    });

    // --- Settings ---
    ipcMain.handle(IPC_CHANNELS.SETTINGS_GET, () => this.db.getSettings());
    ipcMain.handle(IPC_CHANNELS.SETTINGS_UPDATE, async (_event, partial: Partial<AppSettings>) => {
      const updated = this.db.updateSettings(partial);
      await this.refreshToolPaths(updated);
      this.db.addLog('info', 'settings', 'Application settings updated.');
      return updated;
    });
  }

  async refreshToolPaths(settings?: AppSettings): Promise<{
    adb: Awaited<ReturnType<typeof resolvePlatformTool>>;
    fastboot: Awaited<ReturnType<typeof resolvePlatformTool>>;
  }> {
    const s = settings || this.db.getSettings();
    const [adb, fastboot] = await Promise.all([
      resolvePlatformTool('adb', s.adbPath),
      resolvePlatformTool('fastboot', s.fastbootPath),
    ]);
    this.adb.setExecutablePath(adb.path);
    this.fastboot.setExecutablePath(fastboot.path);
    return { adb, fastboot };
  }

  async scanDevices(): Promise<DeviceDetectionResult> {
    const tools = await this.refreshToolPaths();
    const [adbDevices, fbDevices, usbDevices] = await Promise.all([
      this.adb.listDevices(),
      this.fastboot.listDevices(),
      scanWindowsUsbDrivers(),
    ]);

    const devices: ConnectedDevice[] = [...adbDevices, ...fbDevices];
    for (const d of devices) {
      if (d.isAuthorized) {
        this.db.upsertDeviceHistory({
          serial: d.serial,
          manufacturer: d.manufacturer,
          model: d.model,
          androidVersion: d.androidVersion,
          buildNumber: d.buildNumber,
          mode: d.mode,
        });
      }
    }

    const warnings: string[] = [];
    if (!tools.adb.available) warnings.push('ADB executable not found. Configure Android SDK Platform-Tools in Settings.');
    if (!tools.fastboot.available) warnings.push('Fastboot executable not found. Configure Android SDK Platform-Tools in Settings.');

    const hasDriverIssue = usbDevices.some((u) => u.hasDriverIssue);
    if (hasDriverIssue) {
      warnings.push('One or more Windows USB mobile drivers reported an error. Inspect Device Manager or Diagnostics.');
    }

    let status: DeviceHealthStatus = 'disconnected';
    if (devices.length > 0) {
      const anyUnsupported = devices.every((d) => !d.isSupported);
      status = anyUnsupported ? 'unsupported' : 'connected';
    } else if (hasDriverIssue) {
      status = 'driver_issue';
    }

    const result: DeviceDetectionResult = {
      status,
      devices,
      usbDevices,
      adbAvailable: tools.adb.available,
      adbVersion: tools.adb.version,
      adbPath: tools.adb.path,
      fastbootAvailable: tools.fastboot.available,
      fastbootVersion: tools.fastboot.version,
      fastbootPath: tools.fastboot.path,
      warnings,
      checkedAt: new Date().toISOString(),
    };
    this.lastDetection = result;
    return result;
  }

  private findDevice(serial: string): ConnectedDevice | null {
    return this.lastDetection?.devices.find((d) => d.serial === serial) || null;
  }

  private findDeviceModel(serial: string): string | null {
    const d = this.findDevice(serial);
    return d ? `${d.manufacturer} ${d.model}` : null;
  }

  private async runFlashPrecheck(
    serial: string,
    firmwareId: number,
    partition: string
  ): Promise<FlashPrecheck> {
    const device = this.findDevice(serial);
    const fw = this.db.getFirmwareById(firmwareId);
    const blockers: string[] = [];
    const warnings: string[] = [];

    const deviceVerified = Boolean(device && device.mode === 'fastboot');
    if (!device) {
      blockers.push('Target device is not connected.');
    } else if (device.mode !== 'fastboot') {
      blockers.push(`Device is in "${device.mode}" mode. Reboot into Fastboot mode to flash partitions.`);
    }

    if (!isValidPartitionName(partition)) {
      blockers.push(`Partition "${partition}" is not in the supported partition allowlist.`);
    }

    if (!fw) {
      blockers.push('Firmware package was not found in the library.');
    }

    let firmwareCompatible = false;
    let firmwareIntegrityValid = false;
    if (fw) {
      firmwareIntegrityValid = fw.checksumVerified && fs.existsSync(fw.filePath);
      if (!firmwareIntegrityValid) {
        blockers.push('Firmware checksum is unverified or source file is missing on disk.');
      }
      const compat = checkFirmwareCompatibility(fw, device);
      firmwareCompatible = compat.compatible;
      if (!compat.compatible) {
        blockers.push(...compat.reasons);
      } else if (compat.severity === 'warning') {
        warnings.push(...compat.reasons);
      }
    }

    const bootloaderReady = Boolean(device && device.bootloaderUnlocked !== false);
    if (device && device.bootloaderUnlocked === false) {
      blockers.push('Bootloader is LOCKED. G-SMART FLASH does not bypass bootloader security.');
    }

    const batteryLevel = device?.batteryLevel ?? null;
    const batteryAdequate = batteryLevel === null || batteryLevel >= 30;
    if (batteryLevel !== null && batteryLevel < 50) {
      warnings.push(`Device battery is ${batteryLevel}%. Charge above 50% and use a reliable USB port.`);
    }
    if (!batteryAdequate) {
      blockers.push(`Battery level (${batteryLevel}%) is critically low (<30%). Flashing blocked for safety.`);
    }

    return {
      deviceVerified,
      firmwareCompatible,
      firmwareIntegrityValid,
      batteryAdequate,
      bootloaderReady,
      canProceed: blockers.length === 0,
      blockers,
      warnings,
      batteryLevel,
    };
  }
}

function formatDiagnosticText(report: DiagnosticReport): string {
  const lines = [
    '============================================================',
    'G-SMART FLASH — DIAGNOSTIC REPORT',
    'GREG-SMART IMARA TECHNOLOGIES',
    '============================================================',
    `Generated At  : ${report.generatedAt}`,
    `App Version   : ${report.appVersion}`,
    `Device Model  : ${report.deviceModel || 'None'}`,
    `Device Serial : ${report.deviceSerial || 'N/A'}`,
    `Overall Status: ${report.overallStatus.toUpperCase()}`,
    '',
    '--- DIAGNOSTIC CHECKS ---',
    ...report.checks.map(
      (c) =>
        `[${c.status.toUpperCase()}] ${c.name}: ${c.summary}\n  Details: ${c.details}${
          c.recommendation ? `\n  Recommendation: ${c.recommendation}` : ''
        }`
    ),
    '',
    '--- BUILD INFORMATION ---',
    ...Object.entries(report.buildInfo).map(([k, v]) => `${k}: ${v}`),
    '',
    '--- BATTERY INFO ---',
    report.batteryInfo || 'Not available',
    '',
    '--- STORAGE INFO ---',
    report.storageInfo || 'Not available',
    '',
    '--- RECENT DEVICE LOGS ---',
    report.recentLogs || 'No logcat captured',
  ];
  return lines.join('\n');
}
