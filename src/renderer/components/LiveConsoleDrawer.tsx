import React, { useEffect, useRef } from 'react';
import { Copy, PanelRightClose, PanelRightOpen, Terminal, Trash2 } from 'lucide-react';
import type { LiveConsoleLine } from '@shared/types';

interface LiveConsoleDrawerProps {
  open: boolean;
  onToggle: () => void;
  lines: LiveConsoleLine[];
  onClear: () => void;
  onCopy: () => void;
}

const LEVEL_STYLES: Record<LiveConsoleLine['level'], { tag: string; text: string }> = {
  ok: { tag: 'bg-emerald-500/20 text-emerald-300', text: 'text-emerald-200' },
  fail: { tag: 'bg-red-500/20 text-red-300', text: 'text-red-200' },
  warn: { tag: 'bg-amber-500/20 text-amber-300', text: 'text-amber-200' },
  info: { tag: 'bg-brand-500/20 text-brand-300', text: 'text-slate-200' },
};

export const LiveConsoleDrawer: React.FC<LiveConsoleDrawerProps> = ({
  open,
  onToggle,
  lines,
  onClear,
  onCopy,
}) => {
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (open && bottomRef.current) {
      bottomRef.current.scrollIntoView({ behavior: 'smooth' });
    }
  }, [lines.length, open]);

  if (!open) {
    return (
      <div className="w-10 shrink-0 bg-surface-900 border-l border-slate-800/90 flex flex-col items-center py-3 gap-3 select-none">
        <button
          type="button"
          onClick={onToggle}
          title="Open Live Servicing Console"
          className="p-1.5 rounded-lg text-brand-400 hover:bg-surface-800"
        >
          <PanelRightOpen className="w-4 h-4" />
        </button>
        <div
          className="text-[10px] font-mono font-semibold tracking-widest text-slate-500 uppercase"
          style={{ writingMode: 'vertical-rl' }}
        >
          LIVE CONSOLE ({lines.length})
        </div>
      </div>
    );
  }

  return (
    <aside className="w-80 xl:w-96 shrink-0 bg-surface-900 border-l border-slate-800/90 flex flex-col h-full">
      <div className="h-11 px-3 border-b border-slate-800/90 flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2 text-xs font-semibold text-white">
          <Terminal className="w-3.5 h-3.5 text-brand-400" />
          <span>Live Servicing Console</span>
          <span className="px-1.5 py-0.5 rounded bg-surface-800 text-[10px] font-mono text-slate-400">
            {lines.length}
          </span>
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={onCopy}
            title="Copy console log"
            className="p-1.5 rounded hover:bg-surface-800 text-slate-400 hover:text-white"
          >
            <Copy className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={onClear}
            title="Clear console"
            className="p-1.5 rounded hover:bg-surface-800 text-slate-400 hover:text-red-300"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={onToggle}
            title="Collapse console"
            className="p-1.5 rounded hover:bg-surface-800 text-slate-400 hover:text-white"
          >
            <PanelRightClose className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-3 space-y-1.5 bg-surface-950/90 font-mono text-[11px]">
        {lines.length === 0 ? (
          <div className="text-slate-500 text-center py-10 font-sans text-xs">
            Real-time operation logs will stream here.
          </div>
        ) : (
          lines.map((l) => {
            const st = LEVEL_STYLES[l.level];
            return (
              <div key={l.id} className="leading-snug break-words border-b border-slate-800/40 pb-1.5">
                <div className="flex items-center gap-1.5 mb-0.5">
                  <span className="text-[10px] text-slate-500">{l.timestamp}</span>
                  <span className={`px-1 rounded text-[9px] font-bold uppercase ${st.tag}`}>
                    {l.level}
                  </span>
                  <span className="text-[10px] text-slate-400 truncate">[{l.source}]</span>
                </div>
                <div className={st.text}>{l.message}</div>
              </div>
            );
          })
        )}
        <div ref={bottomRef} />
      </div>
    </aside>
  );
};
