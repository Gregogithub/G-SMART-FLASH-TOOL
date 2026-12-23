import React, { useEffect, useState } from 'react';
import { ClipboardList, Plus, Printer, Save, Trash2 } from 'lucide-react';
import type { ConnectedDevice, ServiceTicket } from '@shared/types';
import { ConfirmDialog } from '../components/ConfirmDialog';

interface ServiceTicketsViewProps {
  selectedDevice: ConnectedDevice | null;
  onToast: (type: 'success' | 'error' | 'warn' | 'info', title: string, message?: string) => void;
}

export const ServiceTicketsView: React.FC<ServiceTicketsViewProps> = ({
  selectedDevice,
  onToast,
}) => {
  const [tickets, setTickets] = useState<ServiceTicket[]>([]);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [creating, setCreating] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<ServiceTicket | null>(null);

  // Create form
  const [customerName, setCustomerName] = useState('');
  const [customerContact, setCustomerContact] = useState('');
  const [deviceModel, setDeviceModel] = useState('');
  const [deviceSerial, setDeviceSerial] = useState('');
  const [reportedIssue, setReportedIssue] = useState('');

  // Edit state
  const [editStatus, setEditStatus] = useState<ServiceTicket['status']>('intake');
  const [editNotes, setEditNotes] = useState('');

  const loadTickets = async () => {
    try {
      const list = await window.gsmart.listTickets();
      setTickets(list);
      if (list.length > 0 && !selectedId) {
        setSelectedId(list[0].id);
      }
    } catch (e) {
      onToast('error', 'Failed to Load Tickets', (e as Error).message);
    }
  };

  useEffect(() => {
    loadTickets();
  }, []);

  const activeTicket = tickets.find((t) => t.id === selectedId) || tickets[0] || null;

  useEffect(() => {
    if (activeTicket) {
      setEditStatus(activeTicket.status);
      setEditNotes(activeTicket.technicianNotes);
    }
  }, [activeTicket?.id]);

  const handlePrefillFromDevice = () => {
    if (!selectedDevice) {
      onToast('warn', 'No Device Connected', 'Connect a device to auto-fill model and masked serial.');
      return;
    }
    setDeviceModel(`${selectedDevice.manufacturer} ${selectedDevice.model}`);
    setDeviceSerial(selectedDevice.maskedSerial);
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!customerName.trim() || !reportedIssue.trim()) {
      onToast('warn', 'Required Fields', 'Customer name and reported issue are required.');
      return;
    }
    const created = await window.gsmart.createTicket({
      customerName: customerName.trim(),
      customerContact: customerContact.trim(),
      deviceModel: deviceModel.trim() || 'Unspecified',
      deviceSerial: deviceSerial.trim(),
      reportedIssue: reportedIssue.trim(),
      status: 'intake',
      technicianNotes: '',
    });
    setCustomerName('');
    setCustomerContact('');
    setDeviceModel('');
    setDeviceSerial('');
    setReportedIssue('');
    setCreating(false);
    setSelectedId(created.id);
    await loadTickets();
    onToast('success', 'Work Order Created', `Ticket ${created.ticketNumber} saved to SQLite.`);
  };

  const handleSaveTicket = async () => {
    if (!activeTicket) return;
    await window.gsmart.updateTicket(activeTicket.id, {
      status: editStatus,
      technicianNotes: editNotes,
    });
    await loadTickets();
    onToast('success', 'Ticket Updated', `${activeTicket.ticketNumber} saved.`);
  };

  const handleExportHtml = async (ticket: ServiceTicket) => {
    const res = await window.gsmart.exportTicketHtml(ticket);
    if (res.exported) {
      onToast('success', 'Work Order Exported', `Opened printable HTML work order: ${res.filePath}`);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    await window.gsmart.deleteTicket(deleteTarget.id);
    if (selectedId === deleteTarget.id) setSelectedId(null);
    setDeleteTarget(null);
    await loadTickets();
    onToast('info', 'Ticket Deleted');
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-lg font-bold text-white">Service Job Tickets &amp; Work Orders</h1>
          <p className="text-xs text-slate-400">
            Track customer repairs, link connected devices, and export printable GREG-SMART IMARA TECHNOLOGIES work orders.
          </p>
        </div>
        <button type="button" onClick={() => setCreating((c) => !c)} className="btn-primary text-xs">
          <Plus className="w-4 h-4" /> {creating ? 'Close Intake Form' : 'New Service Ticket'}
        </button>
      </div>

      {creating && (
        <form onSubmit={handleCreate} className="card-panel p-5 space-y-4 border-brand-500/40">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-white">New Customer Device Intake</h2>
            <button type="button" onClick={handlePrefillFromDevice} className="btn-secondary !py-1 text-xs">
              Auto-Fill From Connected Device
            </button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <input
              type="text"
              value={customerName}
              onChange={(e) => setCustomerName(e.target.value)}
              placeholder="Customer Name *"
              className="input-dark text-xs"
              required
            />
            <input
              type="text"
              value={customerContact}
              onChange={(e) => setCustomerContact(e.target.value)}
              placeholder="Phone / Email Contact"
              className="input-dark text-xs"
            />
            <input
              type="text"
              value={deviceModel}
              onChange={(e) => setDeviceModel(e.target.value)}
              placeholder="Device Manufacturer & Model"
              className="input-dark text-xs"
            />
            <input
              type="text"
              value={deviceSerial}
              onChange={(e) => setDeviceSerial(e.target.value)}
              placeholder="Device Serial (Masked)"
              className="input-dark font-mono text-xs"
            />
          </div>
          <textarea
            rows={2}
            value={reportedIssue}
            onChange={(e) => setReportedIssue(e.target.value)}
            placeholder="Reported Issue / Customer Symptoms *"
            className="input-dark text-xs"
            required
          />
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setCreating(false)} className="btn-secondary text-xs">
              Cancel
            </button>
            <button type="submit" className="btn-primary text-xs">
              Create Work Order
            </button>
          </div>
        </form>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        {/* Ticket List */}
        <div className="card-panel p-4 space-y-2 max-h-[560px] overflow-y-auto">
          <div className="text-xs font-semibold text-slate-400 px-1 mb-2">
            Work Orders ({tickets.length})
          </div>
          {tickets.length === 0 ? (
            <div className="py-12 text-center text-xs text-slate-500">
              <ClipboardList className="w-8 h-8 mx-auto mb-2 text-slate-600" />
              No service tickets yet. Click &quot;New Service Ticket&quot; to log a customer repair job.
            </div>
          ) : (
            tickets.map((t) => (
              <div
                key={t.id}
                onClick={() => setSelectedId(t.id)}
                className={`p-3 rounded-xl border cursor-pointer transition-colors ${
                  activeTicket?.id === t.id
                    ? 'bg-brand-950/30 border-brand-500/60'
                    : 'bg-surface-950 border-slate-800 hover:border-slate-700'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-xs font-bold text-brand-300">{t.ticketNumber}</span>
                  <span className="px-2 py-0.5 rounded bg-surface-800 text-[10px] uppercase font-semibold text-slate-200">
                    {t.status}
                  </span>
                </div>
                <div className="text-xs font-semibold text-white mt-1 truncate">{t.customerName}</div>
                <div className="text-[11px] text-slate-400 truncate">
                  {t.deviceModel} • {t.reportedIssue}
                </div>
              </div>
            ))
          )}
        </div>

        {/* Ticket Detail & Print */}
        <div className="xl:col-span-2 card-panel p-5">
          {!activeTicket ? (
            <div className="py-16 text-center text-xs text-slate-500">
              Select a work order to update servicing notes or print a branded customer receipt.
            </div>
          ) : (
            <div className="space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="font-mono text-xs text-brand-400 font-bold">{activeTicket.ticketNumber}</div>
                  <h2 className="text-base font-bold text-white">{activeTicket.customerName}</h2>
                  <p className="text-xs text-slate-400">
                    {activeTicket.customerContact || 'No contact'} • Created{' '}
                    {new Date(activeTicket.createdAt).toLocaleString()}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleExportHtml(activeTicket)}
                    className="btn-primary !py-1.5 text-xs"
                  >
                    <Printer className="w-3.5 h-3.5" /> Print / Export HTML
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleteTarget(activeTicket)}
                    className="btn-secondary !p-2 text-red-400"
                    title="Delete ticket"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3 text-xs">
                <div className="p-3 rounded-lg bg-surface-950 border border-slate-800">
                  <div className="text-slate-400">Device Model</div>
                  <div className="text-slate-100 font-semibold mt-0.5">{activeTicket.deviceModel}</div>
                </div>
                <div className="p-3 rounded-lg bg-surface-950 border border-slate-800">
                  <div className="text-slate-400">Device Serial (Masked)</div>
                  <div className="text-slate-100 font-mono mt-0.5">{activeTicket.deviceSerial || 'N/A'}</div>
                </div>
              </div>

              <div className="p-3 rounded-lg bg-surface-950 border border-slate-800 text-xs">
                <div className="text-slate-400 font-semibold">Reported Issue</div>
                <div className="text-slate-200 mt-1">{activeTicket.reportedIssue}</div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-3 items-end">
                <div>
                  <label className="block text-xs text-slate-400 mb-1">Work Order Status</label>
                  <select
                    value={editStatus}
                    onChange={(e) => setEditStatus(e.target.value as ServiceTicket['status'])}
                    className="input-dark text-xs"
                  >
                    <option value="intake">Intake</option>
                    <option value="diagnosing">Diagnosing</option>
                    <option value="servicing">Servicing</option>
                    <option value="completed">Completed</option>
                    <option value="cancelled">Cancelled</option>
                  </select>
                </div>
                <div className="md:col-span-2 flex justify-end">
                  <button type="button" onClick={handleSaveTicket} className="btn-secondary text-xs">
                    <Save className="w-3.5 h-3.5 text-emerald-400" /> Save Ticket Updates
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-xs text-slate-400 mb-1">Technician Servicing Notes</label>
                <textarea
                  rows={6}
                  value={editNotes}
                  onChange={(e) => setEditNotes(e.target.value)}
                  placeholder="Record diagnostic findings, firmware version flashed, parts tested, or handover notes..."
                  className="input-dark text-xs font-mono"
                />
              </div>
            </div>
          )}
        </div>
      </div>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Service Ticket"
        description={`Permanently delete ticket ${deleteTarget?.ticketNumber} (${deleteTarget?.customerName})?`}
        confirmLabel="Delete Ticket"
        danger
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
};
