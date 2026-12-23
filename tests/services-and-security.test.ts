import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';
import tar from 'tar-stream';
import { afterAll, describe, expect, it } from 'vitest';
import { inspectFirmwareFile } from '../src/main/services/firmware-service';
import { resolvePlatformTool } from '../src/main/services/tool-resolver';
import {
  inspectMediaTekStatus,
  inspectQualcommStatus,
  inspectSamsungStatus,
} from '../src/main/services/vendor-service';
import { runDeviceDiagnostics } from '../src/main/services/diagnostics-service';
import { renderDiagnosticReportHtml, renderServiceTicketHtml } from '../src/main/services/report-html';
import { AppDatabase } from '../src/main/database';
import { AdbService } from '../src/main/services/adb-service';
import { FastbootService } from '../src/main/services/fastboot-service';
import type { ConnectedDevice, DeviceDetectionResult } from '../src/shared/types';

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gsmart-p8-'));

afterAll(() => {
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

async function createTarMd5(filePath: string, corruptTrailer = false): Promise<void> {
  const pack = tar.pack();
  const bootPayload = Buffer.alloc(64);
  bootPayload.write('ANDROID!', 0, 'ascii');
  pack.entry({ name: 'boot.img' }, bootPayload);
  pack.finalize();

  const chunks: Buffer[] = [];
  for await (const chunk of pack) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk as Uint8Array));
  }
  const tarBuf = Buffer.concat(chunks);
  const md5Hex = crypto.createHash('md5').update(tarBuf).digest('hex');
  const trailerHash = corruptTrailer ? '0'.repeat(32) : md5Hex;
  const trailer = Buffer.from(`${trailerHash}  AP_S918B_TEST.tar\n`, 'utf8');
  fs.writeFileSync(filePath, Buffer.concat([tarBuf, trailer]));
}

describe('Phase 5 & 8: Samsung TAR.MD5 Integrity & Tamper Detection', () => {
  it('verifies a valid embedded TAR.MD5 trailer and extracts Samsung metadata', async () => {
    const validTarMd5 = path.join(tmpDir, 'AP_S918B_XXU5TEST.tar.md5');
    await createTarMd5(validTarMd5, false);

    const fw = await inspectFirmwareFile(validTarMd5);
    expect(fw.format).toBe('tar.md5');
    expect(fw.checksumVerified).toBe(true);
    expect(fw.manufacturer).toBe('Samsung');
    expect(fw.targetModel).toBe('SM-S918B');
    expect(fw.partitions).toContain('boot');
  });

  it('rejects a tampered TAR.MD5 package whose embedded MD5 does not match', async () => {
    const tamperedTarMd5 = path.join(tmpDir, 'AP_S918B_TAMPERED.tar.md5');
    await createTarMd5(tamperedTarMd5, true);

    const fw = await inspectFirmwareFile(tamperedTarMd5);
    expect(fw.checksumVerified).toBe(false);
    expect(fw.warnings.some((w) => w.includes('TAR.MD5 mismatch'))).toBe(true);
  });
});

describe('Phase 6: Vendor Modules (Samsung, MediaTek, Qualcomm)', () => {
  const mockSamsung: ConnectedDevice = {
    serial: 'R58N00001',
    maskedSerial: 'R58***001',
    mode: 'adb',
    state: 'device',
    manufacturer: 'samsung',
    brand: 'samsung',
    model: 'SM-S918B',
    deviceCode: 'dm3q',
    androidVersion: '14',
    sdkVersion: '34',
    buildNumber: 'UP1A',
    securityPatch: '2026-01-01',
    batteryLevel: 80,
    batteryStatus: 'Charging',
    chipsetPlatform: 'kalama',
    cpuAbi: 'arm64-v8a',
    bootloaderUnlocked: false,
    isAuthorized: true,
    isSupported: true,
    compatibilityNotes: [],
    firstSeenAt: new Date().toISOString(),
    lastSeenAt: new Date().toISOString(),
  };

  it('accurately separates supported and unsupported operations for all three vendors', () => {
    const sam = inspectSamsungStatus([mockSamsung], [], [], '');
    expect(sam.detectedDevices.length).toBe(1);
    expect(sam.unsupportedOperations.some((s) => s.toLowerCase().includes('bypass'))).toBe(true);

    const mtk = inspectMediaTekStatus([], [], [], '');
    expect(mtk.unsupportedOperations.some((s) => s.toLowerCase().includes('bootrom'))).toBe(true);

    const qcom = inspectQualcommStatus([mockSamsung], [], [], '');
    expect(qcom.detectedDevices.length).toBe(1); // kalama chipset
    expect(qcom.unsupportedOperations.some((s) => s.toLowerCase().includes('firehose'))).toBe(true);
  });
});

describe('Phase 7 & 8: Platform Tool Resolver, Diagnostics & Electron Security', () => {
  it('resolves ADB and Fastboot tools cleanly without throwing', async () => {
    const adb = await resolvePlatformTool('adb');
    const fb = await resolvePlatformTool('fastboot');
    expect(typeof adb.available).toBe('boolean');
    expect(typeof fb.available).toBe('boolean');
  });

  it('generates a structured diagnostic report when no device is connected', async () => {
    const detection: DeviceDetectionResult = {
      status: 'disconnected',
      devices: [],
      usbDevices: [],
      adbAvailable: true,
      adbVersion: 'Android Debug Bridge version 1.0.41',
      adbPath: 'C:\\platform-tools\\adb.exe',
      fastbootAvailable: true,
      fastbootVersion: 'fastboot version 35.0.0',
      fastbootPath: 'C:\\platform-tools\\fastboot.exe',
      warnings: [],
      checkedAt: new Date().toISOString(),
    };
    const report = await runDeviceDiagnostics(
      '1.0.0',
      detection,
      null,
      new AdbService(),
      new FastbootService()
    );
    expect(report.checks.length).toBeGreaterThanOrEqual(4);
    expect(report.overallStatus).toBe('warning');
  });

  it('enforces hardened Electron BrowserWindow security flags in source', () => {
    const mainSrc = fs.readFileSync(path.join(process.cwd(), 'src', 'main', 'index.ts'), 'utf8');
    expect(mainSrc).toContain('contextIsolation: true');
    expect(mainSrc).toContain('nodeIntegration: false');
    expect(mainSrc).toContain('sandbox: true');
    expect(mainSrc).toContain('webSecurity: true');
  });

  it('supports SQLite v2 service tickets CRUD and branded HTML report generation', async () => {
    const db = new AppDatabase(path.join(tmpDir, 'tickets-db'));
    await db.init();

    const created = db.createServiceTicket({
      customerName: 'Jane Doe',
      customerContact: '+254700000000',
      deviceSerial: 'R58***001',
      deviceModel: 'Google Pixel 8',
      reportedIssue: 'Stuck on boot logo after OTA update',
      status: 'intake',
      technicianNotes: 'Initial ADB check',
    });
    expect(created.ticketNumber).toMatch(/^GSF-/);
    expect(db.listServiceTickets().length).toBe(1);

    db.updateServiceTicket(created.id, { status: 'completed', technicianNotes: 'Restored via ADB Sideload' });
    const updated = db.listServiceTickets()[0];
    expect(updated.status).toBe('completed');

    const ticketHtml = renderServiceTicketHtml(updated, []);
    expect(ticketHtml).toContain('GREG-SMART IMARA TECHNOLOGIES');
    expect(ticketHtml).toContain(updated.ticketNumber);

    const diagHtml = renderDiagnosticReportHtml({
      generatedAt: new Date().toISOString(),
      appVersion: '1.0.0',
      deviceSerial: 'R58***001',
      deviceModel: 'Google Pixel 8',
      overallStatus: 'healthy',
      checks: [],
      storageInfo: null,
      batteryInfo: null,
      buildInfo: { 'ro.product.model': 'Pixel 8' },
      recentLogs: '',
    });
    expect(diagHtml).toContain('G-SMART FLASH — DIAGNOSTIC REPORT');
    expect(diagHtml).toContain('Pixel 8');

    db.deleteServiceTicket(created.id);
    expect(db.listServiceTickets().length).toBe(0);
    db.close();
  });
});
