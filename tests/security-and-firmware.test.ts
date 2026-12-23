import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';
import AdmZip from 'adm-zip';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  getApprovedAdbCommand,
  isValidPackageName,
  isValidPartitionName,
  isValidRemotePath,
  isValidSerial,
  maskSerial,
} from '../src/main/security';
import { parseGetProp } from '../src/main/services/adb-service';
import {
  checkFirmwareCompatibility,
  detectFirmwareFormat,
  inspectFirmwareFile,
} from '../src/main/services/firmware-service';
import { AppDatabase } from '../src/main/database';
import type { ConnectedDevice } from '../src/shared/types';

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gsmart-test-'));

afterAll(() => {
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

describe('Security & Input Validation', () => {
  it('validates serials and masks them safely', () => {
    expect(isValidSerial('R58N12345AB')).toBe(true);
    expect(isValidSerial('192.168.1.5:5555')).toBe(true);
    expect(isValidSerial('bad; rm -rf /')).toBe(false);
    expect(maskSerial('R58N12345AB')).toBe('R58*****5AB');
    expect(maskSerial('1234')).toBe('****');
  });

  it('validates package names, remote paths, and partitions', () => {
    expect(isValidPackageName('com.example.app')).toBe(true);
    expect(isValidPackageName('com.bad;whoami')).toBe(false);

    expect(isValidRemotePath('/sdcard/Download/test.apk')).toBe(true);
    expect(isValidRemotePath('/sdcard/../etc/passwd')).toBe(false);
    expect(isValidRemotePath('relative/path')).toBe(false);

    expect(isValidPartitionName('boot')).toBe(true);
    expect(isValidPartitionName('vbmeta_a')).toBe(true);
    expect(isValidPartitionName('efs')).toBe(false);
  });

  it('restricts ADB commands to the approved allowlist', () => {
    expect(getApprovedAdbCommand('dumpsys-battery')).not.toBeNull();
    expect(getApprovedAdbCommand('arbitrary-shell')).toBeNull();
  });
});

describe('ADB Property Parser', () => {
  it('parses getprop output accurately', () => {
    const sample = `[ro.product.manufacturer]: [Google]\n[ro.product.model]: [Pixel 8]\n[ro.build.version.release]: [15]\n`;
    const parsed = parseGetProp(sample);
    expect(parsed['ro.product.manufacturer']).toBe('Google');
    expect(parsed['ro.product.model']).toBe('Pixel 8');
    expect(parsed['ro.build.version.release']).toBe('15');
  });
});

describe('Firmware Inspection & Compatibility', () => {
  let validBootImg: string;
  let corruptImg: string;
  let validZip: string;
  let corruptZip: string;

  beforeAll(() => {
    validBootImg = path.join(tmpDir, 'boot.img');
    const bootBuf = Buffer.alloc(64);
    bootBuf.write('ANDROID!', 0, 'ascii');
    fs.writeFileSync(validBootImg, bootBuf);

    corruptImg = path.join(tmpDir, 'unknown_payload.img');
    fs.writeFileSync(corruptImg, Buffer.from('NOT_A_VALID_ANDROID_IMAGE_HEADER'));

    validZip = path.join(tmpDir, 'pixel_shiba_factory.zip');
    const zip = new AdmZip();
    zip.addFile('android-info.txt', Buffer.from('require board=shiba\nrequire version-bootloader=ripcurrent-14.0\n'));
    zip.addFile('boot.img', bootBuf);
    zip.writeZip(validZip);

    corruptZip = path.join(tmpDir, 'corrupted.zip');
    fs.writeFileSync(corruptZip, Buffer.from('this is not a zip file'));
  });

  it('detects supported formats', () => {
    expect(detectFirmwareFormat('AP_S918B_XXU1.tar.md5')).toBe('tar.md5');
    expect(detectFirmwareFormat('factory.zip')).toBe('zip');
    expect(detectFirmwareFormat('boot.img')).toBe('img');
    expect(detectFirmwareFormat('readme.txt')).toBe('unknown');
  });

  it('inspects valid Android boot.img and flags unrecognized headers', async () => {
    const ok = await inspectFirmwareFile(validBootImg);
    expect(ok.format).toBe('img');
    expect(ok.partitions).toContain('boot');
    expect(ok.entries[0].isFlashableImage).toBe(true);
    expect(ok.sha256).toHaveLength(64);

    const bad = await inspectFirmwareFile(corruptImg);
    expect(bad.entries[0].isFlashableImage).toBe(false);
    expect(bad.warnings.some((w) => w.includes('does not match standard Android'))).toBe(true);
  });

  it('extracts target board metadata from ZIP packages and detects corrupted ZIPs', async () => {
    const fw = await inspectFirmwareFile(validZip);
    expect(fw.targetModel).toBe('shiba');
    expect(fw.firmwareVersion).toBe('ripcurrent-14.0');
    expect(fw.checksumVerified).toBe(true);
    expect(fw.partitions).toContain('boot');

    const badZip = await inspectFirmwareFile(corruptZip);
    expect(badZip.checksumVerified).toBe(false);
    expect(badZip.warnings.some((w) => w.includes('Corrupted'))).toBe(true);
  });

  it('blocks incompatible models and locked bootloaders', async () => {
    const fw = { id: 1, ...(await inspectFirmwareFile(validZip)) };

    const matchingUnlockedDevice: ConnectedDevice = {
      serial: 'DEV123456',
      maskedSerial: 'DEV***456',
      mode: 'fastboot',
      state: 'fastboot',
      manufacturer: 'Google',
      brand: 'google',
      model: 'Pixel 8',
      deviceCode: 'shiba',
      androidVersion: '15',
      sdkVersion: '35',
      buildNumber: 'AP2A',
      securityPatch: '2026-01-01',
      batteryLevel: 85,
      batteryStatus: 'Charging',
      chipsetPlatform: 'zuma',
      cpuAbi: 'arm64-v8a',
      bootloaderUnlocked: true,
      isAuthorized: true,
      isSupported: true,
      compatibilityNotes: [],
      firstSeenAt: new Date().toISOString(),
      lastSeenAt: new Date().toISOString(),
    };

    const okRes = checkFirmwareCompatibility(fw, matchingUnlockedDevice);
    expect(okRes.compatible).toBe(true);
    expect(okRes.severity).toBe('ok');

    const lockedDevice = { ...matchingUnlockedDevice, bootloaderUnlocked: false };
    const lockedRes = checkFirmwareCompatibility(fw, lockedDevice);
    expect(lockedRes.compatible).toBe(false);
    expect(lockedRes.severity).toBe('blocked');

    const wrongModelDevice = { ...matchingUnlockedDevice, model: 'Galaxy S24', deviceCode: 'e1q' };
    const mismatchRes = checkFirmwareCompatibility(fw, wrongModelDevice);
    expect(mismatchRes.compatible).toBe(false);
    expect(mismatchRes.reasons.some((r) => r.includes('Model mismatch'))).toBe(true);
  });
});

describe('SQLite Database Layer', () => {
  it('initializes schema migrations, stores firmware, operations, and settings', async () => {
    const dbDir = path.join(tmpDir, 'db-test');
    const db = new AppDatabase(dbDir);
    await db.init();

    const profiles = db.getDeviceProfiles();
    expect(profiles.length).toBeGreaterThanOrEqual(5);

    const updatedSettings = db.updateSettings({ maskSerialNumbers: false, logRetentionDays: 60 });
    expect(updatedSettings.maskSerialNumbers).toBe(false);
    expect(updatedSettings.logRetentionDays).toBe(60);

    const op = db.recordOperation({
      timestamp: new Date().toISOString(),
      operationType: 'Unit Test Op',
      category: 'diagnostics',
      deviceSerial: 'TST***001',
      deviceModel: 'Test Model',
      status: 'success',
      summary: 'Completed test operation',
      details: 'OK',
      durationMs: 42,
    });
    expect(op.id).toBeGreaterThan(0);
    expect(db.listOperations().length).toBe(1);

    db.upsertDeviceHistory({
      serial: 'TESTSERIAL001',
      manufacturer: 'Google',
      model: 'Pixel 8',
      androidVersion: '15',
      buildNumber: 'AP2A',
      mode: 'adb',
    });
    expect(db.getDeviceHistory().length).toBe(1);

    // Verify persistence across reopen
    db.close();
    const db2 = new AppDatabase(dbDir);
    await db2.init();
    expect(db2.getSettings().logRetentionDays).toBe(60);
    expect(db2.listOperations().length).toBe(1);
    db2.close();
  });
});
