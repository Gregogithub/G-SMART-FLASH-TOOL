import type {
  ConnectedDevice,
  DeviceDetectionResult,
  DiagnosticCheckItem,
  DiagnosticReport,
} from '../../shared/types';
import { AdbService } from './adb-service';
import { FastbootService } from './fastboot-service';

export async function runDeviceDiagnostics(
  appVersion: string,
  detection: DeviceDetectionResult,
  selectedDevice: ConnectedDevice | null,
  adbService: AdbService,
  fastbootService: FastbootService
): Promise<DiagnosticReport> {
  const checks: DiagnosticCheckItem[] = [];
  let storageInfo: string | null = null;
  let batteryInfo: string | null = null;
  let buildInfo: Record<string, string> = {};
  let recentLogs = '';

  // 1. ADB binary check
  checks.push({
    id: 'adb-binary',
    name: 'ADB Platform Tool',
    category: 'adb',
    status: detection.adbAvailable ? 'pass' : 'fail',
    summary: detection.adbAvailable
      ? `Available (${detection.adbVersion || 'detected'})`
      : 'ADB executable not found',
    details: detection.adbPath || 'Configure ADB path in Settings or install Android SDK Platform-Tools.',
    recommendation: detection.adbAvailable
      ? undefined
      : 'Install Google Android SDK Platform-Tools and select adb.exe in Settings.',
  });

  // 2. Fastboot binary check
  checks.push({
    id: 'fastboot-binary',
    name: 'Fastboot Platform Tool',
    category: 'fastboot',
    status: detection.fastbootAvailable ? 'pass' : 'fail',
    summary: detection.fastbootAvailable
      ? `Available (${detection.fastbootVersion || 'detected'})`
      : 'Fastboot executable not found',
    details:
      detection.fastbootPath || 'Configure Fastboot path in Settings or install Android SDK Platform-Tools.',
    recommendation: detection.fastbootAvailable
      ? undefined
      : 'Install Google Android SDK Platform-Tools and select fastboot.exe in Settings.',
  });

  // 3. USB & Driver status check
  const driverIssues = detection.usbDevices.filter((u) => u.hasDriverIssue);
  checks.push({
    id: 'usb-drivers',
    name: 'Windows USB & Mobile Drivers',
    category: 'driver',
    status: driverIssues.length > 0 ? 'fail' : detection.usbDevices.length > 0 ? 'pass' : 'info',
    summary:
      driverIssues.length > 0
        ? `${driverIssues.length} USB device(s) reporting driver errors`
        : detection.usbDevices.length > 0
          ? `${detection.usbDevices.length} mobile/USB interface(s) healthy`
          : 'No mobile USB interfaces currently enumerated',
    details:
      detection.usbDevices.length > 0
        ? detection.usbDevices
            .map((u) => `${u.friendlyName} [${u.vendorCategory}] — Status: ${u.status} (Code ${u.problemCode})`)
            .join('\n')
        : 'Connect an Android device with a data-capable USB cable.',
    recommendation:
      driverIssues.length > 0 ? driverIssues[0].troubleshootingHint : undefined,
  });

  // 4. Connected Device checks
  if (!selectedDevice) {
    checks.push({
      id: 'device-connection',
      name: 'Target Device Connection',
      category: 'device',
      status: 'warn',
      summary: 'No Android device selected or connected',
      details: 'Connect a device via USB with USB Debugging enabled (ADB) or boot into Fastboot mode.',
      recommendation: 'Verify USB cable supports data transfer and USB Debugging is enabled in Developer Options.',
    });
  } else {
    checks.push({
      id: 'device-connection',
      name: 'Target Device Connection',
      category: 'device',
      status: selectedDevice.isAuthorized ? 'pass' : 'warn',
      summary: `${selectedDevice.manufacturer} ${selectedDevice.model} (${selectedDevice.mode.toUpperCase()})`,
      details: `State: ${selectedDevice.state} | Android: ${selectedDevice.androidVersion} | Build: ${selectedDevice.buildNumber}`,
      recommendation: selectedDevice.isAuthorized
        ? undefined
        : 'Authorize the RSA fingerprint prompt on the device screen.',
    });

    if (selectedDevice.mode === 'adb' && selectedDevice.isAuthorized) {
      // Build properties
      try {
        const props = await adbService.getDeviceProperties(selectedDevice.serial);
        const interestingKeys = [
          'ro.product.manufacturer',
          'ro.product.brand',
          'ro.product.model',
          'ro.product.device',
          'ro.build.version.release',
          'ro.build.version.sdk',
          'ro.build.display.id',
          'ro.build.version.security_patch',
          'ro.board.platform',
          'ro.product.cpu.abi',
          'ro.boot.verifiedbootstate',
          'ro.boot.flash.locked',
        ];
        for (const k of interestingKeys) {
          if (props[k]) buildInfo[k] = props[k];
        }
      } catch {
        // ignore
      }

      // Battery check
      const bat = await adbService.runRaw(['-s', selectedDevice.serial, 'shell', 'dumpsys', 'battery'], 6000);
      if (bat.success) {
        batteryInfo = bat.stdout;
        const level = selectedDevice.batteryLevel;
        checks.push({
          id: 'battery-health',
          name: 'Battery & Power Readiness',
          category: 'battery',
          status: level === null ? 'info' : level >= 50 ? 'pass' : level >= 30 ? 'warn' : 'fail',
          summary:
            level !== null
              ? `Charge: ${level}% (${selectedDevice.batteryStatus || 'Unknown'})`
              : 'Battery telemetry retrieved',
          details: bat.stdout.split(/\r?\n/).slice(0, 12).join('\n'),
          recommendation:
            level !== null && level < 50
              ? 'Charge the device to at least 50% before performing any firmware flashing operation.'
              : undefined,
        });
      }

      // Storage check
      const df = await adbService.runRaw(['-s', selectedDevice.serial, 'shell', 'df', '-h'], 6000);
      if (df.success) {
        storageInfo = df.stdout;
        checks.push({
          id: 'storage-space',
          name: 'Device Storage Partitions',
          category: 'storage',
          status: 'pass',
          summary: 'Storage partition table retrieved',
          details: df.stdout.split(/\r?\n/).slice(0, 12).join('\n'),
        });
      }

      // Recent logs
      const logcat = await adbService.runRaw(['-s', selectedDevice.serial, 'logcat', '-d', '-t', '60'], 8000);
      if (logcat.success) {
        recentLogs = logcat.stdout;
      }
    } else if (selectedDevice.mode === 'fastboot') {
      try {
        const vars = await fastbootService.getVars(selectedDevice.serial);
        buildInfo = {
          product: vars.product,
          variant: vars.variant,
          bootloader: vars.bootloaderVersion,
          baseband: vars.basebandVersion,
          unlocked: vars.unlocked,
          secure: vars.secure,
          currentSlot: vars.currentSlot,
        };
        checks.push({
          id: 'fastboot-vars',
          name: 'Fastboot Bootloader Telemetry',
          category: 'fastboot',
          status: vars.unlocked.toLowerCase() === 'yes' ? 'pass' : 'warn',
          summary: `Product: ${vars.product} | Unlocked: ${vars.unlocked}`,
          details: `Bootloader: ${vars.bootloaderVersion} | Slot: ${vars.currentSlot} | Secure: ${vars.secure}`,
          recommendation:
            vars.unlocked.toLowerCase() === 'no'
              ? 'Bootloader is locked. Only official OEM-signed recovery/OTA workflows are supported.'
              : undefined,
        });
      } catch {
        checks.push({
          id: 'fastboot-vars',
          name: 'Fastboot Bootloader Telemetry',
          category: 'fastboot',
          status: 'warn',
          summary: 'Could not retrieve full Fastboot variables',
          details: 'Some bootloaders restrict `fastboot getvar all`.',
        });
      }
    }
  }

  const hasFail = checks.some((c) => c.status === 'fail');
  const hasWarn = checks.some((c) => c.status === 'warn');

  return {
    generatedAt: new Date().toISOString(),
    appVersion,
    deviceSerial: selectedDevice ? selectedDevice.maskedSerial : null,
    deviceModel: selectedDevice ? `${selectedDevice.manufacturer} ${selectedDevice.model}` : null,
    overallStatus: hasFail ? 'critical' : hasWarn ? 'warning' : 'healthy',
    checks,
    storageInfo,
    batteryInfo,
    buildInfo,
    recentLogs,
  };
}
