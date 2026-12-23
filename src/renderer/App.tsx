import React, { useCallback, useEffect, useState } from 'react';
import type {
  AppSettings,
  DeviceDetectionResult,
  FirmwarePackage,
  LiveConsoleLine,
  NavSection,
  OperationRecord,
} from '@shared/types';
import type { ApprovedAdbCmdInfo } from './types/electron';
import { Sidebar } from './components/Sidebar';
import { TopBar } from './components/TopBar';
import { SplashScreen } from './components/SplashScreen';
import { ToastContainer, type ToastMessage } from './components/ToastContainer';
import { LiveConsoleDrawer } from './components/LiveConsoleDrawer';
import { ErrorBoundary } from './components/ErrorBoundary';
import { DashboardView } from './views/DashboardView';
import { DeviceManagerView } from './views/DeviceManagerView';
import { BrandModelCatalogView } from './views/BrandModelCatalogView';
import { QuickServicingView } from './views/QuickServicingView';
import { AdvancedLabView } from './views/AdvancedLabView';
import { AdbToolkitView } from './views/AdbToolkitView';
import { LiveLogcatView } from './views/LiveLogcatView';
import { FileBrowserView } from './views/FileBrowserView';
import { AppBackupView } from './views/AppBackupView';
import { WirelessAdbView } from './views/WirelessAdbView';
import { FastbootToolkitView } from './views/FastbootToolkitView';
import { FlashingWorkspaceView } from './views/FlashingWorkspaceView';
import { FirmwareManagerView } from './views/FirmwareManagerView';
import { VendorServicesView } from './views/VendorServicesView';
import { DiagnosticsView } from './views/DiagnosticsView';
import { RecoveryCentreView } from './views/RecoveryCentreView';
import { ServiceTicketsView } from './views/ServiceTicketsView';
import { OperationHistoryView } from './views/OperationHistoryView';
import { SettingsView } from './views/SettingsView';
import { AboutView } from './views/AboutView';

export const App: React.FC = () => {
  const [booting, setBooting] = useState(true);
  const [bootStatus, setBootStatus] = useState('Initializing SQLite database & platform tools...');
  const [activeSection, setActiveSection] = useState<NavSection>('dashboard');
  const [detection, setDetection] = useState<DeviceDetectionResult | null>(null);
  const [scanning, setScanning] = useState(false);
  const [selectedSerial, setSelectedSerial] = useState<string | null>(null);
  const [firmwareList, setFirmwareList] = useState<FirmwarePackage[]>([]);
  const [operations, setOperations] = useState<OperationRecord[]>([]);
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [maskSerial, setMaskSerial] = useState(true);
  const [autoScan, setAutoScan] = useState(true);
  const [consoleOpen, setConsoleOpen] = useState(true);
  const [consoleLines, setConsoleLines] = useState<LiveConsoleLine[]>([
    {
      id: 'boot-init',
      timestamp: new Date().toLocaleTimeString(),
      level: 'info',
      source: 'system',
      message: 'G-SMART FLASH Console initialized — GREG-SMART IMARA TECHNOLOGIES',
    },
  ]);
  const [approvedCommands, setApprovedCommands] = useState<ApprovedAdbCmdInfo[]>([]);
  const [appInfo, setAppInfo] = useState<{
    name: string;
    developer: string;
    tagline: string;
    version: string;
    electronVersion: string;
    nodeVersion: string;
    platform: string;
    arch: string;
  } | null>(null);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const appendConsole = useCallback(
    (level: LiveConsoleLine['level'], source: string, message: string) => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      setConsoleLines((prev) => [
        ...prev.slice(-249),
        { id, timestamp: new Date().toLocaleTimeString(), level, source, message },
      ]);
    },
    []
  );

  const addToast = useCallback(
    (type: ToastMessage['type'], title: string, message?: string) => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      setToasts((prev) => [...prev, { id, type, title, message }]);
      const levelMap: Record<ToastMessage['type'], LiveConsoleLine['level']> = {
        success: 'ok',
        error: 'fail',
        warn: 'warn',
        info: 'info',
      };
      appendConsole(levelMap[type], title, message || title);
      setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 5000);
    },
    [appendConsole]
  );

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const refreshDevices = useCallback(async () => {
    setScanning(true);
    try {
      const res = await window.gsmart.scanDevices();
      setDetection(res);
      setSelectedSerial((prev) => {
        if (prev && res.devices.some((d) => d.serial === prev)) return prev;
        return res.devices[0]?.serial || null;
      });
    } catch (e) {
      addToast('error', 'Device Scan Failed', (e as Error).message);
    } finally {
      setScanning(false);
    }
  }, [addToast]);

  const refreshFirmware = useCallback(async () => {
    const list = await window.gsmart.listFirmware();
    setFirmwareList(list);
  }, []);

  const refreshOperations = useCallback(async () => {
    const ops = await window.gsmart.listOperations();
    setOperations(ops);
  }, []);

  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        setBootStatus('Loading application settings & SQLite library...');
        const [info, s, fw, ops] = await Promise.all([
          window.gsmart.getAppInfo(),
          window.gsmart.getSettings(),
          window.gsmart.listFirmware(),
          window.gsmart.listOperations(),
        ]);
        if (!mounted) return;
        setAppInfo(info);
        setApprovedCommands(info.approvedAdbCommands || []);
        setSettings(s);
        setMaskSerial(s.maskSerialNumbers);
        setFirmwareList(fw);
        setOperations(ops);

        setBootStatus('Scanning ADB, Fastboot & Windows USB drivers...');
        const det = await window.gsmart.scanDevices();
        if (!mounted) return;
        setDetection(det);
        setSelectedSerial(det.devices[0]?.serial || null);
      } catch (err) {
        console.error(err);
      } finally {
        if (mounted) {
          setTimeout(() => setBooting(false), 350);
        }
      }
    })();
    return () => {
      mounted = false;
    };
  }, []);

  const handleSaveSettings = async (partial: Partial<AppSettings>) => {
    const updated = await window.gsmart.updateSettings(partial);
    setSettings(updated);
    setMaskSerial(updated.maskSerialNumbers);
    await refreshDevices();
  };

  // Real-time background USB/ADB/Fastboot auto-detection polling
  useEffect(() => {
    if (booting || !autoScan) return;
    const intervalMs = Math.max(settings?.autoRefreshIntervalMs || 5000, 3000);
    const timer = setInterval(() => {
      if (!scanning) {
        window.gsmart
          .scanDevices()
          .then((res) => {
            setDetection(res);
            setSelectedSerial((prev) => {
              if (prev && res.devices.some((d) => d.serial === prev)) return prev;
              return res.devices[0]?.serial || null;
            });
          })
          .catch(() => {});
      }
    }, intervalMs);
    return () => clearInterval(timer);
  }, [booting, autoScan, scanning, settings?.autoRefreshIntervalMs]);

  const selectedDevice =
    detection?.devices.find((d) => d.serial === selectedSerial) || detection?.devices[0] || null;

  return (
    <div className={`h-screen w-screen flex overflow-hidden ${settings?.theme === 'midnight' ? 'bg-[#050810]' : 'bg-surface-950'}`}>
      {booting && <SplashScreen statusText={bootStatus} />}

      <Sidebar
        active={activeSection}
        onNavigate={setActiveSection}
        deviceCount={detection?.devices.length || 0}
      />

      <div className="flex-1 flex flex-col min-w-0 h-full">
        <TopBar
          status={detection?.status || 'disconnected'}
          scanning={scanning}
          devices={detection?.devices || []}
          usbDevices={detection?.usbDevices || []}
          selectedSerial={selectedSerial}
          onSelectSerial={setSelectedSerial}
          onRefresh={refreshDevices}
          maskSerial={maskSerial}
          onToggleMask={() => setMaskSerial((m) => !m)}
          autoScan={autoScan}
          onToggleAutoScan={() => setAutoScan((a) => !a)}
          onOpenDeviceManager={async () => {
            const res = await window.gsmart.openDeviceManager();
            if (!res.success) addToast('error', 'Device Manager', res.error || 'Could not launch devmgmt.msc');
            else appendConsole('info', 'windows', 'Opened Windows Device Manager (devmgmt.msc)');
          }}
        />

        <div className="flex-1 flex min-h-0 overflow-hidden">
        <main className="flex-1 overflow-y-auto p-6">
          <ErrorBoundary key={activeSection} sectionName={activeSection}>
          {activeSection === 'dashboard' && (
            <DashboardView
              detection={detection}
              selectedDevice={selectedDevice}
              firmwareList={firmwareList}
              operations={operations}
              maskSerial={maskSerial}
              onNavigate={setActiveSection}
            />
          )}

          {activeSection === 'devices' && (
            <DeviceManagerView
              detection={detection}
              selectedSerial={selectedSerial}
              onSelectSerial={setSelectedSerial}
              onRefresh={refreshDevices}
              maskSerial={maskSerial}
            />
          )}

          {activeSection === 'models' && <BrandModelCatalogView onNavigate={setActiveSection} />}

          {activeSection === 'quickservice' && (
            <QuickServicingView
              device={selectedDevice}
              onToast={addToast}
              onRefreshOperations={refreshOperations}
            />
          )}

          {activeSection === 'advanced' && (
            <AdvancedLabView
              devices={detection?.devices || []}
              selectedDevice={selectedDevice}
              maskSerial={maskSerial}
              onToast={addToast}
              onRefreshOperations={refreshOperations}
            />
          )}

          {activeSection === 'adb' && (
            <AdbToolkitView
              device={selectedDevice}
              approvedCommands={approvedCommands}
              onToast={addToast}
              onRefreshOperations={refreshOperations}
            />
          )}

          {activeSection === 'logcat' && <LiveLogcatView device={selectedDevice} onToast={addToast} />}

          {activeSection === 'files' && <FileBrowserView device={selectedDevice} onToast={addToast} />}

          {activeSection === 'apps' && (
            <AppBackupView device={selectedDevice} onToast={addToast} onRefreshOperations={refreshOperations} />
          )}

          {activeSection === 'wireless' && (
            <WirelessAdbView
              devices={detection?.devices || []}
              selectedDevice={selectedDevice}
              onRefreshDevices={refreshDevices}
              onToast={addToast}
              onRefreshOperations={refreshOperations}
            />
          )}

          {activeSection === 'fastboot' && (
            <FastbootToolkitView
              device={selectedDevice}
              onToast={addToast}
              onNavigate={setActiveSection}
              onRefreshOperations={refreshOperations}
            />
          )}

          {activeSection === 'flashing' && (
            <FlashingWorkspaceView
              device={selectedDevice}
              firmwareList={firmwareList}
              onRefreshFirmware={refreshFirmware}
              onToast={addToast}
              onRefreshOperations={refreshOperations}
            />
          )}

          {activeSection === 'firmware' && (
            <FirmwareManagerView
              firmwareList={firmwareList}
              selectedDevice={selectedDevice}
              onRefreshFirmware={refreshFirmware}
              onToast={addToast}
            />
          )}

          {activeSection === 'samsung' && (
            <VendorServicesView vendor="Samsung" onNavigate={setActiveSection} onToast={addToast} />
          )}

          {activeSection === 'mediatek' && (
            <VendorServicesView vendor="MediaTek" onNavigate={setActiveSection} onToast={addToast} />
          )}

          {activeSection === 'qualcomm' && (
            <VendorServicesView vendor="Qualcomm" onNavigate={setActiveSection} onToast={addToast} />
          )}

          {activeSection === 'diagnostics' && (
            <DiagnosticsView
              selectedDevice={selectedDevice}
              onToast={addToast}
              onRefreshOperations={refreshOperations}
            />
          )}

          {activeSection === 'recovery' && <RecoveryCentreView onNavigate={setActiveSection} />}

          {activeSection === 'tickets' && (
            <ServiceTicketsView selectedDevice={selectedDevice} onToast={addToast} />
          )}

          {activeSection === 'history' && (
            <OperationHistoryView
              operations={operations}
              onRefreshOperations={refreshOperations}
              onToast={addToast}
            />
          )}

          {activeSection === 'settings' && (
            <SettingsView
              settings={settings}
              detection={detection}
              onSaveSettings={handleSaveSettings}
              onToast={addToast}
            />
          )}

          {activeSection === 'about' && <AboutView appInfo={appInfo} />}
          </ErrorBoundary>
        </main>

        <LiveConsoleDrawer
          open={consoleOpen}
          onToggle={() => setConsoleOpen((o) => !o)}
          lines={consoleLines}
          onClear={() => setConsoleLines([])}
          onCopy={() => {
            const text = consoleLines
              .map((l) => `[${l.timestamp}] [${l.level.toUpperCase()}] [${l.source}] ${l.message}`)
              .join('\n');
            navigator.clipboard?.writeText(text);
            addToast('info', 'Console Copied', `${consoleLines.length} lines copied to clipboard.`);
          }}
        />
        </div>
      </div>

      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
};
