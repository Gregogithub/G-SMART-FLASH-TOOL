import fs from 'fs';
import path from 'path';
import { describe, expect, it } from 'vitest';
import { IPC_CHANNELS } from '../src/shared/ipc-channels';
import {
  inspectAndroidImageBuffer,
  parseChecksumSidecar,
  parseMtkScatter,
  parseOtaPayloadBinHeader,
  parseQualcommRawprogramXml,
} from '../src/main/services/firmware-deep-parser';
import { extractUsbMeta } from '../src/main/services/usb-driver-service';
import { parseFastbootPartitionsFromRaw } from '../src/main/services/fastboot-service';
import { isValidPartitionName } from '../src/main/security';
import { BRAND_MODEL_CATALOG } from '../src/shared/brand-catalog';

describe('Deep Firmware Parsers (MTK Scatter, Qualcomm XML, OTA payload.bin, Checksum Sidecar)', () => {
  it('parses MediaTek scatter.txt partition blocks', () => {
    const sample = `
- partition_index: SYS0
  partition_name: preloader
  file_name: preloader_k6833v1.bin
  is_download: true
  linear_start_addr: 0x0
  partition_size: 0x40000
- partition_index: SYS12
  partition_name: boot
  file_name: boot.img
  is_download: true
  linear_start_addr: 0x8000000
  partition_size: 0x4000000
`;
    const rows = parseMtkScatter(sample);
    expect(rows.length).toBe(2);
    expect(rows[0]).toMatchObject({
      partitionName: 'preloader',
      fileName: 'preloader_k6833v1.bin',
      downloadable: true,
    });
    expect(rows[1].partitionName).toBe('boot');
    expect(rows[1].sizeLabel).toBe('64.0 MB');
  });

  it('parses Qualcomm rawprogram0.xml partition tags', () => {
    const xml = `
<?xml version="1.0" ?>
<data>
  <program SECTOR_SIZE_IN_BYTES="4096" filename="boot.img" label="boot_a" num_partition_sectors="24576" start_sector="1024" />
  <program SECTOR_SIZE_IN_BYTES="4096" filename="" label="misc" num_partition_sectors="256" start_sector="26000" />
</data>
`;
    const rows = parseQualcommRawprogramXml(xml);
    expect(rows.length).toBe(2);
    expect(rows[0]).toMatchObject({
      partitionName: 'boot_a',
      fileName: 'boot.img',
      sizeLabel: '96.0 MB',
      downloadable: true,
    });
    expect(rows[1].downloadable).toBe(false);
  });

  it('parses Android A/B OTA payload.bin CrAU header and extracts partition names', () => {
    const header = Buffer.alloc(24);
    header.write('CrAU', 0, 'ascii');
    header.writeBigUInt64BE(2n, 4);
    const fakeManifest = Buffer.from(
      `\x04boot\x06vbmeta\x06system\x06vendor`,
      'latin1'
    );
    header.writeBigUInt64BE(BigInt(fakeManifest.length), 12);
    const parsed = parseOtaPayloadBinHeader(Buffer.concat([header, fakeManifest]));
    expect(parsed.valid).toBe(true);
    expect(parsed.version).toBe(2);
    expect(parsed.partitions.map((p) => p.partitionName)).toEqual(
      expect.arrayContaining(['boot', 'vbmeta', 'system', 'vendor'])
    );
  });

  it('matches target filename in .sha256 and .md5 checksum sidecar files', () => {
    const sha = 'a'.repeat(64);
    const content = `
${'b'.repeat(64)}  other_file.zip
${sha} *pixel_shiba_factory.zip
`;
    const matched = parseChecksumSidecar(content, 'pixel_shiba_factory.zip');
    expect(matched).toEqual({
      algorithm: 'sha256',
      hash: sha,
      matchedFilename: 'pixel_shiba_factory.zip',
    });
  });

  it('decodes Android Sparse Image (0xED26FF3A) and Android Boot Image (ANDROID!) headers', () => {
    const sparse = Buffer.alloc(32);
    sparse.writeUInt32LE(0xed26ff3a, 0);
    sparse.writeUInt16LE(1, 4); // major
    sparse.writeUInt16LE(0, 6); // minor
    sparse.writeUInt32LE(4096, 12); // block size
    sparse.writeUInt32LE(1024, 16); // total blocks -> 4 MB
    sparse.writeUInt32LE(16, 20); // chunks
    const sRes = inspectAndroidImageBuffer('super.img', 2 * 1024 * 1024, sparse);
    expect(sRes.kind).toBe('android-sparse');
    expect(sRes.fields['Block Size']).toBe('4096 bytes');
    expect(sRes.fields['Uncompressed Size']).toBe('4.00 MB');

    const boot = Buffer.alloc(64);
    boot.write('ANDROID!', 0, 'ascii');
    boot.writeUInt32LE(16 * 1024 * 1024, 8); // kernel 16 MB
    boot.writeUInt32LE(4 * 1024 * 1024, 16); // ramdisk 4 MB
    boot.writeUInt32LE(4, 40); // header v4
    const bRes = inspectAndroidImageBuffer('boot.img', 64 * 1024 * 1024, boot);
    expect(bRes.kind).toBe('android-boot');
    expect(bRes.fields['Header Version']).toBe('v4');
    expect(bRes.fields['Kernel Size']).toBe('16.00 MB');
  });
});

describe('USB VID/PID/COM Extractor & Brand Catalog', () => {
  it('extracts VID, PID, and COM port from Windows PnP strings', () => {
    const meta = extractUsbMeta(
      'Qualcomm HS-USB QDLoader 9008 (COM14)',
      'USB\\VID_05C6&PID_9008\\5&1234ABCD&0&2'
    );
    expect(meta).toEqual({ vid: '05C6', pid: '9008', comPort: 'COM14' });
  });

  it('contains populated brand and model servicing entries with key combos', () => {
    expect(BRAND_MODEL_CATALOG.length).toBeGreaterThanOrEqual(10);
    expect(BRAND_MODEL_CATALOG.some((m) => m.brand === 'Samsung')).toBe(true);
    expect(BRAND_MODEL_CATALOG.some((m) => m.brand === 'Google')).toBe(true);
    expect(BRAND_MODEL_CATALOG.every((m) => m.recoveryCombo.length > 5)).toBe(true);
  });
});

describe('Electron Sandbox Preload & Navigation Integrity', () => {
  it('keeps preload/index.ts free of runtime relative imports so sandbox:true exposes window.gsmart', () => {
    const preloadSrc = fs.readFileSync(path.join(process.cwd(), 'src', 'preload', 'index.ts'), 'utf8');
    // Match any non-type import from a relative path
    const runtimeRelativeImports = preloadSrc
      .split(/\r?\n/)
      .filter((line) => /^\s*import\s+(?!type\b)/.test(line) && /['"]\.\.?\//.test(line));
    expect(runtimeRelativeImports).toEqual([]);
  });

  it('ensures every Sidebar navigation item renders a view in App.tsx', () => {
    const sidebarSrc = fs.readFileSync(
      path.join(process.cwd(), 'src', 'renderer', 'components', 'Sidebar.tsx'),
      'utf8'
    );
    const appSrc = fs.readFileSync(path.join(process.cwd(), 'src', 'renderer', 'App.tsx'), 'utf8');
    const navIds = Array.from(sidebarSrc.matchAll(/\{\s*id:\s*'([a-z]+)'/g)).map((m) => m[1]);
    expect(navIds.length).toBeGreaterThanOrEqual(18);
    for (const id of navIds) {
      expect(appSrc).toContain(`activeSection === '${id}'`);
    }
  });

  it('ensures every IPC channel used in preload exists in IPC_CHANNELS', () => {
    const preloadSrc = fs.readFileSync(path.join(process.cwd(), 'src', 'preload', 'index.ts'), 'utf8');
    const allChannels = new Set<string>(Object.values(IPC_CHANNELS));
    const usedChannels = Array.from(
      preloadSrc.matchAll(/ipcRenderer\.(?:invoke|on|removeListener)\('([^']+)'/g)
    ).map((m) => m[1]);
    expect(usedChannels.length).toBeGreaterThan(30);
    for (const ch of usedChannels) {
      expect(allChannels.has(ch)).toBe(true);
    }
  });

  it('parses live Fastboot partitions from getvar all and blocks protected identity partitions', () => {
    const parts = parseFastbootPartitionsFromRaw({
      'partition-type:boot_a': 'raw',
      'partition-size:boot_a': '0x4000000',
      'partition-type:init_boot_a': 'raw',
      'partition-size:init_boot_a': '0x800000',
      'partition-type:super': 'raw',
      'partition-size:super': '0x200000000',
      'partition-type:efs': 'ext4',
      'partition-size:efs': '0x1400000',
      'partition-type:nvram': 'raw',
      'partition-size:nvram': '0x4000000',
    });
    expect(parts.map((p) => p.name)).toEqual(['boot_a', 'init_boot_a', 'super']);
    expect(parts.find((p) => p.name === 'boot_a')?.sizeLabel).toBe('64.0 MB');
    expect(parts.find((p) => p.name === 'super')?.sizeLabel).toBe('8.00 GB');

    expect(isValidPartitionName('system_ext_a')).toBe(true);
    expect(isValidPartitionName('init_boot_b')).toBe(true);
    expect(isValidPartitionName('efs')).toBe(false);
    expect(isValidPartitionName('nvram')).toBe(false);
    expect(isValidPartitionName('persist')).toBe(false);
  });
});
