import fs from 'fs';
import type { ConnectedDevice, FirmwarePackage, UsbDriverDevice } from '../../shared/types';

export interface VendorInspectionSummary {
  vendor: 'Samsung' | 'MediaTek' | 'Qualcomm';
  detectedDevices: ConnectedDevice[];
  usbInterfaces: UsbDriverDevice[];
  compatibleFirmwareCount: number;
  authorizedToolConfigured: boolean;
  authorizedToolPath: string;
  driverHealthy: boolean;
  supportedOperations: string[];
  unsupportedOperations: string[];
  guidanceSteps: string[];
}

export function inspectSamsungStatus(
  devices: ConnectedDevice[],
  usbDevices: UsbDriverDevice[],
  firmwareList: FirmwarePackage[],
  odinToolPath: string
): VendorInspectionSummary {
  const detectedDevices = devices.filter(
    (d) =>
      d.manufacturer.toLowerCase().includes('samsung') ||
      d.brand.toLowerCase().includes('samsung') ||
      d.model.toUpperCase().startsWith('SM-')
  );
  const usbInterfaces = usbDevices.filter((u) => u.vendorCategory === 'Samsung');
  const compatibleFirmwareCount = firmwareList.filter(
    (f) => f.manufacturer.toLowerCase() === 'samsung' || f.format === 'tar.md5' || f.format === 'tar'
  ).length;
  const authorizedToolConfigured = Boolean(odinToolPath && fs.existsSync(odinToolPath));
  const driverHealthy = usbInterfaces.length === 0 || usbInterfaces.every((u) => !u.hasDriverIssue);

  return {
    vendor: 'Samsung',
    detectedDevices,
    usbInterfaces,
    compatibleFirmwareCount,
    authorizedToolConfigured,
    authorizedToolPath: odinToolPath,
    driverHealthy,
    supportedOperations: [
      'Samsung ADB device detection & model identification (SM-XXXX)',
      'TAR / TAR.MD5 firmware package inspection & embedded MD5 integrity verification',
      'Firmware version comparison against connected device build',
      'Windows Samsung USB Driver health diagnostics',
      'Download Mode entry guidance & authorized Samsung Smart Switch / Odin workflow handoff',
    ],
    unsupportedOperations: [
      'Independent unauthenticated Odin protocol flashing (requires Samsung-authorized tooling)',
      'FRP / Knox / Reactivation Lock / Bootloader security bypasses',
      'Unauthorized IMEI or EFS partition modification',
    ],
    guidanceSteps: [
      '1. Power off the Samsung device completely.',
      '2. Hold Volume Up + Volume Down simultaneously while connecting a data-capable USB cable to the PC (on older models with a Home button: Volume Down + Home + Power).',
      '3. On the blue warning screen, press Volume Up once to confirm entry into Download Mode.',
      '4. Verify the Samsung Mobile USB Modem / Composite interface shows Status: OK in Driver Diagnostics.',
      '5. Inspect and verify your official TAR.MD5 package checksums in Firmware Manager, then launch your authorized Samsung servicing tool (Smart Switch Emergency Recovery or authorized Odin).',
    ],
  };
}

export function inspectMediaTekStatus(
  devices: ConnectedDevice[],
  usbDevices: UsbDriverDevice[],
  firmwareList: FirmwarePackage[],
  mtkToolPath: string
): VendorInspectionSummary {
  const detectedDevices = devices.filter((d) => {
    const c = `${d.chipsetPlatform} ${d.manufacturer} ${d.model}`.toLowerCase();
    return c.includes('mt6') || c.includes('mt8') || c.includes('mediatek') || c.includes('mtk') || c.includes('dimensity') || c.includes('helio');
  });
  const usbInterfaces = usbDevices.filter((u) => u.vendorCategory === 'MediaTek');
  const compatibleFirmwareCount = firmwareList.filter((f) =>
    f.entries.some((e) => e.name.toLowerCase().includes('scatter') || e.name.toLowerCase().includes('preloader'))
  ).length;
  const authorizedToolConfigured = Boolean(mtkToolPath && fs.existsSync(mtkToolPath));
  const driverHealthy = usbInterfaces.length === 0 || usbInterfaces.every((u) => !u.hasDriverIssue);

  return {
    vendor: 'MediaTek',
    detectedDevices,
    usbInterfaces,
    compatibleFirmwareCount,
    authorizedToolConfigured,
    authorizedToolPath: mtkToolPath,
    driverHealthy,
    supportedOperations: [
      'MediaTek chipset & hardware platform identification via ADB (`ro.board.platform` / `ro.mediatek.platform`)',
      'MediaTek USB VCOM / PreLoader / CDC driver detection & error diagnostics',
      'Firmware package inspection (scatter/partition inventory & SHA-256 checksum verification)',
      'Standard ADB & unlocked Fastboot diagnostics and recovery guidance',
      'Authorized OEM MediaTek SP Flash Tool workflow integration',
    ],
    unsupportedOperations: [
      'BootROM (BROM) exploits or SLA/DAA authentication bypasses',
      'Locked bootloader bypass or unauthorized RPMB / NVRAM credential extraction',
      'Unauthenticated low-level PreLoader flashing without OEM signed Download Agent (DA)',
    ],
    guidanceSteps: [
      '1. Install the official signed MediaTek USB VCOM / CDC Windows driver.',
      '2. Verify chipset platform and build version via ADB Diagnostics before downloading stock firmware.',
      '3. Import the official OEM firmware archive into Firmware Manager to verify SHA-256 integrity.',
      '4. For low-level recovery on MediaTek chipsets, use the OEM-authorized SP Flash Tool with the official signed Download Agent (DA) and scatter file.',
    ],
  };
}

export function inspectQualcommStatus(
  devices: ConnectedDevice[],
  usbDevices: UsbDriverDevice[],
  firmwareList: FirmwarePackage[],
  qcomToolPath: string
): VendorInspectionSummary {
  const detectedDevices = devices.filter((d) => {
    const c = `${d.chipsetPlatform} ${d.manufacturer} ${d.model}`.toLowerCase();
    return (
      c.includes('qcom') ||
      c.includes('qualcomm') ||
      c.includes('msm') ||
      c.includes('sdm') ||
      c.includes('sm8') ||
      c.includes('sm7') ||
      c.includes('sm6') ||
      c.includes('kona') ||
      c.includes('lahaina') ||
      c.includes('taro') ||
      c.includes('kalama') ||
      c.includes('pineapple')
    );
  });
  const usbInterfaces = usbDevices.filter((u) => u.vendorCategory === 'Qualcomm');
  const compatibleFirmwareCount = firmwareList.filter((f) =>
    f.entries.some((e) => /rawprogram|prog_firehose|patch\d+\.xml/i.test(e.name))
  ).length;
  const authorizedToolConfigured = Boolean(qcomToolPath && fs.existsSync(qcomToolPath));
  const driverHealthy = usbInterfaces.length === 0 || usbInterfaces.every((u) => !u.hasDriverIssue);

  return {
    vendor: 'Qualcomm',
    detectedDevices,
    usbInterfaces,
    compatibleFirmwareCount,
    authorizedToolConfigured,
    authorizedToolPath: qcomToolPath,
    driverHealthy,
    supportedOperations: [
      'Qualcomm Snapdragon chipset & SoC platform identification via ADB & Fastboot',
      'Qualcomm HS-USB Diagnostics / QDLoader 9008 port & driver detection',
      'Firmware package inspection (rawprogram XML / partition images & SHA-256 verification)',
      'Standard ADB & legitimately unlocked Fastboot flashing',
      'Authorized OEM QFIL / QPST / OEM Rescue Tool workflow guidance',
    ],
    unsupportedOperations: [
      'Unauthorized EDL (9008) Firehose authentication bypasses',
      'OEM account / server-signed programmer bypasses',
      'Protected partition credential extraction or bootloader lock circumvention',
    ],
    guidanceSteps: [
      '1. Install the official Qualcomm HS-USB Driver package for Windows.',
      '2. Use standard Fastboot mode for devices with a legitimately unlocked bootloader.',
      '3. If a device enumerates as Qualcomm HS-USB QDLoader 9008 (EDL), official OEM-signed Firehose programmers and authorized service credentials are required.',
      '4. Verify your stock firmware package integrity in Firmware Manager before proceeding with OEM-authorized recovery tools.',
    ],
  };
}
