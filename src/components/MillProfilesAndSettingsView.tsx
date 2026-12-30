import * as React from 'react';
import {
  Plus,
  Pencil,
  Trash2,
  Upload,
  Check,
  Database,
  Building2,
  Download,
  Puzzle,
} from 'lucide-react';
import {
  Badge,
  Button,
  FieldLabel,
  Input,
  Modal,
} from '@/components/ui/primitives';
import { LetterheadUploader } from '@/components/LetterheadUploader';
import type { MillProfile, PortalSettings, Submission } from '@/types/dispatch';
import { formatCurrencyINR, formatDateShort, formatTimeShort, getLocalDateKey, normalizeVehicleNumber } from '@/lib/utils';
import { DEFAULT_SETTINGS } from '@/services/storageService';
import type { IntouchCloudCredentials } from '@/services/firebaseStore';
import {
  KAWARDHA_BASE_DEVICE_COUNT as KAWARDHA_DEVICE_COUNT,
} from '@/services/kawardhaLookup';

interface MillProfilesAndSettingsViewProps {
  mills: MillProfile[];
  submissions: Submission[];
  settings: PortalSettings;
  intouchCreds?: IntouchCloudCredentials | null;
  onSaveIntouchCreds?: (username: string, password: string) => Promise<void>;
  extensionDownloadUrl: string;
  onAddMill: () => void;
  onEditMill: (mill: MillProfile) => void;
  onDeleteMill: (id: string) => Promise<void>;
  onDeleteDuplicateSubmissions: (ids: string[]) => Promise<void>;
  onSaveSettings: (settings: PortalSettings) => Promise<void>;
  onExportBackup: () => Promise<void>;
  onImportBackup: (jsonText: string) => Promise<{ mills: number; submissions: number }>;
  onLoadDemoData: () => Promise<void>;
  onClearAllData: () => Promise<void>;
  storageLabel: string;
  kawardhaDeviceCount: number;
}

export function MillProfilesAndSettingsView({
  mills,
  submissions,
  settings,
  intouchCreds,
  onSaveIntouchCreds,
  extensionDownloadUrl,
  onAddMill,
  onEditMill,
  onDeleteMill,
  onDeleteDuplicateSubmissions,
  onSaveSettings,
  onExportBackup,
  onImportBackup,
  onLoadDemoData,
  onClearAllData,
  storageLabel,
  kawardhaDeviceCount,
}: MillProfilesAndSettingsViewProps) {
  const [draft, setDraft] = React.useState<PortalSettings>(settings);
  const [savedNotice, setSavedNotice] = React.useState(false);
  const [confirmClearOpen, setConfirmClearOpen] = React.useState(false);
  const [cleanupModalOpen, setCleanupModalOpen] = React.useState(false);
  const [cleaningDupes, setCleaningDupes] = React.useState(false);
  const [backupNotice, setBackupNotice] = React.useState<string | null>(null);

  // Conservative duplicate finder: exact same date + category + batchWindow + millerId + sorted vehicle set
  const duplicatePlan = React.useMemo(() => {
    const groups = new Map<string, Submission[]>();
    for (const sub of submissions) {
      const vehKey = [...new Set(sub.vehicles.map((v) => normalizeVehicleNumber(v.vehicleNumber)))]
        .filter(Boolean)
        .sort()
        .join(',');
      if (!vehKey) continue;
      const key = `${getLocalDateKey(sub.createdAt)}|${sub.category}|${sub.batchWindow}|${(sub.millerId || '').trim().toUpperCase()}|${vehKey}`;
      const list = groups.get(key) ?? [];
      list.push(sub);
      groups.set(key, list);
    }

    const toDelete: Submission[] = [];
    for (const list of groups.values()) {
      if (list.length < 2) continue;
      const score = (s: Submission) => {
        const paidCnt = s.vehicles.filter((v) => (v.paymentStatus ?? s.paymentStatus) === 'paid').length;
        return [
          s.status === 'sent' ? 1 : 0,
          paidCnt,
          new Date(s.createdAt).getTime(),
        ];
      };
      const sorted = [...list].sort((a, b) => {
        const sa = score(a);
        const sb = score(b);
        if (sa[0] !== sb[0]) return sb[0] - sa[0];
        if (sa[1] !== sb[1]) return sb[1] - sa[1];
        return sb[2] - sa[2];
      });
      // Keep sorted[0], mark the rest as exact duplicates
      toDelete.push(...sorted.slice(1));
    }
    return toDelete;
  }, [submissions]);
  const [itUser, setItUser] = React.useState(intouchCreds?.username ?? '');
  const [itPass, setItPass] = React.useState(intouchCreds?.password ?? '');
  const [itSavedNotice, setItSavedNotice] = React.useState(false);

  React.useEffect(() => {
    setDraft(settings);
  }, [settings]);

  React.useEffect(() => {
    setItUser(intouchCreds?.username ?? '');
    setItPass(intouchCreds?.password ?? '');
  }, [intouchCreds]);

  const handleSaveRatesAndLetterhead = async (e: React.FormEvent) => {
    e.preventDefault();
    await onSaveSettings(draft);
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 2200);
  };

  const handleSaveIntouch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onSaveIntouchCreds || !itUser.trim() || !itPass) return;
    await onSaveIntouchCreds(itUser.trim(), itPass);
    setItSavedNotice(true);
    setTimeout(() => setItSavedNotice(false), 2500);
  };

  return (
    <div className="space-y-6">
      {/* Rice Mill Profiles Section */}
      <section className="rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 border-b border-[var(--border-hairline)] bg-[var(--bg-raised)]">
          <div>
            <h2 className="text-[15px] font-semibold text-[var(--text-primary)]">
              Saved Rice Mill Profiles
            </h2>
            <p className="text-[12px] text-[var(--text-muted)]">
              Automatically saved when you enter a new mill in Quick Entry, or manage them here
            </p>
          </div>
          <Button size="sm" variant="primary" onClick={onAddMill}>
            <Plus className="w-4 h-4" strokeWidth={1.75} />
            New Mill Profile
          </Button>
        </div>

        {mills.length === 0 ? (
          <div className="py-10 px-4 text-center space-y-3">
            <Building2 className="w-6 h-6 mx-auto text-[var(--text-muted)]" strokeWidth={1.75} />
            <div className="text-[14px] font-medium text-[var(--text-primary)]">
              No Rice Mill profiles saved yet
            </div>
            <p className="text-[13px] text-[var(--text-muted)] max-w-md mx-auto">
              Upload a clean mill letterhead directly in Quick Entry or add a mill profile here.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-[var(--border-hairline)]">
            {mills.map((mill) => (
              <div
                key={mill.id}
                className="flex flex-wrap items-center justify-between gap-4 px-4 py-3 hover:bg-[var(--bg-raised)] transition-colors"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="h-12 w-20 rounded-[6px] border border-[var(--border-hairline)] bg-white p-1 shrink-0 flex items-center justify-center overflow-hidden">
                    {mill.letterheadImageDataUrl ? (
                      <img
                        src={mill.letterheadImageDataUrl}
                        alt={`${mill.millName} letterhead`}
                        className="max-h-full max-w-full object-contain"
                      />
                    ) : (
                      <span className="text-[10px] font-mono-tabular text-[#a1a1aa]">
                        BLANK A4
                      </span>
                    )}
                  </div>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-[14px] font-medium text-[var(--text-primary)] truncate">
                        {mill.millName}
                      </span>
                      <Badge variant="neutral" mono>
                        {mill.millerId}
                      </Badge>
                    </div>
                    <div className="text-[12px] text-[var(--text-muted)] mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5">
                      <span>
                        {mill.letterheadMode === 'header_banner' ? 'Header Banner' : 'Full-Page A4'}
                      </span>
                      {mill.letterheadHasSignature && <span>Signed letterhead</span>}
                      {mill.defaultWhatsapp && (
                        <span className="font-mono-tabular">+91 {mill.defaultWhatsapp}</span>
                      )}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-1.5">
                  <Button size="sm" variant="secondary" onClick={() => onEditMill(mill)}>
                    <Pencil className="w-3.5 h-3.5" strokeWidth={1.75} />
                    Edit
                  </Button>
                  <Button
                    size="icon"
                    variant="ghost"
                    aria-label={`Delete ${mill.millName}`}
                    onClick={() => onDeleteMill(mill.id)}
                  >
                    <Trash2 className="w-4 h-4 text-[var(--text-muted)] hover:text-[var(--status-danger)]" strokeWidth={1.75} />
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Default Rates & Fixed Truck Owner Letterhead */}
      <form
        onSubmit={handleSaveRatesAndLetterhead}
        className="rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 space-y-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[var(--border-hairline)]">
          <div>
            <h2 className="text-[15px] font-semibold text-[var(--text-primary)]">
              Rates, Fixed Truck Owner Letterhead & Provider Group
            </h2>
            <p className="text-[12px] text-[var(--text-muted)]">
              Upload your clean signed Truck Owner letterhead and configure rates & GPS provider details
            </p>
          </div>
          {savedNotice && (
            <Badge variant="active">
              <Check className="w-3.5 h-3.5" strokeWidth={1.75} />
              Saved
            </Badge>
          )}
        </div>

        {/* Rates & Provider Group */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div>
            <FieldLabel
              htmlFor="rate-rice-miller"
              hint={formatCurrencyINR(draft.riceMillerRate)}
            >
              Rice Miller Rate / Vehicle
            </FieldLabel>
            <Input
              id="rate-rice-miller"
              type="number"
              mono
              min={0}
              value={draft.riceMillerRate}
              onChange={(e) =>
                setDraft((p) => ({ ...p, riceMillerRate: Math.max(0, Number(e.target.value) || 0) }))
              }
            />
          </div>
          <div>
            <FieldLabel
              htmlFor="rate-truck-owner"
              hint={formatCurrencyINR(draft.truckOwnerRate)}
            >
              Truck Owner Rate / Vehicle
            </FieldLabel>
            <Input
              id="rate-truck-owner"
              type="number"
              mono
              min={0}
              value={draft.truckOwnerRate}
              onChange={(e) =>
                setDraft((p) => ({ ...p, truckOwnerRate: Math.max(0, Number(e.target.value) || 0) }))
              }
            />
          </div>
          <div>
            <FieldLabel htmlFor="truck-id-label" hint="Printed on batch sheet">
              Truck Owner ID Label
            </FieldLabel>
            <Input
              id="truck-id-label"
              mono
              value={draft.truckOwnerDefaultIdLabel}
              onChange={(e) =>
                setDraft((p) => ({ ...p, truckOwnerDefaultIdLabel: e.target.value }))
              }
            />
          </div>
          <div>
            <FieldLabel htmlFor="provider-group-name" hint="WhatsApp target">
              Provider WhatsApp Group
            </FieldLabel>
            <Input
              id="provider-group-name"
              value={draft.gpsProviderGroupName}
              onChange={(e) =>
                setDraft((p) => ({ ...p, gpsProviderGroupName: e.target.value }))
              }
            />
          </div>
        </div>

        {/* Fixed Truck Owner Letterhead (Drag & Drop + Camera) */}
        <LetterheadUploader
          title="Fixed Truck Owner Letterhead (With Seal & Sign)"
          subtitle="Used for 2:00 PM and 6:00 PM batch sheets"
          imageUrl={draft.truckOwnerLetterheadUrl}
          isDefault={draft.truckOwnerLetterheadUrl === DEFAULT_SETTINGS.truckOwnerLetterheadUrl}
          mode={draft.truckOwnerLetterheadMode}
          topMarginMm={draft.truckOwnerTopMarginMm}
          topMarginInputId="truck-top-margin"
          onTopMarginChange={(mm) =>
            setDraft((p) => ({ ...p, truckOwnerTopMarginMm: mm }))
          }
          onImageSelected={(dataUrl) =>
            setDraft((p) => ({
              ...p,
              truckOwnerLetterheadUrl: dataUrl,
              truckOwnerFooterUrl: '',
              truckOwnerLetterheadMode: 'full_page',
              truckOwnerTopMarginMm: 74,
              truckOwnerLetterheadHasSignature: true,
            }))
          }
          onResetDefault={() =>
            setDraft((p) => ({
              ...p,
              truckOwnerLetterheadUrl: DEFAULT_SETTINGS.truckOwnerLetterheadUrl,
              truckOwnerFooterUrl: DEFAULT_SETTINGS.truckOwnerFooterUrl,
              truckOwnerLetterheadMode: DEFAULT_SETTINGS.truckOwnerLetterheadMode,
              truckOwnerTopMarginMm: DEFAULT_SETTINGS.truckOwnerTopMarginMm,
              truckOwnerLetterheadHasSignature: DEFAULT_SETTINGS.truckOwnerLetterheadHasSignature,
            }))
          }
        />

        {/* DMO Letter Boilerplate */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <FieldLabel htmlFor="dmo-line1">DMO Office Line 1</FieldLabel>
            <Input
              id="dmo-line1"
              value={draft.dmoOfficeLine1}
              onChange={(e) => setDraft((p) => ({ ...p, dmoOfficeLine1: e.target.value }))}
            />
          </div>
          <div>
            <FieldLabel htmlFor="dmo-line2">DMO Office Line 2</FieldLabel>
            <Input
              id="dmo-line2"
              value={draft.dmoOfficeLine2}
              onChange={(e) => setDraft((p) => ({ ...p, dmoOfficeLine2: e.target.value }))}
            />
          </div>
          <div className="sm:col-span-2">
            <FieldLabel htmlFor="dmo-subject">Letter Subject</FieldLabel>
            <Input
              id="dmo-subject"
              value={draft.dmoSubject}
              onChange={(e) => setDraft((p) => ({ ...p, dmoSubject: e.target.value }))}
            />
          </div>
          <div className="sm:col-span-2">
            <FieldLabel htmlFor="gps-provider">GPS Provider Name</FieldLabel>
            <Input
              id="gps-provider"
              value={draft.gpsProviderName}
              onChange={(e) => setDraft((p) => ({ ...p, gpsProviderName: e.target.value }))}
            />
          </div>
        </div>

        <div className="flex justify-end pt-2 border-t border-[var(--border-hairline)]">
          <Button type="submit" variant="primary">
            Save Settings
          </Button>
        </div>
      </form>

      {/* Browser Extension Download & Headless InTouch Auto-Sync */}
      <section className="rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[var(--border-hairline)]">
          <div className="flex items-start gap-2.5">
            <Puzzle className="w-4 h-4 mt-0.5 text-[var(--text-muted)]" strokeWidth={1.75} />
            <div>
              <h2 className="text-[15px] font-semibold text-[var(--text-primary)]">
                Browser Extension & InTouch Auto-Login
              </h2>
              <p className="text-[12px] text-[var(--text-muted)]">
                Clean public ZIP (no embedded passwords). Logging into this portal auto-fills your InTouch credentials into the extension.
              </p>
            </div>
          </div>
          <a
            href={extensionDownloadUrl}
            download="Markfed-GPS-Extension.zip"
            className="inline-flex items-center gap-1.5 h-8 px-3 rounded-[6px] bg-[var(--accent-ink)] text-[var(--accent-ink-fg)] text-[13px] font-medium hover:opacity-90 transition-opacity"
          >
            <Download className="w-3.5 h-3.5" strokeWidth={1.75} />
            Download Extension (.zip)
          </a>
        </div>

        <ol className="text-[12px] text-[var(--text-secondary)] space-y-1 list-decimal list-inside">
          <li>Extract <span className="font-mono-tabular">Markfed-GPS-Extension.zip</span> to a permanent folder (e.g. <span className="font-mono-tabular">C:\gps-extension</span>).</li>
          <li>Open <span className="font-mono-tabular">edge://extensions</span> or <span className="font-mono-tabular">chrome://extensions</span>, turn <strong>Developer mode</strong> ON, click <strong>Load unpacked</strong>, and select that folder.</li>
          <li>Keep this GPS Portal tab logged in (or sign in from the extension icon) — InTouch credentials below sync automatically.</li>
        </ol>

        {onSaveIntouchCreds && (
          <form onSubmit={handleSaveIntouch} className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end pt-2 border-t border-[var(--border-hairline)]">
            <div>
              <FieldLabel htmlFor="intouch-cloud-user">InTouch Email / Username</FieldLabel>
              <Input
                id="intouch-cloud-user"
                value={itUser}
                onChange={(e) => setItUser(e.target.value)}
                placeholder="intouch@example.com"
                required
              />
            </div>
            <div>
              <FieldLabel htmlFor="intouch-cloud-pass">InTouch Password</FieldLabel>
              <Input
                id="intouch-cloud-pass"
                type="password"
                value={itPass}
                onChange={(e) => setItPass(e.target.value)}
                placeholder="Saved securely in Firebase"
                required
              />
            </div>
            <div className="flex items-center gap-2">
              <Button type="submit" variant="secondary">
                Save InTouch Login
              </Button>
              {itSavedNotice && (
                <Badge variant="active">
                  <Check className="w-3.5 h-3.5" strokeWidth={1.75} />
                  Synced
                </Badge>
              )}
            </div>
          </form>
        )}
      </section>

      {/* Kawardha Device Data + Backup & Storage Info */}
      <section className="rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-4 py-3.5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5 text-[13px] text-[var(--text-secondary)]">
            <Database className="w-4 h-4 text-[var(--text-muted)]" strokeWidth={1.75} />
            <span>
              <strong className="font-mono-tabular text-[var(--text-primary)]">{kawardhaDeviceCount || KAWARDHA_DEVICE_COUNT}</strong>{' '}
              Kawardha GPS records indexed · Storage: <strong className="text-[var(--text-primary)]">{storageLabel}</strong>
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" variant="secondary" onClick={onExportBackup}>
              <Download className="w-3.5 h-3.5" strokeWidth={1.75} />
              Export Backup
            </Button>
            <label className="inline-flex items-center gap-1.5 h-8 px-3 rounded-[6px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[13px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-raised)] cursor-pointer">
              <Upload className="w-3.5 h-3.5" strokeWidth={1.75} />
              Restore Backup
              <input
                type="file"
                accept="application/json,.json"
                className="sr-only"
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  try {
                    const text = await file.text();
                    const res = await onImportBackup(text);
                    setBackupNotice(
                      `Restored ${res.mills} mill(s) and ${res.submissions} submission(s)`
                    );
                  } catch {
                    setBackupNotice('Invalid backup JSON file');
                  } finally {
                    e.target.value = '';
                  }
                }}
              />
            </label>
            <Button
              size="sm"
              variant="secondary"
              disabled={duplicatePlan.length === 0}
              onClick={() => setCleanupModalOpen(true)}
            >
              <Trash2 className="w-3.5 h-3.5" strokeWidth={1.75} />
              {duplicatePlan.length > 0
                ? `Clean Duplicates (${duplicatePlan.length})`
                : 'No Duplicates Found'}
            </Button>
            <Button size="sm" variant="secondary" onClick={onLoadDemoData}>
              Load Demo Entries
            </Button>
            <Button size="sm" variant="danger" onClick={() => setConfirmClearOpen(true)}>
              Clear All Data
            </Button>
          </div>
        </div>
        {backupNotice && (
          <div className="text-[12px] text-[var(--status-active)] font-medium">
            {backupNotice}
          </div>
        )}
      </section>

      <Modal
        open={cleanupModalOpen}
        onOpenChange={setCleanupModalOpen}
        title="Clean Up Exact Duplicate Submissions"
        description={`Found ${duplicatePlan.length} exact duplicate entr${duplicatePlan.length === 1 ? 'y' : 'ies'} (same date, category, batch window, Miller ID, and vehicle list). The newest/most-complete copy of each group is kept.`}
        maxWidthClass="max-w-xl"
      >
        <div className="space-y-4">
          <div className="max-h-[260px] overflow-y-auto divide-y divide-[var(--border-hairline)] rounded-[8px] border border-[var(--border-hairline)]">
            {duplicatePlan.map((sub) => (
              <div key={sub.id} className="px-3 py-2 text-[12px] flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="font-medium text-[var(--text-primary)] truncate">
                    {sub.customerName} · {sub.vehicles.map((v) => v.vehicleNumber).join(', ')}
                  </div>
                  <div className="font-mono-tabular text-[11px] text-[var(--text-muted)]">
                    {formatDateShort(sub.createdAt)} · {formatTimeShort(sub.createdAt)} · {sub.status} · {sub.paymentStatus ?? 'unpaid'}
                  </div>
                </div>
                <Badge variant="pending">Will remove</Badge>
              </div>
            ))}
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setCleanupModalOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="danger"
              disabled={cleaningDupes || duplicatePlan.length === 0}
              onClick={async () => {
                setCleaningDupes(true);
                try {
                  const count = duplicatePlan.length;
                  await onDeleteDuplicateSubmissions(duplicatePlan.map((d) => d.id));
                  setCleanupModalOpen(false);
                  setBackupNotice(`Removed ${count} exact duplicate submission(s).`);
                } finally {
                  setCleaningDupes(false);
                }
              }}
            >
              {cleaningDupes ? 'Cleaning...' : `Remove ${duplicatePlan.length} Duplicate(s)`}
            </Button>
          </div>
        </div>
      </Modal>

      <Modal
        open={confirmClearOpen}
        onOpenChange={setConfirmClearOpen}
        title="Clear All Local Data"
        description="This removes all saved Rice Mill profiles, submissions, and custom settings from this browser."
        maxWidthClass="max-w-md"
      >
        <div className="flex justify-end gap-2 pt-2">
          <Button variant="ghost" onClick={() => setConfirmClearOpen(false)}>
            Cancel
          </Button>
          <Button
            variant="danger"
            onClick={async () => {
              await onClearAllData();
              setConfirmClearOpen(false);
            }}
          >
            Clear Everything
          </Button>
        </div>
      </Modal>
    </div>
  );
}
