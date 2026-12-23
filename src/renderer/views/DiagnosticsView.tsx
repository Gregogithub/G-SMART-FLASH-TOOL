import React, { useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Download,
  Info,
  Play,
  XCircle,
} from 'lucide-react';
import type { ConnectedDevice, DiagnosticReport } from '@shared/types';

interface DiagnosticsViewProps {
  selectedDevice: ConnectedDevice | null;
  onToast: (type: 'success' | 'error' | 'warn' | 'info', title: string, message?: string) => void;
  onRefreshOperations: () => void;
}

export const DiagnosticsView: React.FC<DiagnosticsViewProps> = ({
  selectedDevice,
  onToast,
  onRefreshOperations,
}) => {
  const [running, setRunning] = useState(false);
  const [report, setReport] = useState<DiagnosticReport | null>(null);
  const [history, setHistory] = useState<DiagnosticReport[]>([]);

  useEffect(() => {
    window.gsmart
      ?.getDiagnosticsHistory()
      .then((h) => {
        setHistory(h);
        if (h.length > 0 && !report) setReport(h[0]);
      })
      .catch(() => {});
  }, []);

  const handleRun = async () => {
    setRunning(true);
    try {
      const res = await window.gsmart.runDiagnostics(selectedDevice?.serial || null);
      setReport(res);
      setHistory((prev) => [res, ...prev.slice(0, 29)]);
      onToast(
        res.overallStatus === 'healthy' ? 'success' : res.overallStatus === 'warning' ? 'warn' : 'error',
        'Diagnostics Completed',
        `Overall Status: ${res.overallStatus.toUpperCase()}`
      );
      onRefreshOperations();
    } catch (e) {
      onToast('error', 'Diagnostics Failed', (e as Error).message);
    } finally {
      setRunning(false);
    }
  };

  const handleExport = async (format: 'json' | 'txt' | 'html') => {
    if (!report) return;
    const res = await window.gsmart.exportDiagnostics(report, format);
    if (res.exported) {
      onToast('success', 'Report Exported', res.filePath);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-lg font-bold text-white">Device Diagnostics Centre</h1>
          <p className="text-xs text-slate-400">
            Comprehensive ADB, Fastboot, USB, driver, battery, storage, build, and logcat health analysis.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button type="button" onClick={handleRun} disabled={running} className="btn-primary text-xs">
            <Play className="w-3.5 h-3.5" /> {running ? 'Running Diagnostics...' : 'Run Full Diagnostics'}
          </button>
          <button
            type="button"
            disabled={!report}
            onClick={() => handleExport('html')}
            className="btn-secondary text-xs text-brand-300"
          >
            <Download className="w-3.5 h-3.5" /> Export HTML (Print/PDF)
          </button>
          <button
            type="button"
            disabled={!report}
            onClick={() => handleExport('txt')}
            className="btn-secondary text-xs"
          >
            <Download className="w-3.5 h-3.5" /> Export TXT
          </button>
          <button
            type="button"
            disabled={!report}
            onClick={() => handleExport('json')}
            className="btn-secondary text-xs"
          >
            <Download className="w-3.5 h-3.5" /> Export JSON
          </button>
        </div>
      </div>

      {!report ? (
        <div className="card-panel p-12 text-center">
          <Activity className="w-10 h-10 text-slate-600 mx-auto mb-3" />
          <div className="text-sm font-semibold text-slate-300">No Diagnostic Report Yet</div>
          <p className="text-xs text-slate-500 mt-1">
            Click &quot;Run Full Diagnostics&quot; to inspect your PC environment, USB drivers, and connected Android device.
          </p>
        </div>
      ) : (
        <div className="space-y-6">
          <div className="card-panel p-4 flex flex-wrap items-center justify-between gap-4">
            <div className="text-xs space-y-0.5">
              <div className="text-slate-400">
                Generated: <span className="text-slate-200">{new Date(report.generatedAt).toLocaleString()}</span>
              </div>
              <div className="text-slate-400">
                Target Device:{' '}
                <span className="text-slate-200 font-semibold">
                  {report.deviceModel || 'Host PC Only (No Device)'}
                </span>
              </div>
            </div>
            <span
              className={`px-3 py-1 rounded-full text-xs font-bold uppercase ${
                report.overallStatus === 'healthy'
                  ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                  : report.overallStatus === 'warning'
                    ? 'bg-amber-500/15 text-amber-300 border border-amber-500/30'
                    : 'bg-red-500/15 text-red-300 border border-red-500/30'
              }`}
            >
              Overall: {report.overallStatus}
            </span>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {report.checks.map((c) => {
              const Icon =
                c.status === 'pass'
                  ? CheckCircle2
                  : c.status === 'warn'
                    ? AlertTriangle
                    : c.status === 'fail'
                      ? XCircle
                      : Info;
              const color =
                c.status === 'pass'
                  ? 'text-emerald-400'
                  : c.status === 'warn'
                    ? 'text-amber-400'
                    : c.status === 'fail'
                      ? 'text-red-400'
                      : 'text-brand-400';

              return (
                <div key={c.id} className="card-panel p-4 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-semibold text-white flex items-center gap-2">
                      <Icon className={`w-4 h-4 ${color}`} /> {c.name}
                    </span>
                    <span className="text-[10px] uppercase font-mono px-2 py-0.5 rounded bg-surface-800 text-slate-300">
                      {c.category}
                    </span>
                  </div>
                  <div className="text-xs font-medium text-slate-200">{c.summary}</div>
                  <pre className="p-2.5 rounded-lg bg-surface-950 border border-slate-800 text-[11px] font-mono text-slate-400 whitespace-pre-wrap break-all max-h-32 overflow-auto">
                    {c.details}
                  </pre>
                  {c.recommendation && (
                    <div className="text-xs text-amber-300 bg-amber-500/10 border border-amber-500/20 rounded-lg p-2">
                      Recommendation: {c.recommendation}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {report.recentLogs && (
            <div className="card-panel p-5">
              <h2 className="text-sm font-semibold text-white mb-2">Captured Device Logcat Snippet</h2>
              <pre className="p-3 rounded-lg bg-surface-950 border border-slate-800 text-[11px] font-mono text-slate-300 max-h-56 overflow-auto whitespace-pre-wrap break-all">
                {report.recentLogs}
              </pre>
            </div>
          )}

          {history.length > 1 && (
            <div className="card-panel p-5">
              <h2 className="text-sm font-semibold text-white mb-3">Saved Diagnostic History</h2>
              <div className="flex flex-wrap gap-2">
                {history.slice(0, 10).map((h, i) => (
                  <button
                    key={h.id || i}
                    type="button"
                    onClick={() => setReport(h)}
                    className={`px-3 py-1.5 rounded-lg text-xs border ${
                      report.generatedAt === h.generatedAt
                        ? 'bg-brand-600/20 border-brand-500/50 text-brand-200'
                        : 'bg-surface-950 border-slate-800 text-slate-300 hover:border-slate-700'
                    }`}
                  >
                    {new Date(h.generatedAt).toLocaleString()} ({h.overallStatus})
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
