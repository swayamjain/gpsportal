import * as React from 'react';
import {
  Plus,
  Pencil,
  Trash2,
  Upload,
  RotateCcw,
  Check,
  Database,
  Building2,
  Download,
} from 'lucide-react';
import {
  Badge,
  Button,
  FieldLabel,
  Input,
  Modal,
  SegmentedOptionButton,
} from '@/components/ui/primitives';
import type { MillProfile, PortalSettings } from '@/types/dispatch';
import { formatCurrencyINR } from '@/lib/utils';
import { DEFAULT_SETTINGS, fileToDataUrl } from '@/services/storageService';
import { KAWARDHA_DEVICE_COUNT } from '@/services/kawardhaLookup';

interface MillProfilesAndSettingsViewProps {
  mills: MillProfile[];
  settings: PortalSettings;
  onAddMill: () => void;
  onEditMill: (mill: MillProfile) => void;
  onDeleteMill: (id: string) => Promise<void>;
  onSaveSettings: (settings: PortalSettings) => Promise<void>;
  onExportBackup: () => Promise<void>;
  onImportBackup: (jsonText: string) => Promise<{ mills: number; submissions: number }>;
  onLoadDemoData: () => Promise<void>;
  onClearAllData: () => Promise<void>;
  storageLabel: string;
}

export function MillProfilesAndSettingsView({
  mills,
  settings,
  onAddMill,
  onEditMill,
  onDeleteMill,
  onSaveSettings,
  onExportBackup,
  onImportBackup,
  onLoadDemoData,
  onClearAllData,
  storageLabel,
}: MillProfilesAndSettingsViewProps) {
  const [draft, setDraft] = React.useState<PortalSettings>(settings);
  const [savedNotice, setSavedNotice] = React.useState(false);
  const [confirmClearOpen, setConfirmClearOpen] = React.useState(false);
  const [backupNotice, setBackupNotice] = React.useState<string | null>(null);

  React.useEffect(() => {
    setDraft(settings);
  }, [settings]);

  const handleTruckLetterheadUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const dataUrl = await fileToDataUrl(file);
    setDraft((prev) => ({
      ...prev,
      truckOwnerLetterheadUrl: dataUrl,
      truckOwnerFooterUrl: '',
      truckOwnerLetterheadMode: 'full_page',
      truckOwnerTopMarginMm: 74,
      truckOwnerLetterheadHasSignature: true,
    }));
  };

  const handleSaveRatesAndLetterhead = async (e: React.FormEvent) => {
    e.preventDefault();
    await onSaveSettings(draft);
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 2200);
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
                    <img
                      src={mill.letterheadImageDataUrl}
                      alt={`${mill.millName} letterhead`}
                      className="max-h-full max-w-full object-contain"
                    />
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

        {/* Fixed Truck Owner Letterhead */}
        <div className="rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-raised)] p-3.5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="text-[13px] font-medium text-[var(--text-primary)]">
                Fixed Truck Owner Letterhead (With Signature)
              </div>
              <div className="text-[12px] text-[var(--text-muted)]">
                Used for all consolidated 2:00 PM and 6:00 PM batch sheets
              </div>
            </div>
            <div className="flex items-center gap-2">
              <label className="inline-flex items-center gap-1.5 h-8 px-3 rounded-[6px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[13px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-page)] cursor-pointer">
                <Upload className="w-3.5 h-3.5" strokeWidth={1.75} />
                Upload Clean Letterhead
                <input
                  type="file"
                  accept="image/*"
                  className="sr-only"
                  onChange={handleTruckLetterheadUpload}
                />
              </label>
              <Button
                size="sm"
                variant="ghost"
                onClick={() =>
                  setDraft((p) => ({
                    ...p,
                    truckOwnerLetterheadUrl: DEFAULT_SETTINGS.truckOwnerLetterheadUrl,
                    truckOwnerFooterUrl: DEFAULT_SETTINGS.truckOwnerFooterUrl,
                    truckOwnerLetterheadMode: DEFAULT_SETTINGS.truckOwnerLetterheadMode,
                    truckOwnerTopMarginMm: DEFAULT_SETTINGS.truckOwnerTopMarginMm,
                    truckOwnerLetterheadHasSignature: DEFAULT_SETTINGS.truckOwnerLetterheadHasSignature,
                  }))
                }
              >
                <RotateCcw className="w-3.5 h-3.5" strokeWidth={1.75} />
                Reset Default
              </Button>
            </div>
          </div>

          <div className="rounded-[6px] border border-[var(--border-hairline)] bg-white p-2 flex justify-center max-h-40 overflow-hidden">
            <img
              src={draft.truckOwnerLetterheadUrl}
              alt="Fixed Truck Owner letterhead preview"
              className="max-h-36 w-auto object-contain"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3">
              <div
                role="radiogroup"
                aria-label="Truck letterhead layout mode"
                className="inline-flex items-center rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-sunken)] p-0.5"
              >
                <SegmentedOptionButton
                  active={draft.truckOwnerLetterheadMode === 'header_banner'}
                  onClick={() =>
                    setDraft((p) => ({ ...p, truckOwnerLetterheadMode: 'header_banner' }))
                  }
                >
                  Header Banner
                </SegmentedOptionButton>
                <SegmentedOptionButton
                  active={draft.truckOwnerLetterheadMode === 'full_page'}
                  onClick={() =>
                    setDraft((p) => ({ ...p, truckOwnerLetterheadMode: 'full_page' }))
                  }
                >
                  Full-Page A4
                </SegmentedOptionButton>
              </div>
              <span className="text-[12px] text-[var(--text-muted)]">
                Seal &amp; sign on bottom of letterhead preserved automatically
              </span>
            </div>

            {draft.truckOwnerLetterheadMode === 'full_page' && (
              <div className="flex items-center gap-2">
                <label
                  htmlFor="truck-top-margin"
                  className="text-[12px] text-[var(--text-secondary)]"
                >
                  Top safe zone (mm)
                </label>
                <Input
                  id="truck-top-margin"
                  type="number"
                  mono
                  min={20}
                  max={130}
                  value={draft.truckOwnerTopMarginMm}
                  onChange={(e) =>
                    setDraft((p) => ({
                      ...p,
                      truckOwnerTopMarginMm: Number(e.target.value) || 64,
                    }))
                  }
                  className="w-20 h-8 text-[13px]"
                />
              </div>
            )}
          </div>
        </div>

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

      {/* Kawardha Device Data + Backup & Storage Info */}
      <section className="rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-4 py-3.5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5 text-[13px] text-[var(--text-secondary)]">
            <Database className="w-4 h-4 text-[var(--text-muted)]" strokeWidth={1.75} />
            <span>
              <strong className="font-mono-tabular text-[var(--text-primary)]">{KAWARDHA_DEVICE_COUNT}</strong>{' '}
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
