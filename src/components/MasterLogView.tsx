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
} from 'lucide-react';
import { Badge, Button, Input } from '@/components/ui/primitives';
import type { MillProfile, Submission, SubmissionStatus } from '@/types/dispatch';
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
  onDeleteSubmission: (id: string) => Promise<void>;
}

export function MasterLogView({
  submissions,
  mills,
  onOpenPrintPreview,
  onUpdateStatus,
  onDeleteSubmission,
}: MasterLogViewProps) {
  const [query, setQuery] = React.useState('');
  const [categoryFilter, setCategoryFilter] = React.useState<'all' | 'rice_miller' | 'truck_owner'>('all');
  const [expandedIds, setExpandedIds] = React.useState<Set<string>>(new Set());
  const [visibleLimit, setVisibleLimit] = React.useState(50);

  React.useEffect(() => {
    setVisibleLimit(50);
  }, [query, categoryFilter]);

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
  }, [submissions, categoryFilter, query, millById]);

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
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="relative w-full sm:w-96">
          <Search
            className="w-4 h-4 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2"
            strokeWidth={1.75}
          />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search vehicle, IMEI, customer, mill, ID, date"
            className="pl-9"
          />
        </div>

        <div className="inline-flex items-center rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-sunken)] p-0.5 text-[13px]">
          {(['all', 'rice_miller', 'truck_owner'] as const).map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategoryFilter(cat)}
              className={`px-3 h-8 rounded-[6px] font-medium cursor-pointer ${
                categoryFilter === cat
                  ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] border border-[var(--border-strong)]'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              {cat === 'all'
                ? 'All'
                : cat === 'rice_miller'
                  ? 'Rice Miller'
                  : 'Truck Owner'}
            </button>
          ))}
        </div>
      </div>

      {/* Submissions Table / Expandable List */}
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
                : 'Try searching by vehicle number, IMEI serial, customer name, or Miller ID.'}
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

              return (
                <div key={sub.id}>
                  <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 hover:bg-[var(--bg-raised)] transition-colors">
                    <div className="flex items-start sm:items-center gap-3 min-w-0">
                      <button
                        type="button"
                        aria-label={isExpanded ? 'Collapse vehicles' : 'Expand vehicles'}
                        aria-expanded={isExpanded}
                        onClick={() => toggleExpand(sub.id)}
                        className="h-7 w-7 mt-0.5 sm:mt-0 inline-flex items-center justify-center rounded-[6px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer shrink-0"
                      >
                        {isExpanded ? (
                          <ChevronDown className="w-4 h-4" strokeWidth={1.75} />
                        ) : (
                          <ChevronRight className="w-4 h-4" strokeWidth={1.75} />
                        )}
                      </button>

                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="inline-flex items-center gap-1.5 text-[14px] font-medium text-[var(--text-primary)]">
                            {sub.category === 'rice_miller' ? (
                              <Building2 className="w-3.5 h-3.5 text-[var(--text-muted)]" strokeWidth={1.75} />
                            ) : (
                              <Truck className="w-3.5 h-3.5 text-[var(--text-muted)]" strokeWidth={1.75} />
                            )}
                            {displayTitle}
                          </span>
                          {sub.category === 'rice_miller' && sub.millerId && (
                            <Badge variant="neutral" mono>
                              {sub.millerId}
                            </Badge>
                          )}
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

                        <div className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[12px] text-[var(--text-muted)]">
                          <span className="font-mono-tabular">
                            {sub.vehicles.length} vehicle{sub.vehicles.length === 1 ? '' : 's'}
                          </span>
                          <span className="font-mono-tabular font-medium text-[var(--text-primary)]">
                            {formatCurrencyINR(sub.totalAmount)}
                          </span>
                          <span className="font-mono-tabular">+91 {sub.whatsappNumber}</span>
                          <span>{formatBatchWindowLabel(sub.batchWindow)}</span>
                          <span className="font-mono-tabular">
                            {formatDateShort(sub.createdAt)} · {formatTimeShort(sub.createdAt)}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 w-full sm:w-auto">
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => onOpenPrintPreview(sub)}
                      >
                        <Printer className="w-3.5 h-3.5" strokeWidth={1.75} />
                        Letterhead / PNG
                      </Button>
                      <a
                        href={buildCustomerCallbackUrl(sub)}
                        target="_blank"
                        rel="noopener noreferrer"
                        title="Optional message to customer mobile"
                        className="inline-flex items-center justify-center h-8 px-2.5 text-[12px] font-medium gap-1.5 rounded-[6px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-raised)]"
                      >
                        <MessageCircle className="w-3.5 h-3.5" strokeWidth={1.75} />
                        Call/Msg
                      </a>
                      {sub.status !== 'sent' && (
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => onUpdateStatus(sub.id, 'sent')}
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" strokeWidth={1.75} />
                          Mark Sent
                        </Button>
                      )}
                      <Button
                        size="icon"
                        variant="ghost"
                        aria-label="Delete submission"
                        onClick={() => onDeleteSubmission(sub.id)}
                      >
                        <Trash2 className="w-4 h-4 text-[var(--text-muted)] hover:text-[var(--status-danger)]" strokeWidth={1.75} />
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
                              <th className="py-1.5">Device Name</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-[var(--border-hairline)]">
                            {sub.vehicles.map((v, idx) => (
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
                                <td className="py-1.5 font-mono-tabular text-[var(--text-secondary)]">
                                  {v.deviceName}
                                </td>
                              </tr>
                            ))}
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
