import React, { useState } from 'react';
import { HardDrive, Layers, Power, RefreshCw, ShieldAlert, Zap } from 'lucide-react';
import type { ConnectedDevice, FastbootVars, NavSection, SlotStatusInfo } from '@shared/types';
import { ConfirmDialog } from '../components/ConfirmDialog';

interface FastbootToolkitViewProps {
  device: ConnectedDevice | null;
  onToast: (type: 'success' | 'error' | 'warn' | 'info', title: string, message?: string) => void;
  onNavigate: (section: NavSection) => void;
  onRefreshOperations: () => void;
}

export const FastbootToolkitView: React.FC<FastbootToolkitViewProps> = ({
  device,
  onToast,
  onNavigate,
  onRefreshOperations,
}) => {
  const [vars, setVars] = useState<FastbootVars | null>(null);
  const [slotInfo, setSlotInfo] = useState<SlotStatusInfo | null>(null);
  const [pendingSlot, setPendingSlot] = useState<'a' | 'b' | null>(null);
  const [busy, setBusy] = useState(false);
  const [output, setOutput] = useState('Connect a compatible device in Fastboot mode to query bootloader variables.');

  const isFastbootReady = Boolean(device && device.mode === 'fastboot');

  const handleLoadVars = async () => {
    if (!device) return;
    setBusy(true);
    try {
      const [res, slots] = await Promise.all([
        window.gsmart.fastbootGetVars(device.serial),
        window.gsmart.fastbootSlotInfo(device.serial),
      ]);
      setVars(res);
      setSlotInfo(slots);
      setOutput(
        Object.entries(res.raw)
          .map(([k, v]) => `${k}: ${v}`)
          .join('\n') || 'No variables returned by bootloader.'
      );
      onToast('success', 'Fastboot Variables Loaded', `Product: ${res.product}`);
    } catch (e) {
      onToast('error', 'Fastboot Query Failed', (e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmSlotSwitch = async () => {
    if (!device || !pendingSlot) return;
    const slot = pendingSlot;
    setPendingSlot(null);
    setBusy(true);
    try {
      const res = await window.gsmart.fastbootSetActiveSlot(device.serial, slot);
      setOutput(`${res.command}\n${res.stdout}\n${res.stderr}`.trim());
      onToast(
        res.success ? 'success' : 'error',
        `Active Slot → ${slot.toUpperCase()}`,
        res.success ? `Bootloader active slot switched to ${slot.toUpperCase()}.` : res.stderr
      );
      if (res.success) {
        const updatedSlots = await window.gsmart.fastbootSlotInfo(device.serial);
        setSlotInfo(updatedSlots);
      }
      onRefreshOperations();
    } catch (e) {
      onToast('error', 'Slot Switch Failed', (e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const handleReboot = async (target: 'system' | 'bootloader' | 'recovery' | 'fastboot') => {
    if (!device) return;
    setBusy(true);
    try {
      const res = await window.gsmart.fastbootReboot(device.serial, target);
      setOutput(`${res.command}\n${res.stdout}\n${res.stderr}`.trim());
      onToast(
        res.success ? 'success' : 'error',
        `Fastboot Reboot (${target})`,
        res.success ? 'Command sent.' : res.stderr
      );
      onRefreshOperations();
    } catch (e) {
      onToast('error', 'Reboot Failed', (e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-lg font-bold text-white">Fastboot Toolkit</h1>
          <p className="text-xs text-slate-400">
            Bootloader inspection and reboot controls for compatible Fastboot devices.
          </p>
        </div>
        <button type="button" onClick={() => onNavigate('flashing')} className="btn-primary text-xs">
          <Zap className="w-4 h-4" /> Open Flashing Workspace
        </button>
      </div>

      <div className="p-4 rounded-xl bg-surface-900 border border-slate-800 flex items-start gap-3">
        <ShieldAlert className="w-5 h-5 text-brand-400 shrink-0 mt-0.5" />
        <div className="text-xs text-slate-300">
          <span className="font-semibold text-white">Security &amp; Compliance Policy:</span> G-SMART FLASH
          strictly respects Android Verified Boot (AVB), bootloader locks, and OEM security boundaries. It does
          not bypass bootloader locks or manufacturer authentication.
        </div>
      </div>

      {!isFastbootReady && (
        <div className="p-4 rounded-xl bg-amber-500/10 border border-amber-500/30 text-xs text-amber-200">
          No device is currently connected in Fastboot mode. Use ADB Toolkit &quot;Reboot Bootloader&quot; or
          hardware key combinations to enter Fastboot mode, then click Refresh Devices.
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="card-panel p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-white flex items-center gap-2">
              <HardDrive className="w-4 h-4 text-brand-400" /> Bootloader Information
            </h2>
            <button
              type="button"
              disabled={!isFastbootReady || busy}
              onClick={handleLoadVars}
              className="btn-secondary !py-1.5 !px-3 text-xs"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${busy ? 'animate-spin' : ''}`} /> Query getvar all
            </button>
          </div>

          <div className="grid grid-cols-2 gap-3 text-xs">
            <VarBox label="Product" value={vars?.product || device?.model || '—'} />
            <VarBox label="Variant" value={vars?.variant || '—'} />
            <VarBox label="Bootloader Version" value={vars?.bootloaderVersion || '—'} />
            <VarBox label="Baseband Version" value={vars?.basebandVersion || '—'} />
            <VarBox label="Unlocked" value={vars?.unlocked || '—'} />
            <VarBox label="Secure Boot" value={vars?.secure || '—'} />
            <VarBox label="Active Slot" value={vars?.currentSlot || '—'} />
            <VarBox label="Max Download Size" value={vars?.maxDownloadSize || '—'} />
          </div>

          <div className="pt-2 border-t border-slate-800">
            <div className="text-xs font-semibold text-slate-300 mb-2 flex items-center gap-1.5">
              <Power className="w-3.5 h-3.5 text-brand-400" /> Fastboot Reboot Controls
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              <button
                type="button"
                disabled={!isFastbootReady || busy}
                onClick={() => handleReboot('system')}
                className="btn-secondary text-xs"
              >
                System
              </button>
              <button
                type="button"
                disabled={!isFastbootReady || busy}
                onClick={() => handleReboot('bootloader')}
                className="btn-secondary text-xs"
              >
                Bootloader
              </button>
              <button
                type="button"
                disabled={!isFastbootReady || busy}
                onClick={() => handleReboot('fastboot')}
                className="btn-secondary text-xs text-sky-300"
              >
                Fastbootd
              </button>
              <button
                type="button"
                disabled={!isFastbootReady || busy}
                onClick={() => handleReboot('recovery')}
                className="btn-secondary text-xs"
              >
                Recovery
              </button>
            </div>
          </div>

          <div className="pt-3 border-t border-slate-800 space-y-2.5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-slate-300 flex items-center gap-1.5">
                <Layers className="w-3.5 h-3.5 text-sky-400" /> A/B Slot Manager
              </span>
              <span className="font-mono text-slate-400">
                Active: <strong className="text-brand-300 uppercase">{slotInfo?.currentSlot || '—'}</strong>
              </span>
            </div>
            {slotInfo && (
              <div className="grid grid-cols-2 gap-2 text-[11px] text-slate-400">
                <div className="p-2 rounded bg-surface-950 border border-slate-800">
                  Slot A: ok={slotInfo.slotASuccessful} / unboot={slotInfo.slotAUnbootable}
                </div>
                <div className="p-2 rounded bg-surface-950 border border-slate-800">
                  Slot B: ok={slotInfo.slotBSuccessful} / unboot={slotInfo.slotBUnbootable}
                </div>
              </div>
            )}
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={!isFastbootReady || busy}
                onClick={() => setPendingSlot('a')}
                className="btn-secondary text-xs"
              >
                Set Active Slot A
              </button>
              <button
                type="button"
                disabled={!isFastbootReady || busy}
                onClick={() => setPendingSlot('b')}
                className="btn-secondary text-xs"
              >
                Set Active Slot B
              </button>
            </div>
          </div>
        </div>

        <div className="card-panel p-5">
          <h2 className="text-sm font-semibold text-white mb-3">Raw Fastboot Output</h2>
          <pre className="p-3.5 rounded-lg bg-surface-950 border border-slate-800 text-[11px] font-mono text-slate-300 h-80 overflow-auto whitespace-pre-wrap break-all">
            {output}
          </pre>
        </div>
      </div>

      <ConfirmDialog
        open={Boolean(pendingSlot)}
        title={`Switch Active Boot Slot to "${pendingSlot?.toUpperCase()}"`}
        description="Switching to an unbootable or outdated A/B slot can cause the device to fail booting until switched back."
        warningText="Only switch slots if you have verified the target slot contains a valid, compatible system image."
        confirmLabel={`Switch to Slot ${pendingSlot?.toUpperCase()}`}
        danger
        onConfirm={handleConfirmSlotSwitch}
        onCancel={() => setPendingSlot(null)}
      />
    </div>
  );
};

const VarBox: React.FC<{ label: string; value: string }> = ({ label, value }) => (
  <div className="p-2.5 rounded-lg bg-surface-950 border border-slate-800/80">
    <div className="text-[11px] text-slate-400">{label}</div>
    <div className="mt-0.5 font-mono text-slate-100 truncate" title={value}>
      {value}
    </div>
  </div>
);
