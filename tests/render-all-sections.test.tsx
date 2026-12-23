import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { AppSettings, ConnectedDevice } from '../src/shared/types';
import { DashboardView } from '../src/renderer/views/DashboardView';
import { DeviceManagerView } from '../src/renderer/views/DeviceManagerView';
import { BrandModelCatalogView } from '../src/renderer/views/BrandModelCatalogView';
import { QuickServicingView } from '../src/renderer/views/QuickServicingView';
import { AdvancedLabView } from '../src/renderer/views/AdvancedLabView';
import { AdbToolkitView } from '../src/renderer/views/AdbToolkitView';
import { LiveLogcatView } from '../src/renderer/views/LiveLogcatView';
import { FileBrowserView } from '../src/renderer/views/FileBrowserView';
import { AppBackupView } from '../src/renderer/views/AppBackupView';
import { WirelessAdbView } from '../src/renderer/views/WirelessAdbView';
import { FastbootToolkitView } from '../src/renderer/views/FastbootToolkitView';
import { FlashingWorkspaceView } from '../src/renderer/views/FlashingWorkspaceView';
import { FirmwareManagerView } from '../src/renderer/views/FirmwareManagerView';
import { VendorServicesView } from '../src/renderer/views/VendorServicesView';
import { DiagnosticsView } from '../src/renderer/views/DiagnosticsView';
import { RecoveryCentreView } from '../src/renderer/views/RecoveryCentreView';
import { ServiceTicketsView } from '../src/renderer/views/ServiceTicketsView';
import { OperationHistoryView } from '../src/renderer/views/OperationHistoryView';
import { SettingsView } from '../src/renderer/views/SettingsView';
import { AboutView } from '../src/renderer/views/AboutView';
import { App } from '../src/renderer/App';

const noop = () => {};
const asyncNoop = async () => {};

const mockDevice: ConnectedDevice = {
  serial: 'R58N12345AB',
  maskedSerial: 'R58*****5AB',
  mode: 'adb',
  state: 'device',
  manufacturer: 'Google',
  brand: 'google',
  model: 'Pixel 8',
  deviceCode: 'shiba',
  androidVersion: '15',
  sdkVersion: '35',
  buildNumber: 'AP2A.240905.003',
  securityPatch: '2026-01-05',
  batteryLevel: 82,
  batteryStatus: 'Charging',
  chipsetPlatform: 'zuma',
  cpuAbi: 'arm64-v8a',
  bootloaderUnlocked: true,
  isAuthorized: true,
  isSupported: true,
  compatibilityNotes: [],
  firstSeenAt: '2026-01-01T00:00:00.000Z',
  lastSeenAt: '2026-01-01T00:00:00.000Z',
};

const mockSettings: AppSettings = {
  theme: 'dark',
  firmwareDirectory: 'C:\\firmware',
  adbPath: '',
  fastbootPath: '',
  autoRefreshIntervalMs: 5000,
  maskSerialNumbers: true,
  logRetentionDays: 30,
  backupBeforeFlashPrompt: true,
  backupDirectory: 'C:\\backups',
  checkUpdatesOnStartup: false,
  samsungOdinToolPath: '',
  mtkAuthorizedToolPath: '',
  qualcommAuthorizedToolPath: '',
};

describe('All 22 Navigation Sections Render Cleanly Without Errors', () => {
  const cases: [string, React.ReactElement][] = [
    ['App Shell', <App />],
    ['Dashboard (disconnected)', <DashboardView detection={null} selectedDevice={null} firmwareList={[]} operations={[]} maskSerial onNavigate={noop} />],
    ['Dashboard (connected)', <DashboardView detection={null} selectedDevice={mockDevice} firmwareList={[]} operations={[]} maskSerial onNavigate={noop} />],
    ['Device Manager', <DeviceManagerView detection={null} selectedSerial={null} onSelectSerial={noop} onRefresh={noop} maskSerial />],
    ['Brand & Model DB', <BrandModelCatalogView onNavigate={noop} />],
    ['Quick Servicing', <QuickServicingView device={mockDevice} onToast={noop} onRefreshOperations={noop} />],
    ['Advanced Lab', <AdvancedLabView devices={[mockDevice]} selectedDevice={mockDevice} maskSerial onToast={noop} onRefreshOperations={noop} />],
    ['ADB Toolkit', <AdbToolkitView device={mockDevice} approvedCommands={[]} onToast={noop} onRefreshOperations={noop} />],
    ['Live Logcat', <LiveLogcatView device={mockDevice} onToast={noop} />],
    ['File Browser', <FileBrowserView device={mockDevice} onToast={noop} />],
    ['App Backup', <AppBackupView device={mockDevice} onToast={noop} onRefreshOperations={noop} />],
    ['Wireless ADB', <WirelessAdbView devices={[mockDevice]} selectedDevice={mockDevice} onRefreshDevices={asyncNoop} onToast={noop} onRefreshOperations={noop} />],
    ['Fastboot Toolkit', <FastbootToolkitView device={null} onToast={noop} onNavigate={noop} onRefreshOperations={noop} />],
    ['Flashing Workspace', <FlashingWorkspaceView device={null} firmwareList={[]} onToast={noop} onRefreshOperations={noop} />],
    ['Firmware Manager', <FirmwareManagerView firmwareList={[]} selectedDevice={null} onRefreshFirmware={noop} onToast={noop} />],
    ['Samsung Services', <VendorServicesView vendor="Samsung" onNavigate={noop} onToast={noop} />],
    ['MediaTek Services', <VendorServicesView vendor="MediaTek" onNavigate={noop} onToast={noop} />],
    ['Qualcomm Services', <VendorServicesView vendor="Qualcomm" onNavigate={noop} onToast={noop} />],
    ['Device Diagnostics', <DiagnosticsView selectedDevice={mockDevice} onToast={noop} onRefreshOperations={noop} />],
    ['Recovery Centre', <RecoveryCentreView onNavigate={noop} />],
    ['Service Tickets', <ServiceTicketsView selectedDevice={mockDevice} onToast={noop} />],
    ['Operation History', <OperationHistoryView operations={[]} onRefreshOperations={noop} onToast={noop} />],
    ['Settings (loading)', <SettingsView settings={null} detection={null} onSaveSettings={asyncNoop} onToast={noop} />],
    ['Settings (loaded)', <SettingsView settings={mockSettings} detection={null} onSaveSettings={asyncNoop} onToast={noop} />],
    ['About', <AboutView appInfo={null} />],
  ];

  for (const [name, element] of cases) {
    it(`renders ${name} without throwing`, () => {
      const html = renderToStaticMarkup(element);
      expect(html.length).toBeGreaterThan(20);
      expect(html).not.toContain('Section Error');
    });
  }
});
