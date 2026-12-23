import React, { useState } from 'react';
import { AlertTriangle, ChevronRight, LifeBuoy, ShieldAlert } from 'lucide-react';
import type { NavSection } from '@shared/types';

interface RecoveryGuide {
  id: string;
  title: string;
  risk: 'low' | 'medium' | 'high';
  summary: string;
  steps: string[];
  warning: string;
  actionLabel?: string;
  actionTarget?: NavSection;
}

const RECOVERY_GUIDES: RecoveryGuide[] = [
  {
    id: 'boot-logo',
    title: 'Device Stuck on Boot Logo',
    risk: 'medium',
    summary: 'Troubleshooting a device that powers on but hangs indefinitely on the manufacturer logo.',
    steps: [
      'Perform a forced hardware restart (typically Power + Volume Down held for 10–15 seconds).',
      'Check if the device can enter Recovery Mode using manufacturer hardware keys.',
      'In Android Recovery, wipe cache partition (if available) before considering a factory reset.',
      'Connect via USB and run Device Diagnostics to see whether ADB, Recovery, or Fastboot enumerates.',
      'If software corruption is confirmed, restore official stock firmware matching the exact model and region.',
    ],
    warning:
      'Hardware failures (damaged eMMC/UFS storage, failing PMIC, or battery degradation) can mimic a boot-logo hang. Software flashing cannot repair physical storage failure.',
    actionLabel: 'Run Device Diagnostics',
    actionTarget: 'diagnostics',
  },
  {
    id: 'bootloop',
    title: 'Bootloop Diagnosis',
    risk: 'high',
    summary: 'Diagnose continuous restart cycles caused by failed OTA updates, incompatible mods, or storage errors.',
    steps: [
      'Determine whether the loop occurs immediately at the bootloader splash or during Android OS boot.',
      'Attempt booting into Safe Mode or Stock Recovery Mode.',
      'If ADB is briefly available during boot, capture logcat using ADB Toolkit to inspect crash traces.',
      'Verify whether the last update or firmware flashed matches the device codename and slot (A/B).',
      'If user data is already backed up, factory reset from Stock Recovery or sideload an official signed OTA package.',
    ],
    warning: 'A factory reset or full stock firmware restoration permanently erases user data.',
    actionLabel: 'Open ADB Toolkit',
    actionTarget: 'adb',
  },
  {
    id: 'recovery-mode',
    title: 'Recovery Mode Guidance',
    risk: 'low',
    summary: 'How to safely enter and navigate Android Recovery Mode for cache maintenance and official OTA sideloading.',
    steps: [
      'If ADB is authorized, use ADB Toolkit → "Reboot Recovery" for one-click entry.',
      'Otherwise, power off the device completely and hold the OEM key combination (commonly Volume Up + Power).',
      'Use Volume Up/Down to highlight menu entries and Power to confirm.',
      'Select "Apply update from ADB" to perform official signed OTA sideloading.',
    ],
    warning: 'Do not select "Wipe data / factory reset" unless you have backed up all personal files.',
  },
  {
    id: 'adb-troubleshoot',
    title: 'ADB Connection Troubleshooting',
    risk: 'low',
    summary: 'Resolve missing ADB devices, unauthorized prompts, or offline states.',
    steps: [
      'Enable Developer Options (tap Build Number 7 times in Settings → About Phone) and turn on USB Debugging.',
      'Set USB connection mode to File Transfer (MTP) rather than Charge Only.',
      'Use a verified data-capable USB cable connected directly to a motherboard USB port (avoid unpowered hubs).',
      'If status shows "Unauthorized", unlock the phone screen, tap "Revoke USB debugging authorizations", reconnect, and tap "Allow".',
    ],
    warning: 'Only authorize USB Debugging on trusted servicing workstations.',
    actionLabel: 'Check Device Manager',
    actionTarget: 'devices',
  },
  {
    id: 'fastboot-troubleshoot',
    title: 'Fastboot Connection Troubleshooting',
    risk: 'low',
    summary: 'Resolve Fastboot devices not appearing in Windows.',
    steps: [
      'Confirm the device supports Fastboot (note: retail Samsung devices use Download Mode instead of Fastboot).',
      'Open Device Manager in G-SMART FLASH and check for "Android" or "Fastboot" devices with driver errors.',
      'Install the official Google USB Driver (Android Bootloader Interface) via Windows Update or Device Manager.',
      'Verify fastboot.exe is detected in Settings → Platform Tools.',
    ],
    warning: 'Never attempt Fastboot flashing on a device with a locked bootloader.',
    actionLabel: 'Open Fastboot Toolkit',
    actionTarget: 'fastboot',
  },
  {
    id: 'firmware-mismatch',
    title: 'Firmware Mismatch Detection',
    risk: 'high',
    summary: 'Prevent soft-bricking or hard-bricking by validating package metadata before flashing.',
    steps: [
      'Always verify the exact hardware model number (e.g., SM-A546E vs SM-A546B) and board codename.',
      'Import the firmware package into Firmware Manager and inspect extracted metadata and SHA-256 checksums.',
      'Run "Check Device Compatibility" against the connected device.',
      'Never rename or force-flash a firmware package from a different regional variant or chipset.',
    ],
    warning: 'Flashing mismatched bootloader or radio partitions can permanently brick a device.',
    actionLabel: 'Open Firmware Manager',
    actionTarget: 'firmware',
  },
  {
    id: 'stock-restore',
    title: 'Stock Firmware Restoration Guidance',
    risk: 'high',
    summary: 'Safe workflow for restoring an official manufacturer stock ROM.',
    steps: [
      'Back up all accessible user photos, contacts, and files first.',
      'Charge the device to at least 50% battery.',
      'Download official stock firmware exclusively from the device manufacturer or authorized repository.',
      'Verify SHA-256 / MD5 checksums in Firmware Manager.',
      'Follow the manufacturer-appropriate method: Fastboot (unlocked Pixel/OnePlus/Motorola/Xiaomi), Authorized Download Mode (Samsung), or Authorized OEM Tool (MediaTek/Qualcomm).',
    ],
    warning: 'Stock restoration typically wipes user data and cannot repair hardware faults.',
    actionLabel: 'Open Flashing Workspace',
    actionTarget: 'flashing',
  },
  {
    id: 'driver-repair',
    title: 'Windows USB Driver Repair Assistance',
    risk: 'low',
    summary: 'Fix Code 28 (missing driver), Code 10, or unrecognized USB mobile devices on Windows.',
    steps: [
      'Run Device Diagnostics to identify the exact USB Vendor ID (VID) and Windows Problem Code.',
      'Install the official OEM driver: Google USB Driver (ADB/Fastboot), Samsung Android USB Driver, Qualcomm HS-USB Driver, or signed MediaTek VCOM Driver.',
      'Reboot Windows after driver installation and reconnect the device using a different USB port.',
    ],
    warning: 'Avoid unsigned third-party driver packs from untrusted sources.',
    actionLabel: 'Inspect USB Drivers',
    actionTarget: 'devices',
  },
];

export const RecoveryCentreView: React.FC<{ onNavigate: (section: NavSection) => void }> = ({
  onNavigate,
}) => {
  const [activeId, setActiveId] = useState(RECOVERY_GUIDES[0].id);
  const active = RECOVERY_GUIDES.find((g) => g.id === activeId) || RECOVERY_GUIDES[0];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-lg font-bold text-white">Device Recovery Centre</h1>
        <p className="text-xs text-slate-400">
          Structured, realistic troubleshooting and recovery guidance for supported Android devices.
        </p>
      </div>

      <div className="p-4 rounded-xl bg-red-500/10 border border-red-500/30 flex items-start gap-3 text-xs text-red-200">
        <ShieldAlert className="w-5 h-5 text-red-400 shrink-0 mt-0.5" />
        <div>
          <strong className="text-red-300">Important Recovery Disclaimer:</strong> Recovery outcomes depend on
          the underlying hardware health, bootloader state, and firmware integrity. G-SMART FLASH does not guarantee
          software recovery when physical storage, motherboard, or locked security conditions prevent repair. Always
          back up data when possible.
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        <div className="card-panel p-3 space-y-1.5">
          {RECOVERY_GUIDES.map((g) => (
            <button
              key={g.id}
              type="button"
              onClick={() => setActiveId(g.id)}
              className={`w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-lg text-left text-xs font-medium transition-colors ${
                active.id === g.id
                  ? 'bg-brand-600/20 text-brand-200 border border-brand-500/40'
                  : 'text-slate-300 hover:bg-surface-800 border border-transparent'
              }`}
            >
              <span className="flex items-center gap-2 truncate">
                <LifeBuoy className="w-3.5 h-3.5 shrink-0 text-brand-400" />
                <span className="truncate">{g.title}</span>
              </span>
              <ChevronRight className="w-3.5 h-3.5 shrink-0 opacity-60" />
            </button>
          ))}
        </div>

        <div className="xl:col-span-2 card-panel p-6 space-y-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-white">{active.title}</h2>
              <p className="text-xs text-slate-400 mt-1">{active.summary}</p>
            </div>
            <span
              className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold uppercase ${
                active.risk === 'high'
                  ? 'bg-red-500/15 text-red-300'
                  : active.risk === 'medium'
                    ? 'bg-amber-500/15 text-amber-300'
                    : 'bg-emerald-500/15 text-emerald-300'
              }`}
            >
              {active.risk} Risk
            </span>
          </div>

          <div className="space-y-2.5">
            {active.steps.map((step, idx) => (
              <div
                key={idx}
                className="flex items-start gap-3 p-3 rounded-lg bg-surface-950 border border-slate-800/80 text-xs text-slate-200"
              >
                <span className="w-5 h-5 rounded-full bg-brand-600/25 text-brand-300 font-bold flex items-center justify-center shrink-0 text-[11px]">
                  {idx + 1}
                </span>
                <span>{step}</span>
              </div>
            ))}
          </div>

          <div className="p-3.5 rounded-lg bg-amber-500/10 border border-amber-500/30 text-xs text-amber-200 flex items-start gap-2.5">
            <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
            <span>{active.warning}</span>
          </div>

          {active.actionTarget && active.actionLabel && (
            <div>
              <button
                type="button"
                onClick={() => onNavigate(active.actionTarget!)}
                className="btn-primary text-xs"
              >
                {active.actionLabel}
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
