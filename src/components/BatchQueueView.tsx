import * as React from 'react';
import { Printer, Copy, Check, CheckCircle2, Lock, Clock } from 'lucide-react';
import { Badge, Button, Modal, SegmentedOptionButton } from '@/components/ui/primitives';
import type { FlattenedBatchRow, PortalSettings, Submission } from '@/types/dispatch';
import { formatTimeShort, getLocalDateKey } from '@/lib/utils';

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
}

export function BatchQueueView({
  submissions,
  selectedWindow,
  onSelectWindow,
  onOpenBatchPrintPreview,
  onMarkBatchSent,
}: BatchQueueViewProps) {
  const [dateFilter, setDateFilter] = React.useState<'today' | 'all'>('today');
  const [includeSent, setIncludeSent] = React.useState(true);
  const [copied, setCopied] = React.useState(false);
  const [confirmSendOpen, setConfirmSendOpen] = React.useState(false);
  const [markingSent, setMarkingSent] = React.useState(false);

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

  const flattenedRows = React.useMemo<FlattenedBatchRow[]>(() => {
    const out: FlattenedBatchRow[] = [];
    let serial = 1;
    for (const sub of activeSubmissions) {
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
          paymentStatus: sub.paymentStatus,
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
          <span className="text-[var(--text-muted)]">across {activeSubmissions.length} submission{activeSubmissions.length === 1 ? '' : 's'}</span>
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
                  <th className="py-2.5 px-3 w-12 text-center">#</th>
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
                  <th className="py-2.5 px-3 text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-hairline)]">
                {flattenedRows.map((row) => (
                  <tr
                    key={row.vehicleId}
                    className="hover:bg-[var(--bg-raised)] transition-colors"
                  >
                    <td className="py-2.5 px-3 text-center font-mono-tabular text-[var(--text-muted)]">
                      {row.serialIndex}
                    </td>
                    <td className="py-2.5 px-3 font-mono-tabular font-medium text-[var(--text-primary)]">
                      {row.vehicleNumber}
                    </td>
                    <td className="py-2.5 px-3 font-mono-tabular text-[var(--text-secondary)]">
                      {row.serialNumber}
                    </td>
                    <td className="py-2.5 px-3 font-mono-tabular text-[var(--text-secondary)]">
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
                    <td className="py-2.5 px-3 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        {row.paymentStatus === 'unpaid' && (
                          <Badge variant="pending">Unpaid</Badge>
                        )}
                        <Badge
                          variant={
                            row.status === 'sent'
                              ? 'active'
                              : row.status === 'printed'
                                ? 'neutral'
                                : 'pending'
                          }
                        >
                          {row.status === 'sent'
                            ? 'Sent'
                            : row.status === 'printed'
                              ? 'Printed'
                              : 'Pending'}
                        </Badge>
                      </div>
                    </td>
                  </tr>
                ))}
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
    </div>
  );
}
