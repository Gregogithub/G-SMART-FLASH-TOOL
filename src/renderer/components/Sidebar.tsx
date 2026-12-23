import React from 'react';
import {
  Activity,
  Archive,
  BookOpen,
  ClipboardList,
  Cpu,
  FlaskConical,
  FolderTree,
  Gauge,
  ScrollText,
  Wifi,
  FolderArchive,
  HardDrive,
  History,
  Info,
  LayoutDashboard,
  LifeBuoy,
  Settings,
  Smartphone,
  Terminal,
  Zap,
  ShieldCheck,
  CircuitBoard,
} from 'lucide-react';
import type { NavSection } from '@shared/types';
import { BrandLogo } from './BrandLogo';

interface SidebarProps {
  active: NavSection;
  onNavigate: (section: NavSection) => void;
  deviceCount: number;
}

const NAV_GROUPS: {
  label: string;
  items: { id: NavSection; label: string; icon: React.ComponentType<{ className?: string }> }[];
}[] = [
  {
    label: 'Overview',
    items: [
      { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
      { id: 'devices', label: 'Device Manager', icon: Smartphone },
      { id: 'models', label: 'Brand & Model DB', icon: BookOpen },
      { id: 'quickservice', label: 'Quick Servicing', icon: Gauge },
      { id: 'advanced', label: 'Advanced Lab', icon: FlaskConical },
    ],
  },
  {
    label: 'Core Servicing',
    items: [
      { id: 'adb', label: 'ADB Toolkit', icon: Terminal },
      { id: 'logcat', label: 'Live Logcat', icon: ScrollText },
      { id: 'files', label: 'File Browser', icon: FolderTree },
      { id: 'apps', label: 'App Backup', icon: Archive },
      { id: 'wireless', label: 'Wireless ADB', icon: Wifi },
      { id: 'fastboot', label: 'Fastboot Toolkit', icon: HardDrive },
      { id: 'flashing', label: 'Flashing Workspace', icon: Zap },
      { id: 'firmware', label: 'Firmware Manager', icon: FolderArchive },
    ],
  },
  {
    label: 'Manufacturer Modules',
    items: [
      { id: 'samsung', label: 'Samsung Services', icon: ShieldCheck },
      { id: 'mediatek', label: 'MediaTek Services', icon: Cpu },
      { id: 'qualcomm', label: 'Qualcomm Services', icon: CircuitBoard },
    ],
  },
  {
    label: 'Health & Support',
    items: [
      { id: 'diagnostics', label: 'Device Diagnostics', icon: Activity },
      { id: 'recovery', label: 'Recovery Centre', icon: LifeBuoy },
      { id: 'tickets', label: 'Service Tickets', icon: ClipboardList },
      { id: 'history', label: 'Operation History', icon: History },
    ],
  },
  {
    label: 'System',
    items: [
      { id: 'settings', label: 'Settings', icon: Settings },
      { id: 'about', label: 'About', icon: Info },
    ],
  },
];

export const Sidebar: React.FC<SidebarProps> = ({ active, onNavigate, deviceCount }) => {
  return (
    <aside className="w-64 shrink-0 bg-surface-900 border-r border-slate-800/90 flex flex-col h-full select-none">
      <div className="px-4 py-4 border-b border-slate-800/90">
        <BrandLogo size={36} />
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-3 space-y-4">
        {NAV_GROUPS.map((group) => (
          <div key={group.label}>
            <div className="px-2.5 mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
              {group.label}
            </div>
            <div className="space-y-0.5">
              {group.items.map((item) => {
                const Icon = item.icon;
                const isActive = active === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onNavigate(item.id)}
                    className={`w-full flex items-center justify-between gap-2.5 px-2.5 py-2 rounded-lg text-sm font-medium transition-colors ${
                      isActive
                        ? 'bg-brand-600/20 text-brand-300 border border-brand-500/30'
                        : 'text-slate-300 hover:bg-surface-800 hover:text-white border border-transparent'
                    }`}
                  >
                    <span className="flex items-center gap-2.5 truncate">
                      <Icon className={`w-4 h-4 shrink-0 ${isActive ? 'text-brand-400' : 'text-slate-400'}`} />
                      <span className="truncate">{item.label}</span>
                    </span>
                    {item.id === 'devices' && deviceCount > 0 && (
                      <span className="px-1.5 py-0.5 text-[10px] font-bold rounded-full bg-emerald-500/20 text-emerald-300">
                        {deviceCount}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      <div className="px-4 py-3 border-t border-slate-800/90 text-[11px] text-slate-500">
        <div className="font-semibold text-slate-400">SMART DEVICE SERVICING</div>
        <div className="mt-0.5">v1.0.0 • Authorized Workflows</div>
      </div>
    </aside>
  );
};
