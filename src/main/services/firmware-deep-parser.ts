import fs from 'fs';
import path from 'path';
import AdmZip from 'adm-zip';
import type { AndroidImageDetail, DeepFirmwareInspection, ParsedPartitionRow } from '../../shared/types';

function formatHexOrBytes(val: string): string {
  const trimmed = val.trim();
  if (/^0x[0-9a-f]+$/i.test(trimmed)) {
    const num = Number(BigInt(trimmed));
    if (Number.isFinite(num) && num >= 0) {
      if (num >= 1024 * 1024 * 1024) return `${(num / 1024 / 1024 / 1024).toFixed(2)} GB`;
      if (num >= 1024 * 1024) return `${(num / 1024 / 1024).toFixed(1)} MB`;
      if (num >= 1024) return `${(num / 1024).toFixed(1)} KB`;
      return `${num} B`;
    }
  }
  return trimmed || '—';
}

/**
 * Parses MediaTek *_Android_scatter.txt files into structured partition rows.
 */
export function parseMtkScatter(content: string): ParsedPartitionRow[] {
  const rows: ParsedPartitionRow[] = [];
  const blocks = content.split(/(?=- partition_index\s*:)/i);
  for (const block of blocks) {
    if (!/partition_name\s*:/i.test(block)) continue;
    const getField = (key: string): string => {
      const m = block.match(new RegExp(`${key}\\s*:\\s*([^\\r\\n]+)`, 'i'));
      return m ? m[1].trim() : '';
    };
    const partitionName = getField('partition_name');
    if (!partitionName) continue;
    const fileName = getField('file_name') || 'NONE';
    const startAddress = getField('linear_start_addr') || getField('physical_start_addr') || '0x0';
    const rawSize = getField('partition_size') || '0x0';
    const isDownload = getField('is_download').toLowerCase() === 'true';

    rows.push({
      partitionName,
      fileName,
      startAddress,
      sizeLabel: formatHexOrBytes(rawSize),
      downloadable: isDownload,
      source: 'mtk-scatter',
    });
  }
  return rows;
}

/**
 * Parses Qualcomm rawprogram*.xml files into structured partition rows.
 */
export function parseQualcommRawprogramXml(content: string): ParsedPartitionRow[] {
  const rows: ParsedPartitionRow[] = [];
  const tagRegex = /<program\s+([^>]+)\/?>/gi;
  let match: RegExpExecArray | null;

  while ((match = tagRegex.exec(content)) !== null) {
    const attrs = match[1];
    const getAttr = (name: string): string => {
      const m = attrs.match(new RegExp(`${name}\\s*=\\s*"([^"]*)"`, 'i'));
      return m ? m[1].trim() : '';
    };

    const label = getAttr('label') || getAttr('filename') || 'unnamed';
    const filename = getAttr('filename') || 'NONE';
    const startSector = getAttr('start_sector') || '0';
    const numSectors = Number(getAttr('num_partition_sectors') || '0');
    const sectorSize = Number(getAttr('SECTOR_SIZE_IN_BYTES') || '4096');
    const totalBytes = numSectors > 0 ? numSectors * sectorSize : 0;

    let sizeLabel = '—';
    if (totalBytes >= 1024 * 1024 * 1024) sizeLabel = `${(totalBytes / 1024 / 1024 / 1024).toFixed(2)} GB`;
    else if (totalBytes >= 1024 * 1024) sizeLabel = `${(totalBytes / 1024 / 1024).toFixed(1)} MB`;
    else if (totalBytes >= 1024) sizeLabel = `${(totalBytes / 1024).toFixed(1)} KB`;
    else if (totalBytes > 0) sizeLabel = `${totalBytes} B`;

    rows.push({
      partitionName: label,
      fileName: filename,
      startAddress: `Sector ${startSector}`,
      sizeLabel,
      downloadable: Boolean(filename && filename.toUpperCase() !== 'NONE'),
      source: 'qcom-rawprogram',
    });
  }
  return rows;
}

const KNOWN_OTA_PARTITIONS = [
  'boot',
  'init_boot',
  'vendor_boot',
  'dtbo',
  'vbmeta',
  'vbmeta_system',
  'vbmeta_vendor',
  'system',
  'system_ext',
  'system_dlkm',
  'vendor',
  'vendor_dlkm',
  'product',
  'odm',
  'odm_dlkm',
  'recovery',
  'modem',
  'radio',
  'abl',
  'xbl',
  'tz',
  'dsp',
  'hyp',
  'keymaster',
  'qupfw',
  'uefisecapp',
  'featenabler',
  'imagefv',
  'bluetooth',
];

/**
 * Inspects Android A/B OTA payload.bin header ("CrAU" magic, version, manifest length)
 * and extracts referenced partition names from the protobuf manifest slice.
 */
export function parseOtaPayloadBinHeader(buffer: Buffer): {
  valid: boolean;
  version: number;
  manifestSize: number;
  partitions: ParsedPartitionRow[];
} {
  if (buffer.length < 24 || buffer.subarray(0, 4).toString('ascii') !== 'CrAU') {
    return { valid: false, version: 0, manifestSize: 0, partitions: [] };
  }

  const version = Number(buffer.readBigUInt64BE(4));
  const manifestSize = Number(buffer.readBigUInt64BE(12));
  const manifestEnd = Math.min(buffer.length, 24 + Math.min(manifestSize, 512 * 1024));
  const manifestText = buffer.subarray(24, manifestEnd).toString('latin1');

  const found = new Set<string>();
  for (const part of KNOWN_OTA_PARTITIONS) {
    // Protobuf string field in PartitionUpdate: length byte followed by exact ASCII partition name
    const pattern = String.fromCharCode(part.length) + part;
    if (manifestText.includes(pattern)) {
      found.add(part);
    }
  }

  const partitions: ParsedPartitionRow[] = Array.from(found).map((name) => ({
    partitionName: name,
    fileName: `${name}.img (inside payload.bin)`,
    startAddress: `CrAU v${version}`,
    sizeLabel: 'A/B Delta/Full',
    downloadable: true,
    source: 'ota-payload',
  }));

  return { valid: true, version, manifestSize, partitions };
}

/**
 * Parses a .sha256, .sha256sum, or .md5 sidecar file and returns the expected hash for targetFileName
 * (or the sole hash in the file if only one entry exists).
 */
export function parseChecksumSidecar(
  content: string,
  targetFileName: string
): { algorithm: 'sha256' | 'md5'; hash: string; matchedFilename: string | null } | null {
  const lines = content
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith('#'));

  const entries: { algorithm: 'sha256' | 'md5'; hash: string; file: string | null }[] = [];
  for (const line of lines) {
    const shaMatch = line.match(/^([a-f0-9]{64})(?:\s+\*?(.+))?$/i);
    if (shaMatch) {
      entries.push({
        algorithm: 'sha256',
        hash: shaMatch[1].toLowerCase(),
        file: shaMatch[2] ? path.basename(shaMatch[2].trim()) : null,
      });
      continue;
    }
    const md5Match = line.match(/^([a-f0-9]{32})(?:\s+\*?(.+))?$/i);
    if (md5Match) {
      entries.push({
        algorithm: 'md5',
        hash: md5Match[1].toLowerCase(),
        file: md5Match[2] ? path.basename(md5Match[2].trim()) : null,
      });
    }
  }

  if (entries.length === 0) return null;
  const targetBase = path.basename(targetFileName).toLowerCase();
  const exact = entries.find((e) => e.file && e.file.toLowerCase() === targetBase);
  if (exact) return { algorithm: exact.algorithm, hash: exact.hash, matchedFilename: exact.file };
  if (entries.length === 1) {
    return { algorithm: entries[0].algorithm, hash: entries[0].hash, matchedFilename: entries[0].file };
  }
  return null;
}

/**
 * Performs deep partition-table inspection on a firmware archive (.zip) or standalone scatter/XML/payload file.
 */
export function deepInspectFirmware(filePath: string): DeepFirmwareInspection {
  if (!fs.existsSync(filePath)) {
    return {
      formatDetected: 'none',
      summary: 'Firmware file does not exist on disk.',
      partitions: [],
      warnings: ['File not found.'],
    };
  }

  const lower = filePath.toLowerCase();

  if (lower.endsWith('.txt') && lower.includes('scatter')) {
    const rows = parseMtkScatter(fs.readFileSync(filePath, 'utf8'));
    return {
      formatDetected: 'mtk-scatter',
      summary: `Parsed MediaTek scatter file: ${rows.length} partition(s) found.`,
      partitions: rows,
      warnings: [],
    };
  }

  if (lower.endsWith('.xml') && lower.includes('rawprogram')) {
    const rows = parseQualcommRawprogramXml(fs.readFileSync(filePath, 'utf8'));
    return {
      formatDetected: 'qcom-rawprogram',
      summary: `Parsed Qualcomm rawprogram XML: ${rows.length} partition(s) found.`,
      partitions: rows,
      warnings: [],
    };
  }

  if (lower.endsWith('payload.bin')) {
    const fd = fs.openSync(filePath, 'r');
    const buf = Buffer.alloc(Math.min(fs.statSync(filePath).size, 256 * 1024));
    fs.readSync(fd, buf, 0, buf.length, 0);
    fs.closeSync(fd);
    const parsed = parseOtaPayloadBinHeader(buf);
    return {
      formatDetected: parsed.valid ? 'ota-payload' : 'none',
      summary: parsed.valid
        ? `Android A/B OTA payload.bin (CrAU v${parsed.version}, manifest ${parsed.manifestSize} bytes): ${parsed.partitions.length} partition(s) detected.`
        : 'File is not a valid CrAU Android OTA payload.bin.',
      partitions: parsed.partitions,
      warnings: parsed.valid ? [] : ['Unrecognized payload.bin header.'],
    };
  }

  if (lower.endsWith('.zip')) {
    try {
      const zip = new AdmZip(filePath);
      const entries = zip.getEntries();

      const scatterEntry = entries.find((e) => !e.isDirectory && /scatter.*\.txt$/i.test(e.entryName));
      if (scatterEntry) {
        const rows = parseMtkScatter(scatterEntry.getData().toString('utf8'));
        return {
          formatDetected: 'mtk-scatter',
          summary: `Found MediaTek scatter (${scatterEntry.entryName}): ${rows.length} partition(s).`,
          partitions: rows,
          warnings: [],
        };
      }

      const rawprogEntry = entries.find((e) => !e.isDirectory && /rawprogram\d*\.xml$/i.test(e.entryName));
      if (rawprogEntry) {
        const rows = parseQualcommRawprogramXml(rawprogEntry.getData().toString('utf8'));
        return {
          formatDetected: 'qcom-rawprogram',
          summary: `Found Qualcomm partition table (${rawprogEntry.entryName}): ${rows.length} partition(s).`,
          partitions: rows,
          warnings: [],
        };
      }

      const payloadEntry = entries.find((e) => !e.isDirectory && e.entryName.toLowerCase().endsWith('payload.bin'));
      if (payloadEntry) {
        // Read first 256 KB only if compressed/uncompressed payload is reasonable, otherwise inspect metadata note
        if (payloadEntry.header.size <= 50 * 1024 * 1024) {
          const data = payloadEntry.getData();
          const parsed = parseOtaPayloadBinHeader(data.subarray(0, Math.min(data.length, 256 * 1024)));
          return {
            formatDetected: 'ota-payload',
            summary: `Found Android A/B OTA payload.bin (CrAU v${parsed.version}): ${parsed.partitions.length} partition(s) detected.`,
            partitions: parsed.partitions,
            warnings: [],
          };
        }
        return {
          formatDetected: 'ota-payload',
          summary: `Found large Android A/B OTA payload.bin (${(payloadEntry.header.size / 1024 / 1024).toFixed(1)} MB). Extract payload.bin or use ADB Sideload OTA Wizard.`,
          partitions: [],
          warnings: ['Large payload.bin skipped in-memory extraction to protect RAM; use ADB Sideload for locked devices.'],
        };
      }
    } catch (err) {
      return {
        formatDetected: 'none',
        summary: `Deep ZIP inspection failed: ${(err as Error).message}`,
        partitions: [],
        warnings: [(err as Error).message],
      };
    }
  }

  return {
    formatDetected: 'none',
    summary: 'No MediaTek scatter, Qualcomm rawprogram XML, or A/B payload.bin detected in this package.',
    partitions: [],
    warnings: [],
  };
}

/**
 * Parses binary headers of Android Boot Images (ANDROID! v0-v4) and Android Sparse Images (0xED26FF3A).
 */
export function inspectAndroidImageBuffer(fileName: string, fileSize: number, buf: Buffer): AndroidImageDetail {
  if (buf.length < 32) {
    return {
      fileName,
      fileSize,
      kind: 'unknown',
      summary: 'File is too small to contain an Android image header.',
      fields: {},
    };
  }

  const ascii8 = buf.subarray(0, 8).toString('ascii');
  const ascii4 = buf.subarray(0, 4).toString('ascii');
  const magicLE = buf.readUInt32LE(0);

  // Android Sparse Image (0xED26FF3A)
  if (magicLE === 0xed26ff3a && buf.length >= 28) {
    const majorVer = buf.readUInt16LE(4);
    const minorVer = buf.readUInt16LE(6);
    const blkSize = buf.readUInt32LE(12);
    const totalBlks = buf.readUInt32LE(16);
    const totalChunks = buf.readUInt32LE(20);
    const uncompressedBytes = blkSize * totalBlks;
    const ratio = fileSize > 0 ? ((fileSize / Math.max(uncompressedBytes, 1)) * 100).toFixed(1) : '0';

    return {
      fileName,
      fileSize,
      kind: 'android-sparse',
      summary: `Android Sparse Image v${majorVer}.${minorVer} (${(uncompressedBytes / 1024 / 1024).toFixed(1)} MB uncompressed)`,
      fields: {
        'Format Version': `${majorVer}.${minorVer}`,
        'Block Size': `${blkSize} bytes`,
        'Total Blocks': totalBlks.toLocaleString(),
        'Total Chunks': totalChunks.toLocaleString(),
        'Uncompressed Size': `${(uncompressedBytes / 1024 / 1024).toFixed(2)} MB`,
        'Compressed Ratio': `${ratio}% of raw size`,
      },
    };
  }

  // Android Boot Image (ANDROID!)
  if (ascii8 === 'ANDROID!' && buf.length >= 48) {
    const kernelSize = buf.readUInt32LE(8);
    const ramdiskSize = buf.readUInt32LE(16);
    const headerVersion = buf.readUInt32LE(40);
    const osVersionRaw = buf.readUInt32LE(44);
    const osPatchLevelRaw = osVersionRaw & 0x7ff;
    const osVersionPacked = osVersionRaw >>> 11;
    const major = (osVersionPacked >>> 14) & 0x7f;
    const minor = (osVersionPacked >>> 7) & 0x7f;
    const patch = osVersionPacked & 0x7f;
    const patchYear = 2000 + (osPatchLevelRaw >>> 4);
    const patchMonth = osPatchLevelRaw & 0xf;
    const osLabel = major > 0 ? `Android ${major}.${minor}.${patch}` : 'Unspecified';
    const secPatch = patchMonth >= 1 && patchMonth <= 12 ? `${patchYear}-${String(patchMonth).padStart(2, '0')}` : 'Unspecified';

    return {
      fileName,
      fileSize,
      kind: 'android-boot',
      summary: `Android Boot Image (Header v${headerVersion}, ${osLabel})`,
      fields: {
        'Header Version': `v${headerVersion}`,
        'Kernel Size': `${(kernelSize / 1024 / 1024).toFixed(2)} MB`,
        'Ramdisk Size': `${(ramdiskSize / 1024 / 1024).toFixed(2)} MB`,
        'OS Version': osLabel,
        'Security Patch': secPatch,
      },
    };
  }

  if (ascii4 === 'AVB0') {
    return {
      fileName,
      fileSize,
      kind: 'vbmeta',
      summary: 'Android Verified Boot (AVB0 / VBMeta) Descriptor Image',
      fields: { Magic: 'AVB0', 'File Size': `${fileSize} bytes` },
    };
  }

  if (magicLE === 0xd7b7ab1e) {
    return {
      fileName,
      fileSize,
      kind: 'dtbo',
      summary: 'Device Tree Blob Overlay (DTBO) Image',
      fields: { Magic: '0xD7B7AB1E', 'File Size': `${fileSize} bytes` },
    };
  }

  if (ascii4 === '\x7fELF') {
    return {
      fileName,
      fileSize,
      kind: 'elf',
      summary: 'ELF Executable / Bootloader Binary Image',
      fields: { Magic: 'ELF', 'File Size': `${fileSize} bytes` },
    };
  }

  return {
    fileName,
    fileSize,
    kind: 'unknown',
    summary: 'Unrecognized raw binary image header.',
    fields: { 'First 8 Bytes (Hex)': buf.subarray(0, 8).toString('hex').toUpperCase() },
  };
}

export function inspectAndroidImageFile(filePath: string): AndroidImageDetail {
  const stat = fs.statSync(filePath);
  const fd = fs.openSync(filePath, 'r');
  const buf = Buffer.alloc(Math.min(stat.size, 4096));
  fs.readSync(fd, buf, 0, buf.length, 0);
  fs.closeSync(fd);
  return inspectAndroidImageBuffer(path.basename(filePath), stat.size, buf);
}
