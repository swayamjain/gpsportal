import * as React from 'react';
import {
  Printer,
  Copy,
  Check,
  CheckCircle2,
  Lock,
  Clock,
  Pencil,
  RotateCcw,
  Plus,
  Trash2,
} from 'lucide-react';
import {
  Badge,
  Button,
  FieldLabel,
  Input,
  Modal,
  SegmentedOptionButton,
} from '@/components/ui/primitives';
import type {
  FlattenedBatchRow,
  KawardhaDeviceRecord,
  PaymentStatus,
  PortalSettings,
  Submission,
  SubmissionStatus,
  VehicleRow,
} from '@/types/dispatch';
import {
  createUuid,
  formatCurrencyINR,
  formatTimeShort,
  getLocalDateKey,
  normalizeVehicleNumber,
} from '@/lib/utils';

interface BatchQueueViewProps {
  submissions: Submission[];
  settings: PortalSettings;
  selectedWindow: 'batch_1_2pm' | 'batch_2_6pm';
  onSelectWindow: (window: 'batch_1_2pm' | 'batch_2_6pm') => void;
  onOpenBatchPrintPreview: (
    batchWindow: 'batch_1_2pm' | 'batch_2_6pm',
    rows: FlattenedBatchRow[]
  ) => void;
  onMarkBatchSent: (submissionIds: string[]) => Promise<void>;
  onUpdateStatus: (id: string, status: SubmissionStatus) => Promise<void>;
  onUpdateVehiclePayment: (
    submissionId: string,
    vehicleId: string,
    paymentStatus: PaymentStatus
  ) => Promise<void>;
  onSaveSubmission: (
    submission: Submission,
    deviceUpdates: KawardhaDeviceRecord[]
  ) => Promise<void>;
  onDeleteSubmission: (id: string) => Promise<void>;
}

export function BatchQueueView({
  submissions,
  selectedWindow,
  onSelectWindow,
  onOpenBatchPrintPreview,
  onMarkBatchSent,
  onUpdateStatus,
  onUpdateVehiclePayment,
  onSaveSubmission,
  onDeleteSubmission,
}: BatchQueueViewProps) {
  const [dateFilter, setDateFilter] = React.useState<'today' | 'all'>('today');
  const [includeSent, setIncludeSent] = React.useState(true);
  const [copied, setCopied] = React.useState(false);
  const [confirmSendOpen, setConfirmSendOpen] = React.useState(false);
  const [markingSent, setMarkingSent] = React.useState(false);
  const [busySubId, setBusySubId] = React.useState<string | null>(null);

  // Edit Batch Submission modal state
  const [editingSub, setEditingSub] = React.useState<Submission | null>(null);
  const [editCustomerName, setEditCustomerName] = React.useState('');
  const [editWhatsapp, setEditWhatsapp] = React.useState('');
  const [editBatchWindow, setEditBatchWindow] = React.useState<'batch_1_2pm' | 'batch_2_6pm'>(
    'batch_1_2pm'
  );
  const [editStatus, setEditStatus] = React.useState<SubmissionStatus>('pending');
  const [editPayment, setEditPayment] = React.useState<PaymentStatus>('unpaid');
  const [editVehicles, setEditVehicles] = React.useState<VehicleRow[]>([]);
  const [editError, setEditError] = React.useState<string | null>(null);
  const [savingEdit, setSavingEdit] = React.useState(false);
  const [confirmDeleteEdit, setConfirmDeleteEdit] = React.useState(false);

  const todayKey = getLocalDateKey(new Date());

  const truckSubmissionsForFilter = React.useMemo(() => {
    return submissions.filter((sub) => {
      if (sub.category !== 'truck_owner') return false;
      if (dateFilter === 'today' && getLocalDateKey(sub.createdAt) !== todayKey) return false;
      if (!includeSent && sub.status === 'sent') return false;
      return true;
    });
  }, [submissions, dateFilter, includeSent, todayKey]);

  const batch1Count = React.useMemo(
    () =>
      truckSubmissionsForFilter
        .filter((s) => s.batchWindow === 'batch_1_2pm')
        .reduce((acc, s) => acc + s.vehicles.length, 0),
    [truckSubmissionsForFilter]
  );

  const batch2Count = React.useMemo(
    () =>
      truckSubmissionsForFilter
        .filter((s) => s.batchWindow === 'batch_2_6pm')
        .reduce((acc, s) => acc + s.vehicles.length, 0),
    [truckSubmissionsForFilter]
  );

  const activeSubmissions = React.useMemo(
    () =>
      truckSubmissionsForFilter
        .filter((s) => s.batchWindow === selectedWindow)
        .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()),
    [truckSubmissionsForFilter, selectedWindow]
  );

  const submissionById = React.useMemo(() => {
    const map = new Map<string, Submission>();
    for (const s of submissions) map.set(s.id, s);
    return map;
  }, [submissions]);

  const flattenedRows = React.useMemo<FlattenedBatchRow[]>(() => {
    const out: FlattenedBatchRow[] = [];
    let serial = 1;
    for (const sub of activeSubmissions) {
      const fallbackPay = sub.paymentStatus ?? 'unpaid';
      for (const v of sub.vehicles) {
        out.push({
          serialIndex: serial++,
          submissionId: sub.id,
          vehicleId: v.id,
          vehicleNumber: v.vehicleNumber,
          serialNumber: v.serialNumber,
          deviceName: v.deviceName,
          internalCustomerName: sub.customerName,
          whatsappNumber: sub.whatsappNumber,
          status: sub.status,
          paymentStatus: v.paymentStatus ?? fallbackPay,
          createdAt: sub.createdAt,
        });
      }
    }
    return out;
  }, [activeSubmissions]);

  const pendingSubmissionIds = React.useMemo(
    () => activeSubmissions.filter((s) => s.status !== 'sent').map((s) => s.id),
    [activeSubmissions]
  );

  const handleCopyPlainList = async () => {
    if (flattenedRows.length === 0) return;
    const text = flattenedRows
      .map(
        (r) =>
          `${r.serialIndex}. ${r.vehicleNumber} | ${r.serialNumber} | ${r.deviceName}`
      )
      .join('\n');
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard fallback ignored if blocked
    }
  };

  const handleConfirmMarkSent = async () => {
    if (pendingSubmissionIds.length === 0) {
      setConfirmSendOpen(false);
      return;
    }
    setMarkingSent(true);
    try {
      await onMarkBatchSent(pendingSubmissionIds);
      setConfirmSendOpen(false);
    } finally {
      setMarkingSent(false);
    }
  };

  const handleToggleRowStatus = async (submissionId: string, currentStatus: SubmissionStatus) => {
    setBusySubId(submissionId);
    try {
      const next: SubmissionStatus = currentStatus === 'sent' ? 'pending' : 'sent';
      await onUpdateStatus(submissionId, next);
    } finally {
      setBusySubId(null);
    }
  };

  const handleToggleRowPayment = async (
    submissionId: string,
    vehicleId: string,
    currentPayment: PaymentStatus | undefined
  ) => {
    setBusySubId(vehicleId);
    try {
      const next: PaymentStatus = currentPayment === 'paid' ? 'unpaid' : 'paid';
      await onUpdateVehiclePayment(submissionId, vehicleId, next);
    } finally {
      setBusySubId(null);
    }
  };

  const openEditModal = (submissionId: string) => {
    const sub = submissionById.get(submissionId);
    if (!sub) return;
    const basePay = sub.paymentStatus === 'paid' ? 'paid' : 'unpaid';
    setEditingSub(sub);
    setEditCustomerName(sub.customerName);
    setEditWhatsapp(sub.whatsappNumber);
    setEditBatchWindow(sub.batchWindow === 'batch_2_6pm' ? 'batch_2_6pm' : 'batch_1_2pm');
    setEditStatus(sub.status);
    setEditPayment(basePay);
    setEditVehicles(sub.vehicles.map((v) => ({ ...v, paymentStatus: v.paymentStatus ?? basePay })));
    setEditError(null);
    setConfirmDeleteEdit(false);
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingSub) return;
    setEditError(null);

    const cleanedVehicles = editVehicles
      .map((v) => ({
        id: v.id || createUuid(),
        vehicleNumber: normalizeVehicleNumber(v.vehicleNumber),
        serialNumber: v.serialNumber.trim().toUpperCase(),
        deviceName: v.deviceName.trim(),
        paymentStatus: v.paymentStatus ?? editPayment,
      }))
      .filter((v) => v.vehicleNumber || v.serialNumber || v.deviceName);

    if (cleanedVehicles.length === 0) {
      setEditError('Keep at least one vehicle in the submission (or delete it).');
      return;
    }

    const incomplete = cleanedVehicles.find((v) => !v.vehicleNumber || !v.serialNumber);
    if (incomplete) {
      setEditError('Every vehicle row needs both a Vehicle Number and Serial / IMEI.');
      return;
    }

    const cleanPhone = editWhatsapp.replace(/\D/g, '').slice(-10);
    if (cleanPhone && cleanPhone.length !== 10) {
      setEditError('Mobile number must be 10 digits (or leave blank).');
      return;
    }

    const allPaid = cleanedVehicles.every((v) => v.paymentStatus === 'paid');
    const summaryPayment: PaymentStatus = allPaid ? 'paid' : 'unpaid';
    const nowIso = new Date().toISOString();
    const updated: Submission = {
      ...editingSub,
      customerName: editCustomerName.trim() || 'Truck Owner',
      whatsappNumber: cleanPhone,
      batchWindow: editBatchWindow,
      status: editStatus,
      paymentStatus: summaryPayment,
      ...(summaryPayment === 'paid' && !editingSub.paidAt ? { paidAt: nowIso } : {}),
      vehicles: cleanedVehicles,
      totalAmount: cleanedVehicles.length * editingSub.ratePerVehicle,
    };

    const deviceUpdates: KawardhaDeviceRecord[] = cleanedVehicles.map((v) => ({
      id: v.id,
      vehicleNumber: v.vehicleNumber,
      entityName: `${v.vehicleNumber}_KAWARDHA`,
      deviceName: v.deviceName,
      deviceType: 'GPS',
      trackingCode: v.serialNumber,
      expiryDate: '',
      isActive: true,
      updatedAt: nowIso,
    }));

    setSavingEdit(true);
    try {
      await onSaveSubmission(updated, deviceUpdates);
      setEditingSub(null);
    } catch (err) {
      setEditError(err instanceof Error ? err.message : 'Failed to save batch changes.');
    } finally {
      setSavingEdit(false);
    }
  };

  const handleDeleteEditingSub = async () => {
    if (!editingSub) return;
    setSavingEdit(true);
    try {
      await onDeleteSubmission(editingSub.id);
      setEditingSub(null);
      setConfirmDeleteEdit(false);
    } finally {
      setSavingEdit(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Header Controls */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-3">
        <div
          role="radiogroup"
          aria-label="Truck Owner Batch Window"
          className="grid grid-cols-2 sm:inline-flex items-center rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-sunken)] p-1 gap-1 w-full sm:w-auto"
        >
          <SegmentedOptionButton
            active={selectedWindow === 'batch_1_2pm'}
            onClick={() => onSelectWindow('batch_1_2pm')}
          >
            <Clock className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
            <span className="hidden sm:inline">Batch 1 (Up to 2:00 PM)</span>
            <span className="sm:hidden">Batch 1 (2 PM)</span>
            <span className="ml-1 font-mono-tabular text-[12px] text-[var(--text-muted)]">
              {batch1Count}
            </span>
          </SegmentedOptionButton>
          <SegmentedOptionButton
            active={selectedWindow === 'batch_2_6pm'}
            onClick={() => onSelectWindow('batch_2_6pm')}
          >
            <Clock className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
            <span className="hidden sm:inline">Batch 2 (2:00 – 6:00 PM)</span>
            <span className="sm:hidden">Batch 2 (6 PM)</span>
            <span className="ml-1 font-mono-tabular text-[12px] text-[var(--text-muted)]">
              {batch2Count}
            </span>
          </SegmentedOptionButton>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-sunken)] p-0.5 text-[12px]">
            <button
              type="button"
              onClick={() => setDateFilter('today')}
              className={`px-2.5 h-7 rounded-[6px] font-medium cursor-pointer ${
                dateFilter === 'today'
                  ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] border border-[var(--border-strong)]'
                  : 'text-[var(--text-secondary)]'
              }`}
            >
              Today
            </button>
            <button
              type="button"
              onClick={() => setDateFilter('all')}
              className={`px-2.5 h-7 rounded-[6px] font-medium cursor-pointer ${
                dateFilter === 'all'
                  ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] border border-[var(--border-strong)]'
                  : 'text-[var(--text-secondary)]'
              }`}
            >
              All Dates
            </button>
          </div>

          <label className="inline-flex items-center gap-1.5 text-[13px] text-[var(--text-secondary)] cursor-pointer select-none px-2">
            <input
              type="checkbox"
              checked={includeSent}
              onChange={(e) => setIncludeSent(e.target.checked)}
              className="rounded border-[var(--border-strong)] accent-[var(--text-primary)]"
            />
            Show sent
          </label>
        </div>
      </div>

      {/* Batch Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-3 sm:px-4">
        <div className="flex flex-wrap items-center gap-3 text-[13px]">
          <span className="font-semibold text-[var(--text-primary)]">
            {flattenedRows.length} vehicle{flattenedRows.length === 1 ? '' : 's'}
          </span>
          <span className="text-[var(--text-muted)]">
            across {activeSubmissions.length} submission{activeSubmissions.length === 1 ? '' : 's'}
          </span>
          <span className="inline-flex items-center gap-1 text-[12px] text-[var(--status-pending)]">
            <Lock className="w-3 h-3" strokeWidth={1.75} />
            Internal Name column is automatically stripped when printing
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            variant="secondary"
            disabled={flattenedRows.length === 0}
            onClick={handleCopyPlainList}
          >
            {copied ? (
              <>
                <Check className="w-3.5 h-3.5 text-[var(--status-active)]" strokeWidth={1.75} />
                Copied List
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5" strokeWidth={1.75} />
                Copy Plain List
              </>
            )}
          </Button>

          <Button
            size="sm"
            variant="secondary"
            disabled={pendingSubmissionIds.length === 0}
            onClick={() => setConfirmSendOpen(true)}
          >
            <CheckCircle2 className="w-3.5 h-3.5" strokeWidth={1.75} />
            Mark Entire Batch Sent ({pendingSubmissionIds.length})
          </Button>

          <Button
            size="sm"
            variant="primary"
            disabled={flattenedRows.length === 0}
            onClick={() => onOpenBatchPrintPreview(selectedWindow, flattenedRows)}
          >
            <Printer className="w-4 h-4" strokeWidth={1.75} />
            Print / Export Batch Sheet
          </Button>
        </div>
      </div>

      {/* Flattened Truck Owner Table */}
      <div className="rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] overflow-hidden">
        {flattenedRows.length === 0 ? (
          <div className="py-12 px-4 text-center space-y-1.5">
            <p className="text-[14px] font-medium text-[var(--text-primary)]">
              No Truck Owner vehicles in this batch window
            </p>
            <p className="text-[13px] text-[var(--text-muted)]">
              Entries logged as Truck Owner automatically route to Batch 1 before 2:00 PM or Batch 2 from 2:00 PM onward.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-[13px]">
              <thead>
                <tr className="border-b border-[var(--border-hairline)] bg-[var(--bg-sunken)] text-[12px] font-medium text-[var(--text-muted)]">
                  <th className="py-2.5 px-3 w-10 text-center">#</th>
                  <th className="py-2.5 px-3">Vehicle Number</th>
                  <th className="py-2.5 px-3">Serial / IMEI</th>
                  <th className="py-2.5 px-3">Device Name</th>
                  <th className="py-2.5 px-3">
                    <span className="inline-flex items-center gap-1">
                      Internal Name
                      <Lock className="w-3 h-3 text-[var(--text-muted)]" strokeWidth={1.75} />
                    </span>
                  </th>
                  <th className="py-2.5 px-3">Time</th>
                  <th className="py-2.5 px-3 text-right">Status &amp; Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-hairline)]">
                {flattenedRows.map((row) => {
                  const isBusy = busySubId === row.submissionId || busySubId === row.vehicleId;
                  const isSent = row.status === 'sent';
                  return (
                    <tr
                      key={row.vehicleId}
                      className="hover:bg-[var(--bg-raised)] transition-colors"
                    >
                      <td className="py-2.5 px-3 text-center font-mono-tabular text-[var(--text-muted)]">
                        {row.serialIndex}
                      </td>
                      <td className="py-2.5 px-3 font-mono-tabular font-medium text-[var(--text-primary)] whitespace-nowrap">
                        {row.vehicleNumber}
                      </td>
                      <td className="py-2.5 px-3 font-mono-tabular text-[var(--text-secondary)] whitespace-nowrap">
                        {row.serialNumber}
                      </td>
                      <td className="py-2.5 px-3 font-mono-tabular text-[var(--text-secondary)] whitespace-nowrap">
                        {row.deviceName}
                      </td>
                      <td className="py-2.5 px-3 text-[var(--text-secondary)]">
                        <div>{row.internalCustomerName}</div>
                        {row.whatsappNumber && (
                          <div className="font-mono-tabular text-[11px] text-[var(--text-muted)]">
                            +91 {row.whatsappNumber}
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 px-3 font-mono-tabular text-[12px] text-[var(--text-muted)] whitespace-nowrap">
                        {formatTimeShort(row.createdAt)}
                      </td>
                      <td className="py-2.5 px-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            disabled={isBusy}
                            title="Toggle Paid / Unpaid for this vehicle"
                            onClick={() =>
                              handleToggleRowPayment(
                                row.submissionId,
                                row.vehicleId,
                                row.paymentStatus
                              )
                            }
                            className="cursor-pointer disabled:opacity-50"
                          >
                            <Badge variant={row.paymentStatus === 'paid' ? 'active' : 'pending'}>
                              {row.paymentStatus === 'paid' ? 'Paid' : 'Unpaid'}
                            </Badge>
                          </button>

                          <Badge
                            variant={
                              isSent
                                ? 'active'
                                : row.status === 'printed'
                                  ? 'neutral'
                                  : 'pending'
                            }
                          >
                            {isSent ? 'Sent' : row.status === 'printed' ? 'Printed' : 'Pending'}
                          </Badge>

                          <Button
                            size="sm"
                            variant={isSent ? 'ghost' : 'secondary'}
                            disabled={isBusy}
                            title={isSent ? 'Move back to Pending' : 'Mark this submission as Sent'}
                            onClick={() => handleToggleRowStatus(row.submissionId, row.status)}
                          >
                            {isSent ? (
                              <>
                                <RotateCcw className="w-3.5 h-3.5" strokeWidth={1.75} />
                                Mark Pending
                              </>
                            ) : (
                              <>
                                <CheckCircle2 className="w-3.5 h-3.5" strokeWidth={1.75} />
                                Mark Sent
                              </>
                            )}
                          </Button>

                          <Button
                            size="icon"
                            variant="ghost"
                            aria-label={`Edit ${row.vehicleNumber}`}
                            title="Edit submission / move batch / vehicles"
                            onClick={() => openEditModal(row.submissionId)}
                          >
                            <Pencil className="w-3.5 h-3.5 text-[var(--text-secondary)]" strokeWidth={1.75} />
                          </Button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Confirmation Dialog for Mark Entire Batch Sent */}
      <Modal
        open={confirmSendOpen}
        onOpenChange={setConfirmSendOpen}
        title="Mark Entire Batch Sent"
        description={`Confirm that all ${pendingSubmissionIds.length} pending Truck Owner submissions (${flattenedRows.filter((r) => r.status !== 'sent').length} vehicles) in this window have been dispatched to DMO.`}
        maxWidthClass="max-w-md"
      >
        <div className="flex items-center justify-end gap-2 pt-2">
          <Button variant="ghost" onClick={() => setConfirmSendOpen(false)}>
            Cancel
          </Button>
          <Button variant="whatsapp" disabled={markingSent} onClick={handleConfirmMarkSent}>
            <CheckCircle2 className="w-4 h-4" strokeWidth={1.75} />
            {markingSent ? 'Updating...' : 'Confirm Mark Sent'}
          </Button>
        </div>
      </Modal>

      {/* Edit Batch Submission Modal */}
      <Modal
        open={Boolean(editingSub)}
        onOpenChange={(open) => {
          if (!open) {
            setEditingSub(null);
            setConfirmDeleteEdit(false);
          }
        }}
        title="Edit Batch Submission"
        description="Edit vehicles, move between Batch 1 & Batch 2, or change Sent / Pending and Paid / Unpaid status."
        maxWidthClass="max-w-2xl"
      >
        {editingSub && (
          <form onSubmit={handleSaveEdit} className="space-y-4">
            {editError && (
              <div className="rounded-[6px] border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] px-3 py-2 text-[12px] text-[var(--status-danger)]">
                {editError}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <FieldLabel htmlFor="edit-batch-name">Internal Customer Name</FieldLabel>
                <Input
                  id="edit-batch-name"
                  value={editCustomerName}
                  onChange={(e) => setEditCustomerName(e.target.value)}
                  placeholder="Truck Owner"
                />
              </div>
              <div>
                <FieldLabel htmlFor="edit-batch-phone">Mobile (optional)</FieldLabel>
                <Input
                  id="edit-batch-phone"
                  mono
                  value={editWhatsapp}
                  onChange={(e) => setEditWhatsapp(e.target.value)}
                  placeholder="10-digit number"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <FieldLabel htmlFor="edit-batch-window">Batch Window</FieldLabel>
                <select
                  id="edit-batch-window"
                  value={editBatchWindow}
                  onChange={(e) =>
                    setEditBatchWindow(e.target.value as 'batch_1_2pm' | 'batch_2_6pm')
                  }
                  className="w-full h-9 rounded-[6px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 text-[13px] text-[var(--text-primary)]"
                >
                  <option value="batch_1_2pm">Batch 1 (Up to 2:00 PM)</option>
                  <option value="batch_2_6pm">Batch 2 (2:00 – 6:00 PM)</option>
                </select>
              </div>
              <div>
                <FieldLabel htmlFor="edit-batch-status">Dispatch Status</FieldLabel>
                <select
                  id="edit-batch-status"
                  value={editStatus}
                  onChange={(e) => setEditStatus(e.target.value as SubmissionStatus)}
                  className="w-full h-9 rounded-[6px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 text-[13px] text-[var(--text-primary)]"
                >
                  <option value="pending">Pending</option>
                  <option value="printed">Printed</option>
                  <option value="sent">Sent</option>
                </select>
              </div>
              <div>
                <FieldLabel htmlFor="edit-batch-payment">Set All Vehicles Pay</FieldLabel>
                <select
                  id="edit-batch-payment"
                  value={editPayment}
                  onChange={(e) => {
                    const nextPay = e.target.value as PaymentStatus;
                    setEditPayment(nextPay);
                    setEditVehicles((prev) => prev.map((v) => ({ ...v, paymentStatus: nextPay })));
                  }}
                  className="w-full h-9 rounded-[6px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 text-[13px] text-[var(--text-primary)]"
                >
                  <option value="unpaid">All Unpaid</option>
                  <option value="paid">All Paid</option>
                </select>
              </div>
            </div>

            {/* Editable Vehicle Rows */}
            <div className="rounded-[8px] border border-[var(--border-hairline)] overflow-hidden">
              <div className="flex items-center justify-between px-3 py-2 bg-[var(--bg-sunken)] border-b border-[var(--border-hairline)]">
                <span className="text-[12px] font-semibold text-[var(--text-primary)]">
                  Vehicles ({editVehicles.length}) ·{' '}
                  <span className="font-mono-tabular">
                    {formatCurrencyINR(editVehicles.length * editingSub.ratePerVehicle)}
                  </span>
                </span>
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={() =>
                    setEditVehicles((prev) => [
                      ...prev,
                      { id: createUuid(), vehicleNumber: '', serialNumber: '', deviceName: '' },
                    ])
                  }
                >
                  <Plus className="w-3.5 h-3.5" strokeWidth={1.75} />
                  Add Vehicle
                </Button>
              </div>
              <div className="divide-y divide-[var(--border-hairline)] max-h-[260px] overflow-y-auto">
                {editVehicles.map((v, idx) => (
                  <div
                    key={v.id}
                    className="grid grid-cols-1 sm:grid-cols-[1fr_1.1fr_0.9fr_auto_auto] gap-2 p-2.5 items-center"
                  >
                    <Input
                      mono
                      aria-label={`Vehicle number ${idx + 1}`}
                      value={v.vehicleNumber}
                      placeholder="CG09B0861"
                      onChange={(e) => {
                        const val = e.target.value;
                        setEditVehicles((prev) =>
                          prev.map((row, i) => (i === idx ? { ...row, vehicleNumber: val } : row))
                        );
                      }}
                    />
                    <Input
                      mono
                      aria-label={`Serial IMEI ${idx + 1}`}
                      value={v.serialNumber}
                      placeholder="15-digit IMEI"
                      onChange={(e) => {
                        const val = e.target.value;
                        setEditVehicles((prev) =>
                          prev.map((row, i) => (i === idx ? { ...row, serialNumber: val } : row))
                        );
                      }}
                    />
                    <Input
                      mono
                      aria-label={`Device name ${idx + 1}`}
                      value={v.deviceName}
                      placeholder="Device Name"
                      onChange={(e) => {
                        const val = e.target.value;
                        setEditVehicles((prev) =>
                          prev.map((row, i) => (i === idx ? { ...row, deviceName: val } : row))
                        );
                      }}
                    />
                    <button
                      type="button"
                      title="Toggle Paid / Unpaid for this vehicle"
                      onClick={() =>
                        setEditVehicles((prev) =>
                          prev.map((row, i) =>
                            i === idx
                              ? {
                                  ...row,
                                  paymentStatus: row.paymentStatus === 'paid' ? 'unpaid' : 'paid',
                                }
                              : row
                          )
                        )
                      }
                      className="cursor-pointer"
                    >
                      <Badge variant={v.paymentStatus === 'paid' ? 'active' : 'pending'}>
                        {v.paymentStatus === 'paid' ? 'Paid' : 'Unpaid'}
                      </Badge>
                    </button>
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      disabled={editVehicles.length <= 1}
                      aria-label={`Remove vehicle ${idx + 1}`}
                      onClick={() =>
                        setEditVehicles((prev) => prev.filter((_, i) => i !== idx))
                      }
                    >
                      <Trash2
                        className="w-4 h-4 text-[var(--text-muted)] hover:text-[var(--status-danger)]"
                        strokeWidth={1.75}
                      />
                    </Button>
                  </div>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[var(--border-hairline)]">
              {confirmDeleteEdit ? (
                <div className="inline-flex items-center gap-2">
                  <span className="text-[12px] text-[var(--status-danger)]">Delete this entry?</span>
                  <Button
                    type="button"
                    size="sm"
                    variant="danger"
                    disabled={savingEdit}
                    onClick={handleDeleteEditingSub}
                  >
                    Confirm Delete
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={() => setConfirmDeleteEdit(false)}
                  >
                    Cancel
                  </Button>
                </div>
              ) : (
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={() => setConfirmDeleteEdit(true)}
                >
                  <Trash2 className="w-3.5 h-3.5 text-[var(--status-danger)]" strokeWidth={1.75} />
                  Delete Entry
                </Button>
              )}

              <div className="inline-flex items-center gap-2">
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => {
                    setEditingSub(null);
                    setConfirmDeleteEdit(false);
                  }}
                >
                  Cancel
                </Button>
                <Button type="submit" variant="primary" disabled={savingEdit}>
                  {savingEdit ? 'Saving...' : 'Save Changes'}
                </Button>
              </div>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
