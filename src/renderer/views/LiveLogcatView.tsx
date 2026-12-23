import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Download, Eraser, Pause, Play, Square } from 'lucide-react';
import type { ConnectedDevice } from '@shared/types';
import type { LogcatLineInfo } from '../types/electron';

const MAX_LINES = 5000;
const LEVEL_ORDER = ['V', 'D', 'I', 'W', 'E', 'F'] as const;
const LEVEL_COLORS: Record<string, string> = {
  V: 'text-slate-500',
  D: 'text-sky-300',
  I: 'text-emerald-300',
  W: 'text-amber-300',
  E: 'text-red-400',
  F: 'text-fuchsia-400',
  '?': 'text-slate-400',
};

interface LiveLogcatViewProps {
  device: ConnectedDevice | null;
  onToast: (type: 'success' | 'error' | 'warn' | 'info', title: string, message?: string) => void;
}

export const LiveLogcatView: React.FC<LiveLogcatViewProps> = ({ device, onToast }) => {
  const [lines, setLines] = useState<LogcatLineInfo[]>([]);
  const [running, setRunning] = useState(false);
  const [paused, setPaused] = useState(false);
  const [minLevel, setMinLevel] = useState<(typeof LEVEL_ORDER)[number]>('V');
  const [search, setSearch] = useState('');
  const [tagFilter, setTagFilter] = useState('');
  const [autoScroll, setAutoScroll] = useState(true);
  const pausedRef = useRef(false);
  const scrollRef = useRef<HTMLDivElement>(null);

  const canStream = Boolean(device && device.isAuthorized && (device.mode === 'adb' || device.mode === 'recovery'));

  useEffect(() => {
    pausedRef.current = paused;
  }, [paused]);

  useEffect(() => {
    const offLines = window.gsmart?.onLogcatLines?.((incoming) => {
      if (pausedRef.current) return;
      setLines((prev) => {
        const merged = prev.concat(incoming);
        return merged.length > MAX_LINES ? merged.slice(merged.length - MAX_LINES) : merged;
      });
    });
    const offExit = window.gsmart?.onLogcatExit?.(() => setRunning(false));
    return () => {
      offLines?.();
      offExit?.();
      window.gsmart?.logcatStop?.().catch(() => {});
    };
  }, []);

  const filtered = useMemo(() => {
    const minIdx = LEVEL_ORDER.indexOf(minLevel);
    const q = search.trim().toLowerCase();
    const t = tagFilter.trim().toLowerCase();
    return lines.filter((l) => {
      if (l.level !== '?' && LEVEL_ORDER.indexOf(l.level as (typeof LEVEL_ORDER)[number]) < minIdx) return false;
      if (t && !l.tag.toLowerCase().includes(t)) return false;
      if (q && !l.raw.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [lines, minLevel, search, tagFilter]);

  useEffect(() => {
    if (autoScroll && scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [filtered, autoScroll]);

  const counts = useMemo(() => {
    const c = { E: 0, W: 0, F: 0 };
    for (const l of lines) {
      if (l.level === 'E') c.E++;
      else if (l.level === 'W') c.W++;
      else if (l.level === 'F') c.F++;
    }
    return c;
  }, [lines]);

  const handleStart = async (clearFirst: boolean) => {
    if (!device) return;
    try {
      if (clearFirst) setLines([]);
      await window.gsmart.logcatStart(device.serial, clearFirst);
      setRunning(true);
      setPaused(false);
    } catch (e) {
      onToast('error', 'Logcat Failed to Start', (e as Error).message);
    }
  };

  const handleStop = async () => {
    await window.gsmart.logcatStop();
    setRunning(false);
  };

  const handleSave = async () => {
    const res = await window.gsmart.logcatSave(filtered.map((l) => l.raw).join('\n'));
    if (res.saved) onToast('success', 'Logcat Saved', res.filePath);
  };

  return (
    <div className="space-y-4 h-full flex flex-col">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-lg font-bold text-white">Live Logcat</h1>
          <p className="text-xs text-slate-400">
            Real-time Android log streaming with level, tag, and text filters. Keeps the last {MAX_LINES.toLocaleString()} lines.
          </p>
        </div>
        <div className="flex items-center gap-2">
          {!running ? (
            <>
              <button type="button" disabled={!canStream} onClick={() => handleStart(false)} className="btn-primary text-xs">
                <Play className="w-3.5 h-3.5" /> Start Stream
              </button>
              <button type="button" disabled={!canStream} onClick={() => handleStart(true)} className="btn-secondary text-xs">
                <Eraser className="w-3.5 h-3.5" /> Clear Device Buffer &amp; Start
              </button>
            </>
          ) : (
            <>
              <button type="button" onClick={() => setPaused((p) => !p)} className="btn-secondary text-xs">
                {paused ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
                {paused ? 'Resume' : 'Pause'}
              </button>
              <button type="button" onClick={handleStop} className="btn-danger text-xs">
                <Square className="w-3.5 h-3.5" /> Stop
              </button>
            </>
          )}
          <button type="button" onClick={() => setLines([])} className="btn-secondary text-xs">
            Clear View
          </button>
          <button type="button" disabled={filtered.length === 0} onClick={handleSave} className="btn-secondary text-xs">
            <Download className="w-3.5 h-3.5" /> Save
          </button>
        </div>
      </div>

      {!canStream && (
        <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-xs text-amber-200">
          Connect an authorized device in ADB mode to stream logcat.
        </div>
      )}

      <div className="card-panel p-3 flex flex-wrap items-center gap-3">
        <select
          value={minLevel}
          onChange={(e) => setMinLevel(e.target.value as (typeof LEVEL_ORDER)[number])}
          className="input-dark !w-40 text-xs"
          aria-label="Minimum log level"
        >
          <option value="V">Verbose and above</option>
          <option value="D">Debug and above</option>
          <option value="I">Info and above</option>
          <option value="W">Warning and above</option>
          <option value="E">Error and above</option>
          <option value="F">Fatal only</option>
        </select>
        <input
          type="text"
          value={tagFilter}
          onChange={(e) => setTagFilter(e.target.value)}
          placeholder="Tag (e.g. ActivityManager)"
          className="input-dark !w-56 text-xs"
        />
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search text…"
          className="input-dark flex-1 min-w-[160px] text-xs"
        />
        <label className="flex items-center gap-1.5 text-xs text-slate-300">
          <input type="checkbox" checked={autoScroll} onChange={(e) => setAutoScroll(e.target.checked)} className="accent-brand-500" />
          Auto-scroll
        </label>
        <div className="flex items-center gap-2 text-[11px] font-mono">
          <span className={`inline-flex items-center gap-1 ${running ? 'text-emerald-300' : 'text-slate-500'}`}>
            <span className={`w-2 h-2 rounded-full ${running ? (paused ? 'bg-amber-400' : 'bg-emerald-400 animate-pulse') : 'bg-slate-600'}`} />
            {running ? (paused ? 'PAUSED' : 'LIVE') : 'STOPPED'}
          </span>
          <span className="text-red-400">E:{counts.E}</span>
          <span className="text-amber-300">W:{counts.W}</span>
          <span className="text-fuchsia-400">F:{counts.F}</span>
          <span className="text-slate-400">
            {filtered.length}/{lines.length}
          </span>
        </div>
      </div>

      <div
        ref={scrollRef}
        className="flex-1 min-h-[420px] max-h-[calc(100vh-300px)] overflow-auto rounded-xl bg-surface-950 border border-slate-800 p-3 font-mono text-[11px] leading-relaxed"
      >
        {filtered.length === 0 ? (
          <div className="text-slate-500 text-center py-16 font-sans text-xs">
            {running ? 'Waiting for log lines…' : 'Start the stream to see live device logs.'}
          </div>
        ) : (
          filtered.map((l, i) => (
            <div key={i} className={`whitespace-pre-wrap break-all ${LEVEL_COLORS[l.level] || 'text-slate-300'}`}>
              {l.raw}
            </div>
          ))
        )}
      </div>
    </div>
  );
};
