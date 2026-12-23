import React, { useState } from 'react';
import { Link, Unlink, Wifi, WifiOff } from 'lucide-react';
import type { ConnectedDevice } from '@shared/types';

interface WirelessAdbViewProps {
  devices: ConnectedDevice[];
  selectedDevice: ConnectedDevice | null;
  onRefreshDevices: () => Promise<void>;
  onToast: (type: 'success' | 'error' | 'warn' | 'info', title: string, message?: string) => void;
  onRefreshOperations: () => void;
}

const isWirelessSerial = (serial: string) => /:\d+$/.test(serial) || serial.includes('._adb-tls-connect');

export const WirelessAdbView: React.FC<WirelessAdbViewProps> = ({
  devices,
  selectedDevice,
  onRefreshDevices,
  onToast,
  onRefreshOperations,
}) => {
  const [pairAddress, setPairAddress] = useState('');
  const [pairCode, setPairCode] = useState('');
  const [connectAddress, setConnectAddress] = useState('');
  const [tcpPort, setTcpPort] = useState(5555);
  const [busy, setBusy] = useState(false);
  const [output, setOutput] = useState('');

  const wirelessDevices = devices.filter((d) => isWirelessSerial(d.serial));
  const usbAdbReady = Boolean(
    selectedDevice && selectedDevice.mode === 'adb' && selectedDevice.isAuthorized && !isWirelessSerial(selectedDevice.serial)
  );

  const log = (text: string) => setOutput((prev) => `[${new Date().toLocaleTimeString()}] ${text}\n${prev}`);

  const run = async (label: string, fn: () => Promise<{ success: boolean; stdout: string; stderr: string }>) => {
    setBusy(true);
    try {
      const res = await fn();
      log(`${label}: ${(res.stdout || res.stderr || '').trim() || (res.success ? 'OK' : 'Failed')}`);
      onToast(res.success ? 'success' : 'error', label, (res.stdout || res.stderr).trim().slice(0, 160));
      onRefreshOperations();
      if (res.success) await onRefreshDevices();
      return res.success;
    } catch (e) {
      log(`${label}: ${(e as Error).message}`);
      onToast('error', label, (e as Error).message);
      return false;
    } finally {
      setBusy(false);
    }
  };

  const handlePair = async () => {
    const ok = await run('Pair Device', () => window.gsmart.wirelessPair(pairAddress, pairCode));
    if (ok) setPairCode('');
  };

  const handleConnect = () => run('Connect', () => window.gsmart.wirelessConnect(connectAddress));

  const handleEnableTcpip = async () => {
    if (!selectedDevice) return;
    setBusy(true);
    try {
      const res = await window.gsmart.wirelessTcpip(selectedDevice.serial, tcpPort);
      const msg = (res.result.stdout || res.result.stderr).trim();
      log(`Enable TCP/IP on port ${tcpPort}: ${msg}`);
      if (res.result.success && res.deviceIp) {
        setConnectAddress(`${res.deviceIp}:${tcpPort}`);
        onToast('success', 'TCP/IP Enabled', `Unplug the cable, then connect to ${res.deviceIp}:${tcpPort}`);
      } else if (res.result.success) {
        onToast('warn', 'TCP/IP Enabled', 'Could not read the device Wi-Fi IP. Check Settings → About phone → Status.');
      } else {
        onToast('error', 'Enable TCP/IP Failed', msg);
      }
      onRefreshOperations();
    } catch (e) {
      onToast('error', 'Enable TCP/IP Failed', (e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-lg font-bold text-white">Wireless ADB</h1>
        <p className="text-xs text-slate-400">
          Connect to devices over Wi-Fi using Android 11+ pairing or legacy TCP/IP mode. PC and phone must be on the same network.
        </p>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        {/* Android 11+ Pairing */}
        <div className="card-panel p-5 space-y-3">
          <h2 className="text-sm font-semibold text-white flex items-center gap-2">
            <Wifi className="w-4 h-4 text-brand-400" /> 1. Pair (Android 11+)
          </h2>
          <ol className="text-[11px] text-slate-400 list-decimal pl-4 space-y-0.5">
            <li>Developer options → Wireless debugging → ON</li>
            <li>Tap &quot;Pair device with pairing code&quot;</li>
            <li>Enter the IP:port and 6-digit code shown</li>
          </ol>
          <input
            type="text"
            value={pairAddress}
            onChange={(e) => setPairAddress(e.target.value)}
            placeholder="192.168.1.20:37099"
            className="input-dark font-mono text-xs"
            aria-label="Pairing address"
          />
          <input
            type="text"
            inputMode="numeric"
            maxLength={6}
            value={pairCode}
            onChange={(e) => setPairCode(e.target.value.replace(/\D/g, ''))}
            placeholder="6-digit pairing code"
            className="input-dark font-mono text-xs tracking-widest"
            aria-label="Pairing code"
          />
          <button
            type="button"
            disabled={busy || !pairAddress.trim() || pairCode.length !== 6}
            onClick={handlePair}
            className="btn-primary w-full text-xs"
          >
            Pair Device
          </button>
        </div>

        {/* Connect */}
        <div className="card-panel p-5 space-y-3">
          <h2 className="text-sm font-semibold text-white flex items-center gap-2">
            <Link className="w-4 h-4 text-emerald-400" /> 2. Connect
          </h2>
          <p className="text-[11px] text-slate-400">
            Use the IP:port shown on the main Wireless debugging screen (not the pairing port), or the address from TCP/IP mode.
          </p>
          <input
            type="text"
            value={connectAddress}
            onChange={(e) => setConnectAddress(e.target.value)}
            placeholder="192.168.1.20:41235"
            className="input-dark font-mono text-xs"
            aria-label="Connect address"
          />
          <button
            type="button"
            disabled={busy || !connectAddress.trim()}
            onClick={handleConnect}
            className="btn-primary w-full text-xs"
          >
            Connect
          </button>
        </div>

        {/* Legacy TCP/IP */}
        <div className="card-panel p-5 space-y-3">
          <h2 className="text-sm font-semibold text-white flex items-center gap-2">
            <Wifi className="w-4 h-4 text-amber-300" /> Legacy: USB → Wi-Fi
          </h2>
          <p className="text-[11px] text-slate-400">
            For older Android versions. Connect by USB first, switch ADB to TCP/IP, then unplug and connect over Wi-Fi.
          </p>
          <div className="text-xs text-slate-300">
            USB device:{' '}
            <span className="font-semibold">
              {usbAdbReady ? `${selectedDevice!.manufacturer} ${selectedDevice!.model}` : 'None selected'}
            </span>
          </div>
          <div className="flex gap-2">
            <input
              type="number"
              min={1024}
              max={65535}
              value={tcpPort}
              onChange={(e) => setTcpPort(Number(e.target.value) || 5555)}
              className="input-dark font-mono text-xs !w-28"
              aria-label="TCP port"
            />
            <button
              type="button"
              disabled={busy || !usbAdbReady}
              onClick={handleEnableTcpip}
              className="btn-secondary flex-1 text-xs"
            >
              Enable TCP/IP
            </button>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        <div className="card-panel p-5">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-sm font-semibold text-white">Wireless Devices ({wirelessDevices.length})</h2>
            {wirelessDevices.length > 0 && (
              <button
                type="button"
                disabled={busy}
                onClick={() => run('Disconnect All', () => window.gsmart.wirelessDisconnect())}
                className="btn-secondary !py-1 text-xs"
              >
                <WifiOff className="w-3.5 h-3.5" /> Disconnect All
              </button>
            )}
          </div>
          {wirelessDevices.length === 0 ? (
            <div className="text-xs text-slate-500">No wireless ADB devices connected.</div>
          ) : (
            <div className="space-y-2">
              {wirelessDevices.map((d) => (
                <div
                  key={d.serial}
                  className="flex items-center justify-between p-3 rounded-lg bg-surface-950 border border-slate-800 text-xs"
                >
                  <div>
                    <div className="font-semibold text-slate-100">
                      {d.manufacturer} {d.model}
                    </div>
                    <div className="font-mono text-slate-400">
                      {d.serial} • {d.state}
                    </div>
                  </div>
                  {/:\d+$/.test(d.serial) && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => run('Disconnect', () => window.gsmart.wirelessDisconnect(d.serial))}
                      className="text-red-400 hover:text-red-300 inline-flex items-center gap-1"
                    >
                      <Unlink className="w-3.5 h-3.5" /> Disconnect
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="card-panel p-5">
          <h2 className="text-sm font-semibold text-white mb-3">Output</h2>
          <pre className="p-3 rounded-lg bg-surface-950 border border-slate-800 text-[11px] font-mono text-slate-300 h-48 overflow-auto whitespace-pre-wrap break-all">
            {output || 'Wireless ADB command output will appear here.'}
          </pre>
        </div>
      </div>
    </div>
  );
};
