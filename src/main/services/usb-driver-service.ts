import { execFile } from 'child_process';
import { promisify } from 'util';
import type { UsbDriverDevice } from '../../shared/types';

const execFileAsync = promisify(execFile);

export function extractUsbMeta(friendlyName: string, instanceId: string): {
  vid: string | null;
  pid: string | null;
  comPort: string | null;
} {
  const vidMatch = instanceId.match(/VID_([0-9A-F]{4})/i);
  const pidMatch = instanceId.match(/PID_([0-9A-F]{4})/i);
  const comMatch = friendlyName.match(/\((COM\d+)\)/i);
  return {
    vid: vidMatch ? vidMatch[1].toUpperCase() : null,
    pid: pidMatch ? pidMatch[1].toUpperCase() : null,
    comPort: comMatch ? comMatch[1].toUpperCase() : null,
  };
}

/**
 * Inspects Windows Plug-and-Play USB/Android/Mobile devices and detects
 * missing drivers or error states without requiring third-party native binaries.
 */
export async function scanWindowsUsbDrivers(): Promise<UsbDriverDevice[]> {
  if (process.platform !== 'win32') return [];

  const psScript = `
    $ErrorActionPreference = 'SilentlyContinue'
    $devs = Get-PnpDevice | Where-Object {
      $_.Class -in @('AndroidUsbDeviceClass','USBDevice','Ports','Modem','WPD','Unknown') -or
      $_.FriendlyName -match 'Android|ADB|Fastboot|Bootloader|Samsung|SAMSUNG|Qualcomm|QDLoader|MediaTek|MTK|PreLoader|Pixel|Xiaomi|OnePlus|Motorola' -or
      $_.InstanceId -match 'VID_18D1|VID_04E8|VID_05C6|VID_0E8D|VID_2717|VID_2A70|VID_22B8|VID_12D1|VID_2A45'
    } | Select-Object FriendlyName, InstanceId, Status, Problem, Manufacturer, Service
    if ($null -eq $devs) { '[]' } else { $devs | ConvertTo-Json -Compress }
  `;

  try {
    const { stdout } = await execFileAsync(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-Command', psScript],
      { timeout: 8000, windowsHide: true, maxBuffer: 4 * 1024 * 1024 }
    );

    const trimmed = stdout.trim();
    if (!trimmed || trimmed === '[]') return [];

    const parsed = JSON.parse(trimmed);
    const list = Array.isArray(parsed) ? parsed : [parsed];

    return list
      .filter((item) => item && (item.FriendlyName || item.InstanceId))
      .map((item) => {
        const name = String(item.FriendlyName || 'Unknown USB Device');
        const instanceId = String(item.InstanceId || '');
        const status = String(item.Status || 'Unknown');
        const problemCode = Number(item.Problem || 0);
        const manufacturer = String(item.Manufacturer || 'Unknown');
        const service = String(item.Service || '');
        const combined = `${name} ${instanceId} ${manufacturer}`.toUpperCase();

        let vendorCategory: UsbDriverDevice['vendorCategory'] = 'Other';
        if (combined.includes('SAMSUNG') || combined.includes('VID_04E8')) {
          vendorCategory = 'Samsung';
        } else if (
          combined.includes('QUALCOMM') ||
          combined.includes('QDLOADER') ||
          combined.includes('VID_05C6')
        ) {
          vendorCategory = 'Qualcomm';
        } else if (
          combined.includes('MEDIATEK') ||
          combined.includes('MTK') ||
          combined.includes('PRELOADER') ||
          combined.includes('VID_0E8D')
        ) {
          vendorCategory = 'MediaTek';
        } else if (combined.includes('FASTBOOT') || combined.includes('BOOTLOADER')) {
          vendorCategory = 'Fastboot';
        } else if (
          combined.includes('ANDROID') ||
          combined.includes('ADB') ||
          combined.includes('VID_18D1')
        ) {
          vendorCategory = 'Android/ADB';
        }

        const hasDriverIssue =
          status.toUpperCase() !== 'OK' || problemCode !== 0 || name.toLowerCase().includes('unknown');

        let troubleshootingHint = 'Driver operating normally.';
        if (hasDriverIssue) {
          if (vendorCategory === 'Samsung') {
            troubleshootingHint =
              'Install the official Samsung Android USB Driver for Windows and reconnect the device.';
          } else if (vendorCategory === 'Qualcomm') {
            troubleshootingHint =
              'Install the official Qualcomm HS-USB Diagnostics/QDLoader driver from your OEM support package.';
          } else if (vendorCategory === 'MediaTek') {
            troubleshootingHint =
              'Install the official signed MediaTek USB VCOM / CDC driver and reconnect the device.';
          } else if (vendorCategory === 'Fastboot') {
            troubleshootingHint =
              'Install the Google USB Driver (WinUSB / Android Bootloader Interface) via Windows Update or Device Manager.';
          } else {
            troubleshootingHint =
              'Driver missing or malfunctioning (Code ' +
              problemCode +
              '). Install the Google USB Driver or OEM USB driver, then reconnect the USB cable.';
          }
        }

        const meta = extractUsbMeta(name, instanceId);

        return {
          friendlyName: name,
          instanceId,
          status,
          problemCode,
          manufacturer,
          service,
          vendorCategory,
          hasDriverIssue,
          troubleshootingHint,
          vid: meta.vid,
          pid: meta.pid,
          comPort: meta.comPort,
        };
      });
  } catch {
    return [];
  }
}
