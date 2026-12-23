import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import AdmZip from 'adm-zip';
import tar from 'tar-stream';
import type {
  ConnectedDevice,
  FirmwareCompatibilityResult,
  FirmwareEntry,
  FirmwareFormat,
  FirmwarePackage,
} from '../../shared/types';
import { ALLOWED_FLASH_PARTITIONS } from '../security';

export function detectFirmwareFormat(filePath: string): FirmwareFormat {
  const lower = filePath.toLowerCase();
  if (lower.endsWith('.tar.md5')) return 'tar.md5';
  if (lower.endsWith('.tar')) return 'tar';
  if (lower.endsWith('.zip')) return 'zip';
  if (lower.endsWith('.img')) return 'img';
  return 'unknown';
}

export function inferPartitionFromFilename(filename: string): string | null {
  const base = path.basename(filename).toLowerCase();
  const clean = base.replace(/\.(img|lz4|bin)$/i, '');
  if (ALLOWED_FLASH_PARTITIONS.has(clean)) return clean;
  for (const part of ALLOWED_FLASH_PARTITIONS) {
    if (clean === part || clean.startsWith(`${part}_`) || clean.endsWith(`_${part}`)) {
      return part;
    }
  }
  return null;
}

export async function computeFileHashes(filePath: string): Promise<{ sha256: string; md5: string }> {
  return new Promise((resolve, reject) => {
    const sha256 = crypto.createHash('sha256');
    const md5 = crypto.createHash('md5');
    const stream = fs.createReadStream(filePath);
    stream.on('data', (chunk) => {
      sha256.update(chunk);
      md5.update(chunk);
    });
    stream.on('error', reject);
    stream.on('end', () => {
      resolve({
        sha256: sha256.digest('hex'),
        md5: md5.digest('hex'),
      });
    });
  });
}

async function inspectTarEntries(filePath: string): Promise<FirmwareEntry[]> {
  return new Promise((resolve) => {
    const entries: FirmwareEntry[] = [];
    const extract = tar.extract();
    extract.on('entry', (header, stream, next) => {
      const name = header.name || '';
      const partitionHint = inferPartitionFromFilename(name);
      entries.push({
        name,
        size: header.size || 0,
        partitionHint,
        isFlashableImage: /\.(img|img\.lz4|bin)$/i.test(name),
      });
      stream.resume();
      stream.on('end', next);
    });
    extract.on('finish', () => resolve(entries));
    extract.on('error', () => resolve(entries));

    fs.createReadStream(filePath).pipe(extract);
  });
}

async function verifyTarMd5Trailer(filePath: string): Promise<{ valid: boolean; note: string }> {
  try {
    const stat = fs.statSync(filePath);
    if (stat.size < 64) {
      return { valid: false, note: 'File too small to contain a valid TAR.MD5 checksum trailer.' };
    }
    const readLen = Math.min(256, stat.size);
    const fd = fs.openSync(filePath, 'r');
    const tailBuf = Buffer.alloc(readLen);
    fs.readSync(fd, tailBuf, 0, readLen, stat.size - readLen);
    fs.closeSync(fd);

    const tailText = tailBuf.toString('utf8');
    const match = tailText.match(/([a-f0-9]{32})\s{1,2}([^\r\n]+)\r?\n?$/i);
    if (!match) {
      return {
        valid: false,
        note: 'No embedded MD5 trailer found at end of .tar.md5 file. Package may be corrupted or non-standard.',
      };
    }

    const expectedMd5 = match[1].toLowerCase();
    const trailerStart = stat.size - Buffer.byteLength(match[0], 'utf8');
    const md5 = crypto.createHash('md5');
    await new Promise<void>((resolve, reject) => {
      const stream = fs.createReadStream(filePath, { start: 0, end: Math.max(0, trailerStart - 1) });
      stream.on('data', (c) => md5.update(c));
      stream.on('error', reject);
      stream.on('end', () => resolve());
    });
    const actualMd5 = md5.digest('hex').toLowerCase();
    if (actualMd5 === expectedMd5) {
      return { valid: true, note: `Embedded TAR.MD5 signature verified (${actualMd5}).` };
    }
    return {
      valid: false,
      note: `TAR.MD5 mismatch! Expected ${expectedMd5}, computed ${actualMd5}.`,
    };
  } catch (err) {
    return { valid: false, note: `Failed to verify TAR.MD5 trailer: ${(err as Error).message}` };
  }
}

function inspectImageHeader(filePath: string): { valid: boolean; kind: string; warning?: string } {
  try {
    const fd = fs.openSync(filePath, 'r');
    const buf = Buffer.alloc(64);
    const bytesRead = fs.readSync(fd, buf, 0, 64, 0);
    fs.closeSync(fd);

    if (bytesRead < 16) {
      return { valid: false, kind: 'Truncated file', warning: 'Image file is smaller than 16 bytes.' };
    }

    const ascii8 = buf.subarray(0, 8).toString('ascii');
    const ascii4 = buf.subarray(0, 4).toString('ascii');
    const magicLE = buf.readUInt32LE(0);

    if (ascii8 === 'ANDROID!') return { valid: true, kind: 'Android Boot/Recovery Image' };
    if (ascii8 === 'VNDRBOOT') return { valid: true, kind: 'Android Vendor Boot Image' };
    if (ascii4 === 'AVB0') return { valid: true, kind: 'Android Verified Boot (VBMeta) Image' };
    if (magicLE === 0xed26ff3a) return { valid: true, kind: 'Android Sparse Filesystem Image' };
    if (ascii4 === '\x7fELF') return { valid: true, kind: 'ELF Binary / Bootloader Image' };
    if (magicLE === 0xd7b7ab1e) return { valid: true, kind: 'DTBO (Device Tree Blob Overlay) Image' };

    return {
      valid: false,
      kind: 'Unrecognized raw binary',
      warning:
        'Image header does not match standard Android Boot, Sparse, VBMeta, DTBO, or ELF signatures. Verify origin before flashing.',
    };
  } catch (err) {
    return {
      valid: false,
      kind: 'Unreadable',
      warning: `Could not read image header: ${(err as Error).message}`,
    };
  }
}

export async function inspectFirmwareFile(filePath: string): Promise<Omit<FirmwarePackage, 'id'>> {
  if (!fs.existsSync(filePath)) {
    throw new Error(`Firmware file not found: ${filePath}`);
  }

  const stat = fs.statSync(filePath);
  const name = path.basename(filePath);
  const format = detectFirmwareFormat(filePath);
  const { sha256, md5 } = await computeFileHashes(filePath);

  let manufacturer = 'Unknown';
  let targetModel = 'Unknown';
  let firmwareVersion = 'Unknown';
  let androidVersion = 'Unknown';
  let checksumVerified = true;
  let entries: FirmwareEntry[] = [];
  const warnings: string[] = [];
  const notes: string[] = [];

  if (format === 'unknown') {
    checksumVerified = false;
    warnings.push('Unsupported file extension. Supported formats: .zip, .img, .tar, .tar.md5.');
  } else if (format === 'img') {
    const header = inspectImageHeader(filePath);
    const partHint = inferPartitionFromFilename(name);
    entries = [
      {
        name,
        size: stat.size,
        partitionHint: partHint,
        isFlashableImage: header.valid,
      },
    ];
    notes.push(`Detected image type: ${header.kind}.`);
    if (header.warning) {
      warnings.push(header.warning);
    }
    warnings.push(
      'Standalone .img files do not include device model metadata. Confirm target device compatibility manually before flashing.'
    );
  } else if (format === 'zip') {
    try {
      const zip = new AdmZip(filePath);
      const zipEntries = zip.getEntries();
      entries = zipEntries
        .filter((e) => !e.isDirectory)
        .map((e) => ({
          name: e.entryName,
          size: e.header.size,
          partitionHint: inferPartitionFromFilename(e.entryName),
          isFlashableImage: /\.img$/i.test(e.entryName),
        }));

      // Inspect android-info.txt (Google Factory / Fastboot packages)
      const androidInfo = zipEntries.find((e) => e.entryName.toLowerCase().endsWith('android-info.txt'));
      if (androidInfo) {
        const text = androidInfo.getData().toString('utf8');
        const boardMatch = text.match(/require\s+board=([^\r\n]+)/i);
        if (boardMatch) targetModel = boardMatch[1].trim();
        const verMatch = text.match(/require\s+version-bootloader=([^\r\n]+)/i);
        if (verMatch) firmwareVersion = verMatch[1].trim();
        notes.push('Parsed metadata from android-info.txt.');
      }

      // Inspect OTA metadata
      const otaMeta = zipEntries.find((e) =>
        e.entryName.toLowerCase().endsWith('meta-inf/com/android/metadata')
      );
      if (otaMeta) {
        const text = otaMeta.getData().toString('utf8');
        const devMatch = text.match(/pre-device=([^\r\n]+)/i);
        if (devMatch) targetModel = devMatch[1].trim();
        const buildMatch = text.match(/post-build=([^\r\n]+)/i);
        if (buildMatch) firmwareVersion = buildMatch[1].trim();
        const sdkMatch = text.match(/post-sdk-level=([^\r\n]+)/i);
        if (sdkMatch) androidVersion = `SDK ${sdkMatch[1].trim()}`;
        notes.push('Parsed metadata from META-INF/com/android/metadata.');
      }

      if (entries.some((e) => e.name.toLowerCase().endsWith('payload.bin'))) {
        notes.push('Contains A/B OTA payload.bin (use ADB Sideload or official OTA recovery).');
      }

      if (entries.length === 0) {
        checksumVerified = false;
        warnings.push('ZIP archive is empty.');
      }
    } catch (err) {
      checksumVerified = false;
      warnings.push(`Corrupted or unreadable ZIP archive: ${(err as Error).message}`);
    }
  } else if (format === 'tar' || format === 'tar.md5') {
    entries = await inspectTarEntries(filePath);
    if (format === 'tar.md5') {
      const md5Check = await verifyTarMd5Trailer(filePath);
      checksumVerified = md5Check.valid;
      if (md5Check.valid) notes.push(md5Check.note);
      else warnings.push(md5Check.note);
    }

    // Detect Samsung Odin naming convention (AP_, BL_, CP_, CSC_, HOME_CSC_)
    const samsungMatch = name.match(/^(AP|BL|CP|CSC|HOME_CSC)_([A-Z0-9]+)_/i);
    if (samsungMatch) {
      manufacturer = 'Samsung';
      const buildToken = samsungMatch[2];
      firmwareVersion = buildToken;
      // Extract model prefix like S918B, A546E, G991B etc.
      const modelMatch = buildToken.match(/^([A-Z]\d{3}[A-Z0-9]?)/i);
      if (modelMatch) {
        targetModel = `SM-${modelMatch[1].toUpperCase()}`;
      }
      notes.push(`Detected Samsung ${samsungMatch[1].toUpperCase()} package structure. Requires authorized Samsung Download Mode workflow.`);
    }

    if (entries.length === 0) {
      checksumVerified = false;
      warnings.push('TAR archive contains no readable entries or is corrupted.');
    }
  }

  // Infer manufacturer hint from metadata only if still Unknown (never used alone to bypass checks)
  const lowerCombined = `${targetModel} ${firmwareVersion}`.toLowerCase();
  if (manufacturer === 'Unknown') {
    if (lowerCombined.includes('sm-') || lowerCombined.includes('samsung')) manufacturer = 'Samsung';
    else if (lowerCombined.includes('pixel') || lowerCombined.includes('google')) manufacturer = 'Google';
    else if (lowerCombined.includes('xiaomi') || lowerCombined.includes('redmi')) manufacturer = 'Xiaomi';
    else if (lowerCombined.includes('oneplus')) manufacturer = 'OnePlus';
    else if (lowerCombined.includes('moto')) manufacturer = 'Motorola';
  }

  const partitions = Array.from(
    new Set(entries.map((e) => e.partitionHint).filter((p): p is string => Boolean(p)))
  );

  if (targetModel === 'Unknown') {
    warnings.push(
      'Target device model could not be extracted from package metadata. Never flash based solely on filename.'
    );
  }

  return {
    name,
    filePath,
    fileSize: stat.size,
    format,
    sha256,
    md5,
    checksumVerified,
    manufacturer,
    targetModel,
    firmwareVersion,
    androidVersion,
    partitions,
    entries,
    warnings,
    notes: notes.join(' '),
    importedAt: new Date().toISOString(),
  };
}

export function checkFirmwareCompatibility(
  firmware: FirmwarePackage,
  device: ConnectedDevice | null
): FirmwareCompatibilityResult {
  const reasons: string[] = [];
  const supportedPartitions = firmware.partitions.filter((p) => ALLOWED_FLASH_PARTITIONS.has(p));
  const unsupportedEntries = firmware.entries
    .filter((e) => !e.isFlashableImage)
    .map((e) => e.name)
    .slice(0, 10);

  if (!firmware.checksumVerified) {
    reasons.push('Firmware integrity check failed or package is corrupted.');
  }

  if (firmware.format === 'unknown') {
    reasons.push('Unsupported firmware package format.');
  }

  if (!device) {
    reasons.push('No target device is currently selected or connected.');
    return {
      compatible: false,
      severity: 'blocked',
      reasons,
      matchedDeviceModel: false,
      matchedManufacturer: false,
      checksumValid: firmware.checksumVerified,
      supportedPartitions,
      unsupportedEntries,
    };
  }

  const devMfr = device.manufacturer.toLowerCase();
  const fwMfr = firmware.manufacturer.toLowerCase();
  const matchedManufacturer =
    fwMfr !== 'unknown' && devMfr !== 'unknown' && (devMfr.includes(fwMfr) || fwMfr.includes(devMfr));

  const devModelTokens = [device.model, device.deviceCode]
    .map((s) => s.toLowerCase().trim())
    .filter((s) => s && s !== 'unknown' && s !== 'detecting...');
  const fwModel = firmware.targetModel.toLowerCase().trim();
  const matchedDeviceModel =
    fwModel !== 'unknown' &&
    devModelTokens.some((t) => t === fwModel || t.includes(fwModel) || fwModel.includes(t));

  // Block Samsung TAR.MD5 on Fastboot
  if (
    (firmware.format === 'tar.md5' || firmware.format === 'tar') &&
    (devMfr.includes('samsung') || fwMfr.includes('samsung'))
  ) {
    reasons.push(
      'Samsung TAR/TAR.MD5 packages cannot be flashed via standard Fastboot. Use the Samsung Services module and authorized Samsung workflows.'
    );
  }

  if (devMfr.includes('samsung') && device.mode !== 'adb') {
    reasons.push('Retail Samsung devices do not support standard Fastboot partition flashing.');
  }

  if (fwModel !== 'unknown' && devModelTokens.length > 0 && !matchedDeviceModel) {
    reasons.push(
      `Model mismatch: Firmware targets "${firmware.targetModel}" while connected device reports "${device.model}" (${device.deviceCode}).`
    );
  }

  if (fwModel === 'unknown') {
    reasons.push(
      'Firmware metadata does not declare a target model. Automatic compatibility verification cannot guarantee safety.'
    );
  }

  if (device.bootloaderUnlocked === false) {
    reasons.push(
      'Connected device bootloader is LOCKED. Standard Fastboot flashing is blocked; G-SMART FLASH does not bypass bootloader locks.'
    );
  }

  const hasBlocker =
    !firmware.checksumVerified ||
    firmware.format === 'unknown' ||
    firmware.format === 'tar.md5' ||
    firmware.format === 'tar' ||
    device.bootloaderUnlocked === false ||
    (fwModel !== 'unknown' && devModelTokens.length > 0 && !matchedDeviceModel);

  const severity: FirmwareCompatibilityResult['severity'] = hasBlocker
    ? 'blocked'
    : matchedDeviceModel && firmware.checksumVerified
      ? 'ok'
      : 'warning';

  return {
    compatible: !hasBlocker,
    severity,
    reasons: reasons.length > 0 ? reasons : ['Device identity, format, and integrity checks passed.'],
    matchedDeviceModel,
    matchedManufacturer,
    checksumValid: firmware.checksumVerified,
    supportedPartitions,
    unsupportedEntries,
  };
}

export async function extractFirmwarePackage(firmware: FirmwarePackage, destDir: string): Promise<string[]> {
  if (!fs.existsSync(firmware.filePath)) {
    throw new Error('Firmware file does not exist on disk.');
  }
  const safeRoot = path.resolve(destDir);
  fs.mkdirSync(safeRoot, { recursive: true });
  const extracted: string[] = [];

  if (firmware.format === 'zip') {
    const zip = new AdmZip(firmware.filePath);
    for (const entry of zip.getEntries()) {
      if (entry.isDirectory) continue;
      const targetPath = path.resolve(safeRoot, entry.entryName);
      if (!targetPath.startsWith(safeRoot + path.sep)) {
        throw new Error(`Blocked unsafe archive entry path: ${entry.entryName}`);
      }
      fs.mkdirSync(path.dirname(targetPath), { recursive: true });
      fs.writeFileSync(targetPath, entry.getData());
      extracted.push(targetPath);
    }
    return extracted;
  }

  if (firmware.format === 'tar' || firmware.format === 'tar.md5') {
    await new Promise<void>((resolve, reject) => {
      const extract = tar.extract();
      extract.on('entry', (header, stream, next) => {
        if (header.type !== 'file') {
          stream.resume();
          stream.on('end', next);
          return;
        }
        const targetPath = path.resolve(safeRoot, header.name);
        if (!targetPath.startsWith(safeRoot + path.sep)) {
          stream.resume();
          next(new Error(`Blocked unsafe TAR entry path: ${header.name}`));
          return;
        }
        fs.mkdirSync(path.dirname(targetPath), { recursive: true });
        const out = fs.createWriteStream(targetPath);
        stream.pipe(out);
        out.on('finish', () => {
          extracted.push(targetPath);
          next();
        });
        out.on('error', next);
      });
      extract.on('finish', () => resolve());
      extract.on('error', reject);
      fs.createReadStream(firmware.filePath).pipe(extract);
    });
    return extracted;
  }

  throw new Error(`Extraction is only supported for ZIP, TAR, and TAR.MD5 packages (got ${firmware.format}).`);
}
