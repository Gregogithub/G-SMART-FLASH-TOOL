import React, { useEffect, useState } from 'react';
import { CheckCircle2, Clock, FileText, Trash2, XCircle } from 'lucide-react';
import type { AppLogEntry, OperationRecord } from '@shared/types';
import { ConfirmDialog } from '../components/ConfirmDialog';

interface OperationHistoryViewProps {
  operations: OperationRecord[];
  onRefreshOperations: () => void;
  onToast: (type: 'success' | 'error' | 'warn' | 'info', title: string, message?: string) => void;
}

export const OperationHistoryView: React.FC<OperationHistoryViewProps> = ({
  operations,
  onRefreshOperations,
  onToast,
}) => {
  const [tab, setTab] = useState<'operations' | 'logs'>('operations');
  const [category, setCategory] = useState('ALL');
  const [logs, setLogs] = useState<AppLogEntry[]>([]);
  const [selectedOp, setSelectedOp] = useState<OperationRecord | null>(null);
  const [confirmClear, setConfirmClear] = useState<'operations' | 'logs' | null>(null);

  const loadLogs = () => {
    window.gsmart?.listLogs?.().then(setLogs).catch(() => {});
  };

  useEffect(() => {
    loadLogs();
  }, [operations]);

  const filteredOps =
    category === 'ALL' ? operations : operations.filter((o) => o.category === category);

  const handleConfirmClear = async () => {
    if (confirmClear === 'operations') {
      await window.gsmart.clearOperations();
      setSelectedOp(null);
      onRefreshOperations();
      onToast('info', 'Operation History Cleared');
    } else if (confirmClear === 'logs') {
      await window.gsmart.clearLogs();
      loadLogs();
      onToast('info', 'Application Logs Cleared');
    }
    setConfirmClear(null);
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-lg font-bold text-white">Operation History &amp; Logs</h1>
          <p className="text-xs text-slate-400">
            Persistent SQLite audit trail of servicing operations, firmware actions, diagnostics, and system logs.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setTab('operations')}
            className={tab === 'operations' ? 'btn-primary text-xs' : 'btn-secondary text-xs'}
          >
            <Clock className="w-3.5 h-3.5" /> Operations ({operations.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('logs')}
            className={tab === 'logs' ? 'btn-primary text-xs' : 'btn-secondary text-xs'}
          >
            <FileText className="w-3.5 h-3.5" /> System Logs ({logs.length})
          </button>
          <button
            type="button"
            onClick={() => setConfirmClear(tab)}
            className="btn-secondary text-xs text-red-400 hover:text-red-300"
          >
            <Trash2 className="w-3.5 h-3.5" /> Clear {tab === 'operations' ? 'History' : 'Logs'}
          </button>
        </div>
      </div>

      {tab === 'operations' ? (
        <div className="space-y-4">
          <div className="flex items-center gap-2">
            {['ALL', 'adb', 'fastboot', 'firmware', 'diagnostics'].map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategory(cat)}
                className={`px-3 py-1 rounded-lg text-xs font-medium uppercase ${
                  category === cat
                    ? 'bg-brand-600/25 text-brand-300 border border-brand-500/40'
                    : 'bg-surface-900 text-slate-400 border border-slate-800 hover:text-white'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
            <div className="xl:col-span-2 card-panel overflow-hidden">
              {filteredOps.length === 0 ? (
                <div className="p-10 text-center text-xs text-slate-500">
                  No operations recorded in this category.
                </div>
              ) : (
                <div className="overflow-x-auto max-h-[540px] overflow-y-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-surface-950 text-slate-400 border-b border-slate-800 sticky top-0">
                      <tr>
                        <th className="py-2.5 px-4">Time</th>
                        <th className="py-2.5 px-4">Operation</th>
                        <th className="py-2.5 px-4">Device</th>
                        <th className="py-2.5 px-4">Status</th>
                        <th className="py-2.5 px-4 text-right">Duration</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/70">
                      {filteredOps.map((op) => (
                        <tr
                          key={op.id}
                          onClick={() => setSelectedOp(op)}
                          className={`cursor-pointer transition-colors ${
                            selectedOp?.id === op.id ? 'bg-brand-950/30' : 'hover:bg-surface-800/50'
                          }`}
                        >
                          <td className="py-2.5 px-4 text-slate-400 whitespace-nowrap">
                            {new Date(op.timestamp).toLocaleString()}
                          </td>
                          <td className="py-2.5 px-4">
                            <div className="font-semibold text-slate-200">{op.operationType}</div>
                            <div className="text-[11px] text-slate-400 truncate max-w-xs">{op.summary}</div>
                          </td>
                          <td className="py-2.5 px-4 text-slate-300">
                            {op.deviceModel || op.deviceSerial || '—'}
                          </td>
                          <td className="py-2.5 px-4">
                            <span
                              className={`inline-flex items-center gap-1 font-semibold uppercase text-[11px] ${
                                op.status === 'success'
                                  ? 'text-emerald-400'
                                  : op.status === 'failed'
                                    ? 'text-red-400'
                                    : 'text-amber-300'
                              }`}
                            >
                              {op.status === 'success' ? (
                                <CheckCircle2 className="w-3.5 h-3.5" />
                              ) : (
                                <XCircle className="w-3.5 h-3.5" />
                              )}
                              {op.status}
                            </span>
                          </td>
                          <td className="py-2.5 px-4 text-right font-mono text-slate-400">
                            {op.durationMs} ms
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            <div className="card-panel p-5">
              <h2 className="text-sm font-semibold text-white mb-3">Operation Details</h2>
              {!selectedOp ? (
                <div className="text-xs text-slate-500">Select an operation row to inspect full output details.</div>
              ) : (
                <div className="space-y-3 text-xs">
                  <div>
                    <span className="text-slate-400">Type:</span>{' '}
                    <span className="text-white font-semibold">{selectedOp.operationType}</span>
                  </div>
                  <div>
                    <span className="text-slate-400">Summary:</span>{' '}
                    <span className="text-slate-200">{selectedOp.summary}</span>
                  </div>
                  <pre className="p-3 rounded-lg bg-surface-950 border border-slate-800 font-mono text-[11px] text-slate-300 max-h-96 overflow-auto whitespace-pre-wrap break-all">
                    {selectedOp.details || 'No additional log output recorded.'}
                  </pre>
                </div>
              )}
            </div>
          </div>
        </div>
      ) : (
        <div className="card-panel p-4 max-h-[560px] overflow-y-auto space-y-1.5 font-mono text-xs">
          {logs.length === 0 ? (
            <div className="py-8 text-center text-slate-500 font-sans">No application logs recorded.</div>
          ) : (
            logs.map((l) => (
              <div key={l.id} className="p-2 rounded bg-surface-950 border border-slate-800/70 flex gap-3">
                <span className="text-slate-500 shrink-0">{new Date(l.timestamp).toLocaleTimeString()}</span>
                <span
                  className={`uppercase font-bold shrink-0 ${
                    l.level === 'error' ? 'text-red-400' : l.level === 'warn' ? 'text-amber-400' : 'text-brand-400'
                  }`}
                >
                  [{l.level}]
                </span>
                <span className="text-slate-400 shrink-0">({l.source})</span>
                <span className="text-slate-200 break-all">{l.message}</span>
              </div>
            ))
          )}
        </div>
      )}

      <ConfirmDialog
        open={Boolean(confirmClear)}
        title={confirmClear === 'operations' ? 'Clear Operation History' : 'Clear Application Logs'}
        description="This action permanently deletes the stored records from the local SQLite database."
        confirmLabel="Clear Records"
        danger
        onConfirm={handleConfirmClear}
        onCancel={() => setConfirmClear(null)}
      />
    </div>
  );
};
