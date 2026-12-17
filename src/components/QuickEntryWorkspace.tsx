import * as React from 'react';
import {
  Plus,
  Trash2,
  ClipboardPaste,
  AlertTriangle,
  Printer,
  CheckCircle2,
  Building2,
  Truck,
  Search,
  ChevronDown,
  Lock,
  Upload,
  RotateCcw,
  Database,
} from 'lucide-react';
import * as PopoverPrimitive from '@radix-ui/react-popover';
import {
  Badge,
  Button,
  FieldLabel,
  Input,
  Modal,
  SegmentedOptionButton,
  Textarea,
} from '@/components/ui/primitives';
import type {
  KawardhaDeviceRecord,
  LetterheadMode,
  MillProfile,
  PortalSettings,
  Submission,
  SubmissionCategory,
  VehicleRow,
} from '@/types/dispatch';
import {
  assignBatchWindow,
  buildTodayVehicleSet,
  cn,
  createUuid,
  formatBatchWindowLabel,
  formatCurrencyINR,
  isValidWhatsappNumber,
  normalizeVehicleNumber,
  normalizeWhatsappNumber,
  parsePastedVehicleRows,
} from '@/lib/utils';
import {
  DEFAULT_RICE_MILL_LETTERHEAD,
  fileToDataUrl,
} from '@/services/storageService';
import {
  KAWARDHA_DEVICE_COUNT,
  loadKawardhaDevices,
  searchKawardhaDevices,
} from '@/services/kawardhaLookup';

interface QuickEntryWorkspaceProps {
  mills: MillProfile[];
  submissions: Submission[];
  settings: PortalSettings;
  onSaveSubmission: (submission: Submission) => Promise<void>;
  onCreateMillProfile: (profile: MillProfile) => Promise<void>;
  onOpenPrintPreview: (submission: Submission, overrideMill?: MillProfile) => void;
  onGoToBatch: (window: 'batch_1_2pm' | 'batch_2_6pm') => void;
}

function createEmptyRow(): VehicleRow {
  return {
    id: createUuid(),
    vehicleNumber: '',
    serialNumber: '',
    deviceName: '',
  };
}

export function QuickEntryWorkspace({
  mills,
  submissions,
  settings,
  onSaveSubmission,
  onCreateMillProfile,
  onOpenPrintPreview,
  onGoToBatch,
}: QuickEntryWorkspaceProps) {
  const [category, setCategory] = React.useState<SubmissionCategory>('rice_miller');

  // Rice Miller inline state (supports both brand-new mill letterhead upload & saved mill recall)
  const [selectedMillId, setSelectedMillId] = React.useState<string>('');
  const [millName, setMillName] = React.useState('');
  const [millerId, setMillerId] = React.useState('');
  const [millLetterheadUrl, setMillLetterheadUrl] = React.useState(DEFAULT_RICE_MILL_LETTERHEAD);
  const [millFooterUrl, setMillFooterUrl] = React.useState<string | undefined>(undefined);
  const [millLetterheadMode, setMillLetterheadMode] =
    React.useState<LetterheadMode>('full_page');
  const [millTopMarginMm, setMillTopMarginMm] = React.useState(74);
  const [millHasSignature, setMillHasSignature] = React.useState(false);

  const [millSearch, setMillSearch] = React.useState('');
  const [millMenuOpen, setMillMenuOpen] = React.useState(false);

  // Shared phone + Truck Owner internal name
  const [customerName, setCustomerName] = React.useState('');
  const [whatsappNumber, setWhatsappNumber] = React.useState('');

  // Multi-vehicle grid
  const [rows, setRows] = React.useState<VehicleRow[]>([createEmptyRow()]);
  const [activeAutocompleteRowId, setActiveAutocompleteRowId] = React.useState<string | null>(null);
  const [autocompleteHighlightIdx, setAutocompleteHighlightIdx] = React.useState(0);

  // Modals
  const [pasteOpen, setPasteOpen] = React.useState(false);
  const [pasteText, setPasteText] = React.useState('');
  const [kawardhaDrawerOpen, setKawardhaDrawerOpen] = React.useState(false);
  const [kawardhaSearchQuery, setKawardhaSearchQuery] = React.useState('');
  const [kawardhaDevices, setKawardhaDevices] = React.useState<KawardhaDeviceRecord[]>([]);

  React.useEffect(() => {
    void loadKawardhaDevices().then(setKawardhaDevices);
  }, []);

  const [formError, setFormError] = React.useState<string | null>(null);
  const [saving, setSaving] = React.useState(false);
  const [lastSavedTruckSub, setLastSavedTruckSub] = React.useState<Submission | null>(null);

  const vehicleInputRefs = React.useRef<Record<string, HTMLInputElement | null>>({});
  const pendingFocusRowId = React.useRef<string | null>(null);

  React.useEffect(() => {
    if (pendingFocusRowId.current) {
      const target = vehicleInputRefs.current[pendingFocusRowId.current];
      if (target) {
        target.focus();
        pendingFocusRowId.current = null;
      }
    }
  }, [rows]);

  const filteredMills = React.useMemo(() => {
    const q = millSearch.trim().toLowerCase();
    if (!q) return mills;
    return mills.filter(
      (m) =>
        m.millName.toLowerCase().includes(q) ||
        m.millerId.toLowerCase().includes(q) ||
        m.defaultWhatsapp.includes(q)
    );
  }, [mills, millSearch]);

  const handleSelectSavedMill = (mill: MillProfile) => {
    setSelectedMillId(mill.id);
    setMillName(mill.millName);
    setMillerId(mill.millerId);
    setMillLetterheadUrl(mill.letterheadImageDataUrl || DEFAULT_RICE_MILL_LETTERHEAD);
    setMillFooterUrl(mill.letterheadFooterDataUrl);
    setMillLetterheadMode(mill.letterheadMode || 'full_page');
    setMillTopMarginMm(mill.topMarginMm ?? 74);
    setMillHasSignature(Boolean(mill.letterheadHasSignature));
    if (mill.defaultWhatsapp) {
      setWhatsappNumber(mill.defaultWhatsapp);
    }
    setMillMenuOpen(false);
    setMillSearch('');
    setFormError(null);
  };

  const handleResetToNewMill = () => {
    setSelectedMillId('');
    setMillName('');
    setMillerId('');
    setMillLetterheadUrl(DEFAULT_RICE_MILL_LETTERHEAD);
    setMillFooterUrl(undefined);
    setMillLetterheadMode('full_page');
    setMillTopMarginMm(74);
    setMillHasSignature(false);
    setWhatsappNumber('');
    setFormError(null);
  };

  const handleMillLetterheadUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await fileToDataUrl(file);
      setMillLetterheadMode('full_page');
      setMillTopMarginMm(74);
      setMillLetterheadUrl(dataUrl);
      setMillFooterUrl(undefined);
    } catch {
      setFormError('Could not load the selected letterhead image file.');
    }
  };

  // Kawardha autocomplete matches for currently active row
  const activeRow = rows.find((r) => r.id === activeAutocompleteRowId);
  const activeRowQuery = activeRow
    ? activeRow.vehicleNumber || activeRow.serialNumber || activeRow.deviceName
    : '';
  const rowSuggestions = React.useMemo(() => {
    if (!activeAutocompleteRowId || activeRowQuery.trim().length < 2) return [];
    return searchKawardhaDevices(activeRowQuery, 7, kawardhaDevices);
  }, [activeAutocompleteRowId, activeRowQuery, kawardhaDevices]);

  // Kawardha browser modal results
  const drawerResults = React.useMemo(() => {
    const q = kawardhaSearchQuery.trim();
    if (!q) return searchKawardhaDevices('CG09', 25, kawardhaDevices);
    return searchKawardhaDevices(q, 30, kawardhaDevices);
  }, [kawardhaSearchQuery, kawardhaDevices]);

  const applyKawardhaMatchToRow = (rowId: string, device: KawardhaDeviceRecord) => {
    setRows((prev) =>
      prev.map((r) =>
        r.id === rowId
          ? {
              ...r,
              vehicleNumber: device.vehicleNumber,
              serialNumber: device.trackingCode,
              deviceName: device.deviceName,
            }
          : r
      )
    );
    setActiveAutocompleteRowId(null);
    setAutocompleteHighlightIdx(0);
    setFormError(null);
  };

  const addKawardhaDeviceAsRow = (device: KawardhaDeviceRecord) => {
    const newRow: VehicleRow = {
      id: createUuid(),
      vehicleNumber: device.vehicleNumber,
      serialNumber: device.trackingCode,
      deviceName: device.deviceName,
    };
    setRows((prev) => {
      const nonBlank = prev.filter(
        (r) => r.vehicleNumber.trim() || r.serialNumber.trim() || r.deviceName.trim()
      );
      return [...nonBlank, newRow];
    });
    setFormError(null);
  };

  // Live duplicate tracking: logged earlier today OR duplicated inside current form
  const loggedTodaySet = React.useMemo(() => buildTodayVehicleSet(submissions), [submissions]);

  const inFormCounts = React.useMemo(() => {
    const map = new Map<string, number>();
    for (const r of rows) {
      const norm = normalizeVehicleNumber(r.vehicleNumber);
      if (!norm) continue;
      map.set(norm, (map.get(norm) ?? 0) + 1);
    }
    return map;
  }, [rows]);

  const ratePerVehicle =
    category === 'rice_miller' ? settings.riceMillerRate : settings.truckOwnerRate;

  const populatedRows = rows.filter(
    (r) => r.vehicleNumber.trim() || r.serialNumber.trim() || r.deviceName.trim()
  );
  const effectiveCount = Math.max(populatedRows.length, 0);
  const totalAmount = effectiveCount * ratePerVehicle;
  const assignedBatch = assignBatchWindow(category, new Date());

  const updateRow = (id: string, patch: Partial<VehicleRow>) => {
    setRows((prev) => prev.map((r) => (r.id === id ? { ...r, ...patch } : r)));
    setFormError(null);
  };

  const appendRowAndFocus = () => {
    const nextRow = createEmptyRow();
    pendingFocusRowId.current = nextRow.id;
    setRows((prev) => [...prev, nextRow]);
  };

  const removeRow = (id: string) => {
    setRows((prev) => {
      if (prev.length === 1) {
        return [createEmptyRow()];
      }
      return prev.filter((r) => r.id !== id);
    });
  };

  const handlePasteApply = () => {
    const parsed = parsePastedVehicleRows(pasteText);
    if (parsed.length === 0) {
      setPasteOpen(false);
      return;
    }
    const newRows: VehicleRow[] = parsed.map((p) => ({
      id: createUuid(),
      vehicleNumber: p.vehicleNumber,
      serialNumber: p.serialNumber,
      deviceName: p.deviceName,
    }));

    setRows((prev) => {
      const nonBlank = prev.filter(
        (r) => r.vehicleNumber.trim() || r.serialNumber.trim() || r.deviceName.trim()
      );
      return [...nonBlank, ...newRows];
    });
    setPasteText('');
    setPasteOpen(false);
    setFormError(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setLastSavedTruckSub(null);

    const cleanWa = normalizeWhatsappNumber(whatsappNumber);
    if (!isValidWhatsappNumber(cleanWa)) {
      setFormError('Enter a valid 10-digit Indian mobile number');
      return;
    }

    if (category === 'truck_owner' && !customerName.trim()) {
      setFormError('Enter Truck Owner / Driver Name (stored internally only)');
      return;
    }

    if (category === 'rice_miller') {
      if (!millName.trim()) {
        setFormError('Enter the Rice Mill name or pick a saved mill');
        return;
      }
      if (!millerId.trim()) {
        setFormError('Enter the Miller ID (printed on the letterhead)');
        return;
      }
    }

    const cleanVehicles = rows
      .map((r) => ({
        ...r,
        vehicleNumber: normalizeVehicleNumber(r.vehicleNumber),
        serialNumber: r.serialNumber.trim(),
        deviceName: r.deviceName.trim(),
      }))
      .filter((r) => r.vehicleNumber || r.serialNumber || r.deviceName);

    if (cleanVehicles.length === 0) {
      setFormError('Add at least one vehicle row with a vehicle number and tracking code');
      return;
    }

    const incompleteRow = cleanVehicles.findIndex(
      (v) => !v.vehicleNumber || !v.serialNumber || !v.deviceName
    );
    if (incompleteRow >= 0) {
      setFormError(
        `Row ${incompleteRow + 1} is incomplete. Vehicle Number, Serial Code, and Device Name are required.`
      );
      return;
    }

    const now = new Date();
    let activeMillProfile: MillProfile | undefined;

    setSaving(true);
    try {
      if (category === 'rice_miller') {
        const existing = mills.find((m) => m.id === selectedMillId);
        activeMillProfile = {
          id: existing?.id ?? createUuid(),
          millName: millName.trim(),
          millerId: millerId.trim().toUpperCase(),
          letterheadImageDataUrl: millLetterheadUrl || DEFAULT_RICE_MILL_LETTERHEAD,
          ...(millFooterUrl ? { letterheadFooterDataUrl: millFooterUrl } : {}),
          letterheadMode: millLetterheadMode,
          topMarginMm: millTopMarginMm,
          letterheadHasSignature: millHasSignature,
          defaultContactName: existing?.defaultContactName ?? '',
          defaultWhatsapp: cleanWa,
          createdAt: existing?.createdAt ?? now.toISOString(),
        };
        await onCreateMillProfile(activeMillProfile);
      }

      const submission: Submission = {
        id: createUuid(),
        category,
        customerName:
          category === 'rice_miller' ? millName.trim() : customerName.trim(),
        whatsappNumber: cleanWa,
        millProfileId: activeMillProfile ? activeMillProfile.id : null,
        ...(activeMillProfile ? { millNameSnapshot: activeMillProfile.millName } : {}),
        millerId:
          category === 'rice_miller'
            ? millerId.trim().toUpperCase()
            : settings.truckOwnerDefaultIdLabel,
        ratePerVehicle,
        totalAmount: cleanVehicles.length * ratePerVehicle,
        batchWindow: assignBatchWindow(category, now),
        status: 'pending',
        createdAt: now.toISOString(),
        vehicles: cleanVehicles,
      };

      await onSaveSubmission(submission);

      setRows([createEmptyRow()]);

      if (category === 'rice_miller') {
        onOpenPrintPreview(submission, activeMillProfile);
      } else {
        setCustomerName('');
        setWhatsappNumber('');
        setLastSavedTruckSub(submission);
      }
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : 'Failed to save entry. Check connection and try again.'
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-5">
      {/* Top Category Switch & Status Banner */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          role="radiogroup"
          aria-label="Dispatch Category"
          className="inline-flex items-center rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-sunken)] p-1"
        >
          <SegmentedOptionButton
            active={category === 'rice_miller'}
            onClick={() => {
              setCategory('rice_miller');
              setFormError(null);
              setLastSavedTruckSub(null);
            }}
          >
            <Building2 className="w-4 h-4" strokeWidth={1.75} />
            Rice Miller
          </SegmentedOptionButton>
          <SegmentedOptionButton
            active={category === 'truck_owner'}
            onClick={() => {
              setCategory('truck_owner');
              setFormError(null);
              setLastSavedTruckSub(null);
            }}
          >
            <Truck className="w-4 h-4" strokeWidth={1.75} />
            Truck Owner
          </SegmentedOptionButton>
        </div>

        <div className="flex items-center gap-2 text-[12px] text-[var(--text-secondary)]">
          <Badge variant={category === 'rice_miller' ? 'active' : 'pending'} mono>
            {formatBatchWindowLabel(assignedBatch)}
          </Badge>
          <span className="font-mono-tabular text-[var(--text-muted)]">
            Fee: {formatCurrencyINR(ratePerVehicle)} / vehicle
          </span>
        </div>
      </div>

      {/* Confirmation Banner after saving a Truck Owner entry */}
      {lastSavedTruckSub && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-[8px] border border-[var(--status-active-border)] bg-[var(--status-active-bg)] px-4 py-2 text-[13px]">
          <div className="flex items-center gap-2 text-[var(--status-active)] font-medium">
            <CheckCircle2 className="w-4 h-4 shrink-0" strokeWidth={1.75} />
            <span>
              Queued {lastSavedTruckSub.vehicles.length} vehicle
              {lastSavedTruckSub.vehicles.length === 1 ? '' : 's'} into{' '}
              {formatBatchWindowLabel(lastSavedTruckSub.batchWindow)}
            </span>
          </div>
          <Button
            size="sm"
            variant="secondary"
            className="h-7 text-[12px]"
            onClick={() =>
              onGoToBatch(
                lastSavedTruckSub.batchWindow === 'batch_2_6pm' ? 'batch_2_6pm' : 'batch_1_2pm'
              )
            }
          >
            Open Batch Sheet
          </Button>
        </div>
      )}

      {/* Rice Miller Header OR Truck Owner Header */}
      {category === 'rice_miller' ? (
        <section className="rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[var(--border-hairline)]">
            <div className="text-[13px] font-medium text-[var(--text-primary)]">
              Rice Mill Details & Letterhead
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {mills.length > 0 && (
                <PopoverPrimitive.Root open={millMenuOpen} onOpenChange={setMillMenuOpen}>
                  <PopoverPrimitive.Trigger asChild>
                    <Button size="sm" variant="secondary" className="h-8">
                      <Search className="w-3.5 h-3.5" strokeWidth={1.75} />
                      Pick Saved Mill ({mills.length})
                      <ChevronDown className="w-3.5 h-3.5 text-[var(--text-muted)]" strokeWidth={1.75} />
                    </Button>
                  </PopoverPrimitive.Trigger>
                  <PopoverPrimitive.Portal>
                    <PopoverPrimitive.Content
                      align="end"
                      sideOffset={4}
                      className="z-50 w-[300px] rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-2 shadow-[0_4px_16px_rgba(0,0,0,0.1)]"
                    >
                      <div className="relative mb-2">
                        <Search
                          className="w-3.5 h-3.5 text-[var(--text-muted)] absolute left-2.5 top-1/2 -translate-y-1/2"
                          strokeWidth={1.75}
                        />
                        <Input
                          value={millSearch}
                          onChange={(e) => setMillSearch(e.target.value)}
                          placeholder="Search mill or Miller ID"
                          className="h-8 pl-8 text-[13px]"
                          autoFocus
                        />
                      </div>
                      <div className="max-h-56 overflow-y-auto space-y-0.5">
                        {filteredMills.length === 0 ? (
                          <div className="px-2 py-4 text-center text-[13px] text-[var(--text-muted)]">
                            No matching mill
                          </div>
                        ) : (
                          filteredMills.map((m) => (
                            <button
                              key={m.id}
                              type="button"
                              onClick={() => handleSelectSavedMill(m)}
                              className={cn(
                                'w-full flex items-center justify-between gap-2 rounded-[6px] px-2.5 py-2 text-left text-[13px] cursor-pointer transition-colors',
                                m.id === selectedMillId
                                  ? 'bg-[var(--bg-raised)] text-[var(--text-primary)] font-medium'
                                  : 'text-[var(--text-secondary)] hover:bg-[var(--bg-raised)] hover:text-[var(--text-primary)]'
                              )}
                            >
                              <span className="truncate">{m.millName}</span>
                              <span className="font-mono-tabular text-[12px] text-[var(--text-muted)] shrink-0">
                                {m.millerId}
                              </span>
                            </button>
                          ))
                        )}
                      </div>
                    </PopoverPrimitive.Content>
                  </PopoverPrimitive.Portal>
                </PopoverPrimitive.Root>
              )}

              {selectedMillId && (
                <Button size="sm" variant="ghost" className="h-8" onClick={handleResetToNewMill}>
                  <Plus className="w-3.5 h-3.5" strokeWidth={1.75} />
                  New Mill
                </Button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
            <div className="md:col-span-5">
              <FieldLabel htmlFor="mill-name-inline">Mill Name</FieldLabel>
              <Input
                id="mill-name-inline"
                value={millName}
                onChange={(e) => {
                  setMillName(e.target.value);
                  setFormError(null);
                }}
                placeholder="Maa Ambey Rice Mill"
              />
            </div>

            <div className="md:col-span-3">
              <FieldLabel htmlFor="miller-id-inline" hint="Printed on slip">
                Miller ID
              </FieldLabel>
              <Input
                id="miller-id-inline"
                mono
                value={millerId}
                onChange={(e) => {
                  setMillerId(e.target.value.toUpperCase());
                  setFormError(null);
                }}
                placeholder="MA572067"
              />
            </div>

            <div className="md:col-span-4">
              <FieldLabel htmlFor="whatsapp-input" hint="10-digit counter record">
                Mobile / WhatsApp Number
              </FieldLabel>
              <div className="relative">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-[13px] font-mono-tabular text-[var(--text-muted)]">
                  +91
                </span>
                <Input
                  id="whatsapp-input"
                  mono
                  inputMode="numeric"
                  value={whatsappNumber}
                  onChange={(e) => {
                    setWhatsappNumber(normalizeWhatsappNumber(e.target.value));
                    setFormError(null);
                  }}
                  placeholder="9713117797"
                  className="pl-11"
                />
              </div>
            </div>
          </div>

          {/* Inline Mill Letterhead Upload Strip */}
          <div className="rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-raised)] p-3 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="h-12 w-20 rounded-[6px] border border-[var(--border-hairline)] bg-white p-1 shrink-0 flex items-center justify-center overflow-hidden">
                <img
                  src={millLetterheadUrl}
                  alt="Mill letterhead preview"
                  className="max-h-full max-w-full object-contain"
                />
              </div>
              <div className="min-w-0">
                <div className="text-[13px] font-medium text-[var(--text-primary)]">
                  {millLetterheadUrl === DEFAULT_RICE_MILL_LETTERHEAD
                    ? 'Default Reference Letterhead'
                    : 'Custom Mill Letterhead Uploaded'}
                </div>
                <div className="text-[12px] text-[var(--text-muted)] flex flex-wrap items-center gap-x-3 gap-y-1 mt-0.5">
                  <span>{millLetterheadMode === 'full_page' ? 'Full-Page A4' : 'Header Banner'}</span>
                  <span>Seal &amp; sign already on letterhead</span>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {millLetterheadMode === 'full_page' && (
                <div className="flex items-center gap-1.5 mr-1">
                  <label
                    htmlFor="inline-top-mm"
                    className="text-[12px] text-[var(--text-secondary)]"
                  >
                    Top mm
                  </label>
                  <Input
                    id="inline-top-mm"
                    type="number"
                    mono
                    min={20}
                    max={130}
                    value={millTopMarginMm}
                    onChange={(e) => setMillTopMarginMm(Number(e.target.value) || 62)}
                    className="w-16 h-8 text-[12px]"
                  />
                </div>
              )}

              <label className="inline-flex items-center gap-1.5 h-8 px-3 rounded-[6px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[13px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-page)] cursor-pointer">
                <Upload className="w-3.5 h-3.5" strokeWidth={1.75} />
                Upload Mill Letterhead
                <input
                  type="file"
                  accept="image/*"
                  className="sr-only"
                  onChange={handleMillLetterheadUpload}
                />
              </label>

              {millLetterheadUrl !== DEFAULT_RICE_MILL_LETTERHEAD && (
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => {
                    setMillLetterheadUrl(DEFAULT_RICE_MILL_LETTERHEAD);
                    setMillFooterUrl(undefined);
                    setMillLetterheadMode('full_page');
                    setMillTopMarginMm(74);
                  }}
                >
                  <RotateCcw className="w-3.5 h-3.5" strokeWidth={1.75} />
                  Reset
                </Button>
              )}
            </div>
          </div>
        </section>
      ) : (
        <section className="rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
            <div className="md:col-span-6">
              <FieldLabel
                htmlFor="customer-name-input"
                hint={
                  <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--status-pending)]">
                    <Lock className="w-3 h-3" strokeWidth={1.75} />
                    Internal only — hidden on letterhead
                  </span>
                }
              >
                Truck Owner / Driver Name
              </FieldLabel>
              <Input
                id="customer-name-input"
                value={customerName}
                onChange={(e) => {
                  setCustomerName(e.target.value);
                  setFormError(null);
                }}
                placeholder="Truck owner or driver name"
              />
            </div>

            <div className="md:col-span-6">
              <FieldLabel htmlFor="whatsapp-input" hint="10-digit counter record">
                Mobile / WhatsApp Number
              </FieldLabel>
              <div className="relative">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-[13px] font-mono-tabular text-[var(--text-muted)]">
                  +91
                </span>
                <Input
                  id="whatsapp-input"
                  mono
                  inputMode="numeric"
                  value={whatsappNumber}
                  onChange={(e) => {
                    setWhatsappNumber(normalizeWhatsappNumber(e.target.value));
                    setFormError(null);
                  }}
                  placeholder="9329633101"
                  className="pl-11"
                />
              </div>
            </div>
          </div>
        </section>
      )}

      {/* Multi-Vehicle Grid with Kawardha GPS Autocomplete */}
      <section className="rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] overflow-visible">
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 border-b border-[var(--border-hairline)] bg-[var(--bg-raised)] rounded-t-[10px]">
          <div className="flex flex-wrap items-center gap-2.5">
            <h2 className="text-[14px] font-semibold text-[var(--text-primary)]">
              Vehicles in This Visit
            </h2>
            <Badge variant="neutral" mono>
              <Database className="w-3 h-3" strokeWidth={1.75} />
              {KAWARDHA_DEVICE_COUNT} Kawardha GPS
            </Badge>
            <span className="text-[12px] text-[var(--text-muted)] hidden lg:inline">
              Type vehicle or IMEI to auto-fill from Kawardha sheet · Press{' '}
              <kbd className="rounded border border-[var(--border-strong)] bg-[var(--bg-surface)] px-1.5 py-0.5 font-mono-tabular text-[11px]">
                Enter
              </kbd>{' '}
              in Device Name for next row
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" variant="secondary" onClick={() => setKawardhaDrawerOpen(true)}>
              <Search className="w-3.5 h-3.5" strokeWidth={1.75} />
              Lookup Kawardha
            </Button>
            <Button size="sm" variant="secondary" onClick={() => setPasteOpen(true)}>
              <ClipboardPaste className="w-3.5 h-3.5" strokeWidth={1.75} />
              Paste Rows
            </Button>
            <Button size="sm" variant="secondary" onClick={appendRowAndFocus}>
              <Plus className="w-3.5 h-3.5" strokeWidth={1.75} />
              Add Vehicle
            </Button>
          </div>
        </div>

        <div className="divide-y divide-[var(--border-hairline)]">
          <div className="hidden md:grid md:grid-cols-[44px_minmax(0,1.2fr)_minmax(0,1.5fr)_minmax(0,1.1fr)_44px] gap-2 px-4 py-2 text-[12px] font-medium text-[var(--text-muted)] bg-[var(--bg-sunken)]">
            <div className="text-center">#</div>
            <div>Vehicle Number (Kawardha Auto-Fill)</div>
            <div>Serial / Tracking Code (IMEI)</div>
            <div>Device Name / Model</div>
            <div className="text-center">Del</div>
          </div>

          {rows.map((row, index) => {
            const normVeh = normalizeVehicleNumber(row.vehicleNumber);
            const isLoggedToday = Boolean(normVeh && loggedTodaySet.has(normVeh));
            const isDupInForm = Boolean(normVeh && (inFormCounts.get(normVeh) ?? 0) > 1);
            const hasDuplicate = isLoggedToday || isDupInForm;
            const showSuggestions =
              activeAutocompleteRowId === row.id && rowSuggestions.length > 0;

            return (
              <div
                key={row.id}
                className={cn(
                  'relative px-4 py-2 grid grid-cols-1 md:grid-cols-[44px_minmax(0,1.2fr)_minmax(0,1.5fr)_minmax(0,1.1fr)_44px] gap-2 items-start md:items-center transition-colors',
                  hasDuplicate && 'bg-[var(--status-pending-bg)]'
                )}
              >
                <div className="flex items-center justify-between md:justify-center">
                  <span className="font-mono-tabular text-[13px] font-medium text-[var(--text-muted)]">
                    <span className="md:hidden">Vehicle #</span>
                    {index + 1}
                  </span>
                  <button
                    type="button"
                    aria-label={`Remove row ${index + 1}`}
                    onClick={() => removeRow(row.id)}
                    className="md:hidden h-8 w-8 inline-flex items-center justify-center rounded-[6px] text-[var(--text-muted)] hover:text-[var(--status-danger)] hover:bg-[var(--status-danger-bg)] cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" strokeWidth={1.75} />
                  </button>
                </div>

                {/* Vehicle Number + Kawardha Autocomplete */}
                <div className="relative">
                  <label className="md:hidden block text-[11px] font-medium text-[var(--text-muted)] mb-1">
                    Vehicle Number
                  </label>
                  <Input
                    ref={(el) => {
                      vehicleInputRefs.current[row.id] = el;
                    }}
                    mono
                    value={row.vehicleNumber}
                    onFocus={() => {
                      setActiveAutocompleteRowId(row.id);
                      setAutocompleteHighlightIdx(0);
                    }}
                    onBlur={() => {
                      setTimeout(() => {
                        setActiveAutocompleteRowId((curr) => (curr === row.id ? null : curr));
                      }, 160);
                    }}
                    onChange={(e) => {
                      updateRow(row.id, { vehicleNumber: normalizeVehicleNumber(e.target.value) });
                      setActiveAutocompleteRowId(row.id);
                      setAutocompleteHighlightIdx(0);
                    }}
                    onKeyDown={(e) => {
                      if (!showSuggestions) return;
                      if (e.key === 'ArrowDown') {
                        e.preventDefault();
                        setAutocompleteHighlightIdx((i) =>
                          Math.min(i + 1, rowSuggestions.length - 1)
                        );
                      } else if (e.key === 'ArrowUp') {
                        e.preventDefault();
                        setAutocompleteHighlightIdx((i) => Math.max(i - 1, 0));
                      } else if (e.key === 'Enter') {
                        e.preventDefault();
                        const chosen = rowSuggestions[autocompleteHighlightIdx];
                        if (chosen) applyKawardhaMatchToRow(row.id, chosen);
                      } else if (e.key === 'Escape') {
                        setActiveAutocompleteRowId(null);
                      }
                    }}
                    placeholder="CG09JD1266"
                    className="h-9"
                    autoComplete="off"
                  />

                  {showSuggestions && (
                    <div className="absolute left-0 top-[calc(100%+4px)] z-40 w-full min-w-[300px] sm:min-w-[420px] rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg-surface)] p-1 shadow-[0_6px_20px_rgba(0,0,0,0.14)]">
                      <div className="px-2 py-1 text-[11px] font-medium text-[var(--text-muted)] border-b border-[var(--border-hairline)]">
                        Kawardha GPS Matches (Enter or click to fill)
                      </div>
                      <div className="max-h-56 overflow-y-auto py-0.5">
                        {rowSuggestions.map((match, mIdx) => (
                          <button
                            key={`${match.id}-${match.trackingCode}`}
                            type="button"
                            onMouseDown={(e) => {
                              e.preventDefault();
                              applyKawardhaMatchToRow(row.id, match);
                            }}
                            className={cn(
                              'w-full flex items-center justify-between gap-2 rounded-[6px] px-2.5 py-2 text-left text-[12px] cursor-pointer',
                              mIdx === autocompleteHighlightIdx
                                ? 'bg-[var(--bg-raised)] text-[var(--text-primary)]'
                                : 'text-[var(--text-secondary)] hover:bg-[var(--bg-raised)]'
                            )}
                          >
                            <div className="min-w-0">
                              <div className="flex items-center gap-2">
                                <span className="font-mono-tabular font-semibold text-[var(--text-primary)]">
                                  {match.vehicleNumber}
                                </span>
                                <span className="font-mono-tabular text-[var(--text-secondary)]">
                                  {match.deviceName}
                                </span>
                              </div>
                              <div className="font-mono-tabular text-[11px] text-[var(--text-muted)] truncate">
                                IMEI: {match.trackingCode}
                              </div>
                            </div>
                            <div className="text-right shrink-0">
                              <div className="text-[11px] text-[var(--text-muted)]">
                                {match.deviceType}
                              </div>
                              {match.expiryDate && (
                                <div className="font-mono-tabular text-[11px] text-[var(--text-muted)]">
                                  Exp {match.expiryDate.split(' ')[0]}
                                </div>
                              )}
                            </div>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {hasDuplicate && (
                    <div className="mt-1 inline-flex items-center gap-1 text-[11px] font-medium text-[var(--status-pending)]">
                      <AlertTriangle className="w-3 h-3 shrink-0" strokeWidth={1.75} />
                      {isDupInForm
                        ? 'Duplicate inside this form'
                        : 'Already logged earlier today'}
                    </div>
                  )}
                </div>

                <div>
                  <label className="md:hidden block text-[11px] font-medium text-[var(--text-muted)] mb-1">
                    Serial / Tracking Code (IMEI)
                  </label>
                  <Input
                    mono
                    value={row.serialNumber}
                    onChange={(e) => {
                      updateRow(row.id, { serialNumber: e.target.value });
                      setActiveAutocompleteRowId(row.id);
                    }}
                    onFocus={() => setActiveAutocompleteRowId(row.id)}
                    onBlur={() => {
                      setTimeout(() => {
                        setActiveAutocompleteRowId((curr) => (curr === row.id ? null : curr));
                      }, 160);
                    }}
                    placeholder="863221046095509"
                    className="h-9"
                  />
                </div>

                <div>
                  <label className="md:hidden block text-[11px] font-medium text-[var(--text-muted)] mb-1">
                    Device Name / Model
                  </label>
                  <Input
                    mono
                    value={row.deviceName}
                    onChange={(e) => updateRow(row.id, { deviceName: e.target.value })}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        if (index === rows.length - 1) {
                          appendRowAndFocus();
                        } else {
                          const nextId = rows[index + 1]?.id;
                          if (nextId) vehicleInputRefs.current[nextId]?.focus();
                        }
                      }
                    }}
                    placeholder="T56044NAVS4R"
                    className="h-9"
                  />
                </div>

                <div className="hidden md:flex justify-center">
                  <button
                    type="button"
                    aria-label={`Remove row ${index + 1}`}
                    onClick={() => removeRow(row.id)}
                    className="h-8 w-8 inline-flex items-center justify-center rounded-[6px] text-[var(--text-muted)] hover:text-[var(--status-danger)] hover:bg-[var(--status-danger-bg)] cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" strokeWidth={1.75} />
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        {/* Validation Error */}
        {formError && (
          <div className="mx-4 my-3 rounded-[6px] border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] px-3 py-2 text-[13px] text-[var(--status-danger)]">
            {formError}
          </div>
        )}

        {/* Live Summary Strip & Primary Action */}
        <div className="flex flex-wrap items-center justify-between gap-4 border-t border-[var(--border-hairline)] bg-[var(--bg-raised)] px-4 py-3 rounded-b-[10px]">
          <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-[13px]">
            <div>
              <span className="text-[var(--text-muted)] mr-1.5">Vehicles</span>
              <span className="font-mono-tabular font-semibold text-[var(--text-primary)]">
                {effectiveCount}
              </span>
            </div>
            <div>
              <span className="text-[var(--text-muted)] mr-1.5">Rate</span>
              <span className="font-mono-tabular font-medium text-[var(--text-primary)]">
                {formatCurrencyINR(ratePerVehicle)}
              </span>
            </div>
            <div>
              <span className="text-[var(--text-muted)] mr-1.5">Total Amount</span>
              <span className="font-mono-tabular text-[15px] font-semibold text-[var(--text-primary)]">
                {formatCurrencyINR(totalAmount)}
              </span>
            </div>
            <div>
              <span className="text-[var(--text-muted)] mr-1.5">Queue</span>
              <span className="font-medium text-[var(--text-secondary)]">
                {formatBatchWindowLabel(assignedBatch)}
              </span>
            </div>
          </div>

          <Button type="submit" variant="primary" className="w-full sm:w-auto" disabled={saving}>
            {category === 'rice_miller' ? (
              <>
                <Printer className="w-4 h-4" strokeWidth={1.75} />
                {saving ? 'Saving...' : 'Save & Prepare Letterhead for Provider'}
              </>
            ) : (
              <>
                <CheckCircle2 className="w-4 h-4" strokeWidth={1.75} />
                {saving
                  ? 'Saving...'
                  : `Save to ${assignedBatch === 'batch_1_2pm' ? 'Batch 1 (2 PM)' : 'Batch 2 (6 PM)'}`}
              </>
            )}
          </Button>
        </div>
      </section>

      {/* Kawardha Device Lookup Modal */}
      <Modal
        open={kawardhaDrawerOpen}
        onOpenChange={setKawardhaDrawerOpen}
        title="Kawardha GPS Device Lookup"
        description={`Search ${KAWARDHA_DEVICE_COUNT} Kawardha GPS units from DeviceDataList.xlsx`}
        maxWidthClass="max-w-2xl"
      >
        <div className="space-y-3">
          <div className="relative">
            <Search
              className="w-4 h-4 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2"
              strokeWidth={1.75}
            />
            <Input
              value={kawardhaSearchQuery}
              onChange={(e) => setKawardhaSearchQuery(e.target.value)}
              placeholder="Type vehicle number (e.g. CG09JD1266), IMEI, or device name"
              className="pl-9"
              autoFocus
            />
          </div>

          <div className="rounded-[8px] border border-[var(--border-hairline)] divide-y divide-[var(--border-hairline)] max-h-80 overflow-y-auto">
            {drawerResults.length === 0 ? (
              <div className="py-8 text-center text-[13px] text-[var(--text-muted)]">
                No matching Kawardha GPS device found
              </div>
            ) : (
              drawerResults.map((rec) => (
                <div
                  key={`${rec.id}-${rec.trackingCode}`}
                  className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 hover:bg-[var(--bg-raised)] text-[13px]"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono-tabular font-semibold text-[var(--text-primary)]">
                        {rec.vehicleNumber}
                      </span>
                      <span className="font-mono-tabular text-[var(--text-secondary)]">
                        {rec.deviceName}
                      </span>
                      <Badge variant="neutral">{rec.deviceType}</Badge>
                    </div>
                    <div className="text-[12px] font-mono-tabular text-[var(--text-muted)] mt-0.5">
                      IMEI: {rec.trackingCode} · Exp: {rec.expiryDate || '-'}
                    </div>
                  </div>
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => {
                      addKawardhaDeviceAsRow(rec);
                      setKawardhaDrawerOpen(false);
                    }}
                  >
                    <Plus className="w-3.5 h-3.5" strokeWidth={1.75} />
                    Add
                  </Button>
                </div>
              ))
            )}
          </div>
        </div>
      </Modal>

      {/* Paste Rows Helper Modal */}
      <Modal
        open={pasteOpen}
        onOpenChange={setPasteOpen}
        title="Paste Multiple Vehicle Rows"
        description="Paste lines from WhatsApp or Excel: Vehicle Number, Serial Code, Device Name (tab or comma separated)"
        maxWidthClass="max-w-lg"
      >
        <div className="space-y-3">
          <Textarea
            rows={7}
            value={pasteText}
            onChange={(e) => setPasteText(e.target.value)}
            placeholder={`CG09JD1266, 863221046095509, T56044NAVS4R\nCG09JU5668\t864356062397345\tB0614NAVS4NOTR`}
            className="font-mono-tabular text-[13px]"
            autoFocus
          />
          <div className="flex items-center justify-between text-[12px] text-[var(--text-muted)]">
            <span>
              Detected:{' '}
              <strong className="font-mono-tabular text-[var(--text-primary)]">
                {parsePastedVehicleRows(pasteText).length}
              </strong>{' '}
              row(s)
            </span>
            <div className="flex items-center gap-2">
              <Button variant="ghost" size="sm" onClick={() => setPasteOpen(false)}>
                Cancel
              </Button>
              <Button variant="primary" size="sm" onClick={handlePasteApply}>
                Append Rows
              </Button>
            </div>
          </div>
        </div>
      </Modal>
    </form>
  );
}
