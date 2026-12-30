import * as React from 'react';
import {
  Search,
  ChevronDown,
  ChevronRight,
  Printer,
  MessageCircle,
  CheckCircle2,
  Trash2,
  Building2,
  Truck,
  IndianRupee,
} from 'lucide-react';
import { Badge, Button, Input } from '@/components/ui/primitives';
import type {
  MillProfile,
  PaymentStatus,
  Submission,
  SubmissionStatus,
} from '@/types/dispatch';
import {
  buildCustomerCallbackUrl,
  formatBatchWindowLabel,
  formatCurrencyINR,
  formatDateShort,
  formatTimeShort,
  getLocalDateKey,
} from '@/lib/utils';

interface MasterLogViewProps {
  submissions: Submission[];
  mills: MillProfile[];
  onOpenPrintPreview: (submission: Submission) => void;
  onUpdateStatus: (id: string, status: SubmissionStatus) => Promise<void>;
  onUpdatePayment: (id: string, paymentStatus: PaymentStatus) => Promise<void>;
  onUpdateVehiclePayment: (
    submissionId: string,
    vehicleId: string,
    paymentStatus: PaymentStatus
  ) => Promise<void>;
  onDeleteSubmission: (id: string) => Promise<void>;
}

export function MasterLogView({
  submissions,
  mills,
  onOpenPrintPreview,
  onUpdateStatus,
  onUpdatePayment,
  onUpdateVehiclePayment,
  onDeleteSubmission,
}: MasterLogViewProps) {
  const [query, setQuery] = React.useState('');
  const [categoryFilter, setCategoryFilter] = React.useState<'all' | 'rice_miller' | 'truck_owner'>(
    'all'
  );
  const [paymentFilter, setPaymentFilter] = React.useState<'all' | 'unpaid' | 'paid'>('all');
  const [expandedIds, setExpandedIds] = React.useState<Set<string>>(new Set());
  const [visibleLimit, setVisibleLimit] = React.useState(50);

  React.useEffect(() => {
    setVisibleLimit(50);
  }, [query, categoryFilter, paymentFilter]);

  const millById = React.useMemo(() => {
    const map = new Map<string, MillProfile>();
    for (const m of mills) map.set(m.id, m);
    return map;
  }, [mills]);

  const filteredSubmissions = React.useMemo(() => {
    const q = query.trim().toLowerCase();
    return submissions
      .filter((sub) => {
        if (categoryFilter !== 'all' && sub.category !== categoryFilter) return false;
        if (paymentFilter !== 'all' && (sub.paymentStatus ?? 'unpaid') !== paymentFilter) {
          return false;
        }
        if (!q) return true;
        const mill = sub.millProfileId ? millById.get(sub.millProfileId) : undefined;
        const millName = mill?.millName || sub.millNameSnapshot || '';
        const dateStr = formatDateShort(sub.createdAt).toLowerCase();
        const isoDate = getLocalDateKey(sub.createdAt);
        const matchesHeader =
          sub.customerName.toLowerCase().includes(q) ||
          sub.whatsappNumber.includes(q) ||
          sub.millerId.toLowerCase().includes(q) ||
          millName.toLowerCase().includes(q) ||
          dateStr.includes(q) ||
          isoDate.includes(q);
        if (matchesHeader) return true;
        return sub.vehicles.some(
          (v) =>
            v.vehicleNumber.toLowerCase().includes(q) ||
            v.serialNumber.toLowerCase().includes(q) ||
            v.deviceName.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }, [submissions, categoryFilter, paymentFilter, query, millById]);

  const toggleExpand = (id: string) => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  return (
    <div className="space-y-4">
      {/* Search & Filter Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="relative w-full sm:w-80">
          <Search
            className="w-4 h-4 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2"
            strokeWidth={1.75}
          />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search vehicle, IMEI, customer, mill, ID"
            className="pl-9"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-sunken)] p-0.5 text-[12px] sm:text-[13px]">
            {(['all', 'rice_miller', 'truck_owner'] as const).map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategoryFilter(cat)}
                className={`px-2.5 sm:px-3 h-8 rounded-[6px] font-medium cursor-pointer ${
                  categoryFilter === cat
                    ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] border border-[var(--border-strong)]'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {cat === 'all' ? 'All' : cat === 'rice_miller' ? 'Rice Miller' : 'Truck Owner'}
              </button>
            ))}
          </div>

          <div className="inline-flex items-center rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-sunken)] p-0.5 text-[12px] sm:text-[13px]">
            {(['all', 'unpaid', 'paid'] as const).map((pay) => (
              <button
                key={pay}
                type="button"
                onClick={() => setPaymentFilter(pay)}
                className={`px-2.5 h-8 rounded-[6px] font-medium cursor-pointer ${
                  paymentFilter === pay
                    ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] border border-[var(--border-strong)]'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {pay === 'all' ? 'All Pay' : pay === 'unpaid' ? 'Unpaid' : 'Paid'}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Submissions List with Full-Header Expand Button */}
      <div className="rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] overflow-hidden">
        {filteredSubmissions.length === 0 ? (
          <div className="py-12 px-4 text-center space-y-1.5">
            <p className="text-[14px] font-medium text-[var(--text-primary)]">
              {submissions.length === 0
                ? 'No dispatch entries logged yet'
                : 'No matching submissions'}
            </p>
            <p className="text-[13px] text-[var(--text-muted)]">
              {submissions.length === 0
                ? 'Use Quick Entry to record a Rice Miller or Truck Owner visit.'
                : 'Try adjusting your search or filter.'}
            </p>
          </div>
        ) : (
          <div className="divide-y divide-[var(--border-hairline)]">
            {filteredSubmissions.slice(0, visibleLimit).map((sub) => {
              const mill = sub.millProfileId ? millById.get(sub.millProfileId) : undefined;
              const millDisplay = mill?.millName || sub.millNameSnapshot;
              const displayTitle =
                sub.category === 'rice_miller'
                  ? millDisplay || sub.customerName
                  : sub.customerName;
              const isExpanded = expandedIds.has(sub.id);
              const fallbackPay = sub.paymentStatus ?? 'unpaid';
              const paidCount = sub.vehicles.filter(
                (v) => (v.paymentStatus ?? fallbackPay) === 'paid'
              ).length;
              const isAllPaid = sub.vehicles.length > 0 && paidCount === sub.vehicles.length;
              const isPartialPaid = paidCount > 0 && paidCount < sub.vehicles.length;

              return (
                <div key={sub.id}>
                  <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5 px-3 sm:px-4 py-2.5 sm:py-3 hover:bg-[var(--bg-raised)] transition-colors">
                    {/* Entire Name + Metadata Box is a full clickable button to expand/collapse */}
                    <button
                      type="button"
                      aria-expanded={isExpanded}
                      onClick={() => toggleExpand(sub.id)}
                      className="flex items-start sm:items-center gap-2.5 sm:gap-3 flex-1 min-w-0 text-left cursor-pointer rounded-[6px] py-0.5"
                    >
                      <span className="h-7 w-7 mt-0.5 sm:mt-0 inline-flex items-center justify-center rounded-[6px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-secondary)] shrink-0">
                        {isExpanded ? (
                          <ChevronDown className="w-4 h-4" strokeWidth={1.75} />
                        ) : (
                          <ChevronRight className="w-4 h-4" strokeWidth={1.75} />
                        )}
                      </span>

                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                          <span className="inline-flex items-center gap-1.5 text-[14px] font-medium text-[var(--text-primary)]">
                            {sub.category === 'rice_miller' ? (
                              <Building2
                                className="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0"
                                strokeWidth={1.75}
                              />
                            ) : (
                              <Truck
                                className="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0"
                                strokeWidth={1.75}
                              />
                            )}
                            <span className="truncate">{displayTitle}</span>
                          </span>
                          {sub.category === 'rice_miller' && sub.millerId && (
                            <Badge variant="neutral" mono>
                              {sub.millerId}
                            </Badge>
                          )}
                          <Badge variant={isAllPaid ? 'active' : 'pending'}>
                            {isAllPaid
                              ? 'Paid'
                              : isPartialPaid
                                ? `Paid ${paidCount}/${sub.vehicles.length}`
                                : 'Unpaid'}
                          </Badge>
                          <Badge
                            variant={
                              sub.status === 'sent'
                                ? 'active'
                                : sub.status === 'printed'
                                  ? 'neutral'
                                  : 'pending'
                            }
                          >
                            {sub.status === 'sent'
                              ? 'Sent'
                              : sub.status === 'printed'
                                ? 'Printed'
                                : 'Pending'}
                          </Badge>
                        </div>

                        <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[12px] text-[var(--text-muted)]">
                          <span className="font-mono-tabular">
                            {sub.vehicles.length} vehicle{sub.vehicles.length === 1 ? '' : 's'}
                          </span>
                          <span className="font-mono-tabular font-medium text-[var(--text-primary)]">
                            {formatCurrencyINR(sub.totalAmount)}
                          </span>
                          {sub.whatsappNumber && (
                            <span className="font-mono-tabular">+91 {sub.whatsappNumber}</span>
                          )}
                          <span>{formatBatchWindowLabel(sub.batchWindow)}</span>
                          <span className="font-mono-tabular">
                            {formatDateShort(sub.createdAt)} · {formatTimeShort(sub.createdAt)}
                          </span>
                        </div>
                      </div>
                    </button>

                    {/* Existing Action Buttons Kept Intact */}
                    <div className="flex flex-wrap items-center gap-1.5 w-full lg:w-auto pl-9 sm:pl-10 lg:pl-0">
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => onOpenPrintPreview(sub)}
                      >
                        <Printer className="w-3.5 h-3.5" strokeWidth={1.75} />
                        Letterhead / PNG
                      </Button>

                      {sub.whatsappNumber && (
                        <a
                          href={buildCustomerCallbackUrl(sub)}
                          target="_blank"
                          rel="noopener noreferrer"
                          title="Message customer mobile"
                          className="inline-flex items-center justify-center h-8 px-2.5 text-[12px] font-medium gap-1.5 rounded-[6px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-raised)]"
                        >
                          <MessageCircle className="w-3.5 h-3.5" strokeWidth={1.75} />
                          Call/Msg
                        </a>
                      )}

                      {!isAllPaid && (
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() => void onUpdatePayment(sub.id, 'paid')}
                          className="border-[var(--status-active-border)] text-[var(--status-active)] hover:bg-[var(--status-active-bg)]"
                        >
                          <IndianRupee className="w-3.5 h-3.5" strokeWidth={1.75} />
                          {isPartialPaid ? 'Mark All Paid' : 'Mark Paid'}
                        </Button>
                      )}

                      {sub.status !== 'sent' && (
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => void onUpdateStatus(sub.id, 'sent')}
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" strokeWidth={1.75} />
                          Mark Sent
                        </Button>
                      )}

                      <Button
                        size="icon"
                        variant="ghost"
                        aria-label="Delete submission"
                        onClick={() => void onDeleteSubmission(sub.id)}
                      >
                        <Trash2
                          className="w-4 h-4 text-[var(--text-muted)] hover:text-[var(--status-danger)]"
                          strokeWidth={1.75}
                        />
                      </Button>
                    </div>
                  </div>

                  {/* Expanded Vehicles Table */}
                  {isExpanded && (
                    <div className="border-t border-[var(--border-hairline)] bg-[var(--bg-sunken)] px-4 py-2 sm:pl-14">
                      <div className="overflow-x-auto">
                        <table className="w-full text-left text-[13px] border-collapse">
                          <thead>
                            <tr className="text-[var(--text-muted)] border-b border-[var(--border-hairline)]">
                              <th className="py-1.5 pr-3 w-10">#</th>
                              <th className="py-1.5 pr-4">Vehicle Number</th>
                              <th className="py-1.5 pr-4">Serial / IMEI</th>
                              <th className="py-1.5 pr-4">Device Name</th>
                              <th className="py-1.5 text-right">Payment</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-[var(--border-hairline)]">
                            {sub.vehicles.map((v, idx) => {
                              const vPay = v.paymentStatus ?? fallbackPay;
                              return (
                                <tr key={v.id}>
                                  <td className="py-1.5 pr-3 font-mono-tabular text-[var(--text-muted)]">
                                    {idx + 1}
                                  </td>
                                  <td className="py-1.5 pr-4 font-mono-tabular font-medium text-[var(--text-primary)]">
                                    {v.vehicleNumber}
                                  </td>
                                  <td className="py-1.5 pr-4 font-mono-tabular text-[var(--text-secondary)]">
                                    {v.serialNumber}
                                  </td>
                                  <td className="py-1.5 pr-4 font-mono-tabular text-[var(--text-secondary)]">
                                    {v.deviceName}
                                  </td>
                                  <td className="py-1.5 text-right">
                                    <button
                                      type="button"
                                      title="Toggle Paid / Unpaid for this vehicle"
                                      onClick={() =>
                                        void onUpdateVehiclePayment(
                                          sub.id,
                                          v.id,
                                          vPay === 'paid' ? 'unpaid' : 'paid'
                                        )
                                      }
                                      className="cursor-pointer"
                                    >
                                      <Badge variant={vPay === 'paid' ? 'active' : 'pending'}>
                                        {vPay === 'paid' ? 'Paid' : 'Unpaid'}
                                      </Badge>
                                    </button>
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
            {filteredSubmissions.length > visibleLimit && (
              <div className="px-4 py-3 flex items-center justify-between bg-[var(--bg-raised)]">
                <span className="text-[12px] text-[var(--text-muted)] font-mono-tabular">
                  Showing {visibleLimit} of {filteredSubmissions.length} entries
                </span>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => setVisibleLimit((n) => n + 50)}
                >
                  Load 50 More
                </Button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
