import * as React from 'react';
import {
  FilePlus2,
  Layers,
  History,
  Settings,
  Sun,
  Moon,
  Database,
  LogOut,
  Lock,
  X,
  Download,
  Puzzle,
  Check,
} from 'lucide-react';
import { Button, FieldLabel, Input, Modal } from '@/components/ui/primitives';
import { QuickEntryWorkspace } from '@/components/QuickEntryWorkspace';
import { MillProfileModal } from '@/components/MillProfileModal';
import { PrintPreviewModal } from '@/components/PrintPreviewModal';
import { PrintLetterheadSheet, type PrintLetterheadProps } from '@/components/PrintLetterheadSheet';
import type {
  DispatchDataStore,
  FlattenedBatchRow,
  KawardhaDeviceRecord,
  MillProfile,
  PaymentStatus,
  PortalSettings,
  Submission,
  SubmissionStatus,
} from '@/types/dispatch';
import {
  buildDemoSeedData,
  DEFAULT_RICE_MILL_LETTERHEAD,
  DEFAULT_SETTINGS,
  exportBackupPayload,
  isDemoMillRecord,
  isDemoSubmissionRecord,
  localDispatchStore,
  restoreBackupPayload,
} from '@/services/storageService';
import {
  createFirestoreDispatchStore,
  getFirebaseAuthState,
  getIntouchCredentialsFromFirestore,
  isFirebaseConfigured,
  saveIntouchCredentialsToFirestore,
  signInFirebaseCounter,
  signOutFirebaseCounter,
  type IntouchCloudCredentials,
} from '@/services/firebaseStore';
import {
  loadKawardhaBaseDevices,
  mergeKawardhaDevices,
} from '@/services/kawardhaLookup';
import { cn, formatBatchWindowLabel } from '@/lib/utils';

const BatchQueueView = React.lazy(() =>
  import('@/components/BatchQueueView').then((m) => ({ default: m.BatchQueueView }))
);
const MasterLogView = React.lazy(() =>
  import('@/components/MasterLogView').then((m) => ({ default: m.MasterLogView }))
);
const MillProfilesAndSettingsView = React.lazy(() =>
  import('@/components/MillProfilesAndSettingsView').then((m) => ({
    default: m.MillProfilesAndSettingsView,
  }))
);

type TabKey = 'entry' | 'batches' | 'log' | 'settings';

interface ActivePrintJob {
  title: string;
  subtitle: string;
  sheetProps: PrintLetterheadProps;
  totalAmount?: number;
  submissionId?: string;
  isAlreadySent?: boolean;
}

export function App() {
  const firebaseEnabled = isFirebaseConfigured();
  const [authReady, setAuthReady] = React.useState(!firebaseEnabled);
  const [authUserEmail, setAuthUserEmail] = React.useState<string | null>(null);
  const [loginEmail, setLoginEmail] = React.useState('');
  const [loginPassword, setLoginPassword] = React.useState('');
  const [loginError, setLoginError] = React.useState<string | null>(null);
  const [loggingIn, setLoggingIn] = React.useState(false);

  const activeStore = React.useMemo<DispatchDataStore>(() => {
    if (firebaseEnabled && authUserEmail) {
      return createFirestoreDispatchStore();
    }
    return localDispatchStore;
  }, [firebaseEnabled, authUserEmail]);

  const [activeTab, setActiveTab] = React.useState<TabKey>('entry');
  const [darkMode, setDarkMode] = React.useState<boolean>(() => {
    try {
      return localStorage.getItem('gps_portal_theme') === 'dark';
    } catch {
      return false;
    }
  });

  const [mills, setMills] = React.useState<MillProfile[]>([]);
  const [submissions, setSubmissions] = React.useState<Submission[]>([]);
  const [baseKawardhaDevices, setBaseKawardhaDevices] = React.useState<KawardhaDeviceRecord[]>([]);
  const [customDevices, setCustomDevices] = React.useState<KawardhaDeviceRecord[]>([]);
  const [settings, setSettings] = React.useState<PortalSettings>(DEFAULT_SETTINGS);
  const [intouchCreds, setIntouchCreds] = React.useState<IntouchCloudCredentials | null>(null);
  const [extensionModalOpen, setExtensionModalOpen] = React.useState(false);
  const [loaded, setLoaded] = React.useState(false);
  const extensionDownloadUrl = `${import.meta.env.BASE_URL}Markfed-GPS-Extension.zip`;

  const mergedKawardhaDevices = React.useMemo(
    () => mergeKawardhaDevices(baseKawardhaDevices, customDevices),
    [baseKawardhaDevices, customDevices]
  );

  const [selectedBatchWindow, setSelectedBatchWindow] = React.useState<
    'batch_1_2pm' | 'batch_2_6pm'
  >(() => (new Date().getHours() < 14 ? 'batch_1_2pm' : 'batch_2_6pm'));

  const [millModalOpen, setMillModalOpen] = React.useState(false);
  const [editingMill, setEditingMill] = React.useState<MillProfile | null>(null);

  const [printPreviewOpen, setPrintPreviewOpen] = React.useState(false);
  const [activePrintJob, setActivePrintJob] = React.useState<ActivePrintJob | null>(null);

  React.useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
    try {
      localStorage.setItem('gps_portal_theme', darkMode ? 'dark' : 'light');
    } catch {
      // ignore storage errors
    }
  }, [darkMode]);

  React.useEffect(() => {
    void loadKawardhaBaseDevices().then(setBaseKawardhaDevices);
  }, []);

  React.useEffect(() => {
    if (!firebaseEnabled) return;
    void getFirebaseAuthState().then((res) => {
      setAuthUserEmail(res.email);
      setAuthReady(true);
    });
  }, [firebaseEnabled]);

  const refreshAll = React.useCallback(async () => {
    if (firebaseEnabled && !authUserEmail) return;
    const [loadedMills, loadedSubs, loadedSettings, loadedCustomDevs, loadedIntouch] =
      await Promise.all([
        activeStore.listMillProfiles(),
        activeStore.listSubmissions(),
        activeStore.getSettings(),
        activeStore.listCustomDevices(),
        firebaseEnabled ? getIntouchCredentialsFromFirestore().catch(() => null) : Promise.resolve(null),
      ]);
    setMills(loadedMills);
    setSubmissions(loadedSubs);
    setSettings(loadedSettings);
    setCustomDevices(loadedCustomDevs);
    setIntouchCreds(loadedIntouch);
    setLoaded(true);
    if (firebaseEnabled && authUserEmail) {
      window.postMessage({ type: 'GPS_PORTAL_AUTH_CHANGED' }, window.location.origin);
    }
  }, [activeStore, firebaseEnabled, authUserEmail]);

  const handleSaveIntouchCreds = async (username: string, password: string) => {
    if (!firebaseEnabled) return;
    const saved = await saveIntouchCredentialsToFirestore(username, password);
    setIntouchCreds(saved);
    window.postMessage({ type: 'GPS_PORTAL_SYNC_INTOUCH' }, window.location.origin);
  };

  React.useEffect(() => {
    if (authReady && (!firebaseEnabled || authUserEmail)) {
      void refreshAll();
    }
  }, [authReady, firebaseEnabled, authUserEmail, refreshAll]);

  const handleFirebaseLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError(null);
    setLoggingIn(true);
    try {
      await signInFirebaseCounter(loginEmail.trim(), loginPassword);
      const state = await getFirebaseAuthState();
      setAuthUserEmail(state.email);
    } catch (err) {
      setLoginError(err instanceof Error ? err.message : 'Sign-in failed');
    } finally {
      setLoggingIn(false);
    }
  };

  const handleSaveMillProfile = async (profile: MillProfile) => {
    await activeStore.saveMillProfile(profile);
    setMills((prev) => {
      const exists = prev.some((m) => m.id === profile.id);
      return exists ? prev.map((m) => (m.id === profile.id ? profile : m)) : [profile, ...prev];
    });
  };

  const handleDeleteMillProfile = async (id: string) => {
    await activeStore.deleteMillProfile(id);
    setMills((prev) => prev.filter((m) => m.id !== id));
  };

  const handleSaveSubmission = async (
    submission: Submission,
    deviceUpdates: KawardhaDeviceRecord[]
  ) => {
    await activeStore.saveSubmission(submission);
    if (deviceUpdates.length > 0) {
      await activeStore.upsertDevices(deviceUpdates);
      setCustomDevices((prev) => [...deviceUpdates, ...prev]);
    }
    setSubmissions((prev) => {
      const exists = prev.some((s) => s.id === submission.id);
      return exists
        ? prev.map((s) => (s.id === submission.id ? submission : s))
        : [submission, ...prev];
    });
  };

  const handleUpdateSubmissionStatus = async (id: string, status: SubmissionStatus) => {
    await activeStore.updateSubmissionStatus(id, status);
    setSubmissions((prev) => prev.map((s) => (s.id === id ? { ...s, status } : s)));
  };

  const handleUpdateSubmissionPayment = async (id: string, paymentStatus: PaymentStatus) => {
    const existing = submissions.find((s) => s.id === id);
    const paidAt = paymentStatus === 'paid' ? new Date().toISOString() : undefined;
    if (existing) {
      const updated: Submission = {
        ...existing,
        paymentStatus,
        ...(paidAt ? { paidAt } : {}),
        vehicles: existing.vehicles.map((v) => ({ ...v, paymentStatus })),
      };
      await activeStore.saveSubmission(updated);
      setSubmissions((prev) => prev.map((s) => (s.id === id ? updated : s)));
      return;
    }
    await activeStore.updateSubmissionPayment(id, paymentStatus);
    setSubmissions((prev) =>
      prev.map((s) =>
        s.id === id ? { ...s, paymentStatus, ...(paidAt ? { paidAt } : {}) } : s
      )
    );
  };

  const handleUpdateVehiclePayment = async (
    submissionId: string,
    vehicleId: string,
    paymentStatus: PaymentStatus
  ) => {
    const existing = submissions.find((s) => s.id === submissionId);
    if (!existing) return;
    const basePay = existing.paymentStatus ?? 'unpaid';
    const nextVehicles = existing.vehicles.map((v) =>
      v.id === vehicleId ? { ...v, paymentStatus } : { ...v, paymentStatus: v.paymentStatus ?? basePay }
    );
    const allPaid = nextVehicles.every((v) => v.paymentStatus === 'paid');
    const updated: Submission = {
      ...existing,
      vehicles: nextVehicles,
      paymentStatus: allPaid ? 'paid' : 'unpaid',
      ...(allPaid && !existing.paidAt ? { paidAt: new Date().toISOString() } : {}),
    };
    await activeStore.saveSubmission(updated);
    setSubmissions((prev) => prev.map((s) => (s.id === submissionId ? updated : s)));
  };

  const handleMarkBatchSent = async (submissionIds: string[]) => {
    await activeStore.updateSubmissionsStatus(submissionIds, 'sent');
    const idSet = new Set(submissionIds);
    setSubmissions((prev) =>
      prev.map((s) => (idSet.has(s.id) ? { ...s, status: 'sent' } : s))
    );
  };

  const handleDeleteSubmission = async (id: string) => {
    await activeStore.deleteSubmission(id);
    setSubmissions((prev) => prev.filter((s) => s.id !== id));
  };

  const handleDeleteDuplicateSubmissions = async (ids: string[]) => {
    if (ids.length === 0) return;
    await Promise.all(ids.map((id) => activeStore.deleteSubmission(id)));
    const idSet = new Set(ids);
    setSubmissions((prev) => prev.filter((s) => !idSet.has(s.id)));
  };

  const handleSaveSettings = async (next: PortalSettings) => {
    await activeStore.saveSettings(next);
    setSettings(next);
  };

  const handleExportBackup = async () => {
    const json = await exportBackupPayload(activeStore);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `gps-portal-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportBackup = async (rawJson: string) => {
    const res = await restoreBackupPayload(activeStore, rawJson);
    await refreshAll();
    return res;
  };

  const handleLoadDemoData = async () => {
    const { mills: demoMills, submissions: demoSubs } = buildDemoSeedData();
    for (const m of demoMills) {
      await activeStore.saveMillProfile(m);
    }
    for (const s of demoSubs) {
      await activeStore.saveSubmission(s);
    }
    await refreshAll();
  };

  const hasDemoData = React.useMemo(
    () => mills.some(isDemoMillRecord) || submissions.some(isDemoSubmissionRecord),
    [mills, submissions]
  );

  const handleExitDemoData = async () => {
    const demoMills = mills.filter(isDemoMillRecord);
    const demoSubs = submissions.filter(isDemoSubmissionRecord);
    await Promise.all([
      ...demoMills.map((m) => activeStore.deleteMillProfile(m.id)),
      ...demoSubs.map((s) => activeStore.deleteSubmission(s.id)),
    ]);
    const demoMillIds = new Set(demoMills.map((m) => m.id));
    const demoSubIds = new Set(demoSubs.map((s) => s.id));
    setMills((prev) => prev.filter((m) => !demoMillIds.has(m.id)));
    setSubmissions((prev) => prev.filter((s) => !demoSubIds.has(s.id)));
  };

  const handleClearAllData = async () => {
    await activeStore.clearAll();
    await refreshAll();
  };

  const openSubmissionPrintPreview = (sub: Submission, overrideMill?: MillProfile) => {
    const mill =
      overrideMill ??
      (sub.millProfileId ? mills.find((m) => m.id === sub.millProfileId) : undefined);
    const isRiceMill = sub.category === 'rice_miller';

    const headerUrl = isRiceMill
      ? mill?.letterheadImageDataUrl ?? DEFAULT_RICE_MILL_LETTERHEAD
      : settings.truckOwnerLetterheadUrl;

    const footerUrl = isRiceMill ? mill?.letterheadFooterDataUrl : settings.truckOwnerFooterUrl;

    const mode = isRiceMill
      ? mill?.letterheadMode ?? 'full_page'
      : settings.truckOwnerLetterheadMode;

    const topMarginMm = isRiceMill
      ? mill?.topMarginMm ?? 74
      : settings.truckOwnerTopMarginMm;

    setActivePrintJob({
      title: isRiceMill
        ? `Letterhead · ${mill?.millName ?? sub.millNameSnapshot ?? 'Rice Miller'}`
        : 'Truck Owner Letterhead',
      subtitle: isRiceMill
        ? `Miller ID: ${sub.millerId || '-'} · Ready for ${settings.gpsProviderGroupName}`
        : formatBatchWindowLabel(sub.batchWindow),
      sheetProps: {
        category: sub.category,
        millerId: sub.millerId,
        letterheadHeaderUrl: headerUrl,
        letterheadFooterUrl: footerUrl,
        letterheadMode: mode,
        topMarginMm,
        createdAt: sub.createdAt,
        vehicles: sub.vehicles,
        settings,
      },
      totalAmount: sub.totalAmount,
      submissionId: sub.id,
      isAlreadySent: sub.status === 'sent',
    });
    setPrintPreviewOpen(true);
  };

  const openBatchPrintPreview = (
    batchWindow: 'batch_1_2pm' | 'batch_2_6pm',
    rows: FlattenedBatchRow[]
  ) => {
    const label = formatBatchWindowLabel(batchWindow);
    setActivePrintJob({
      title: 'Consolidated Truck Owner Batch Sheet',
      subtitle: `${label} · ${rows.length} vehicle${rows.length === 1 ? '' : 's'} · Ready for ${settings.gpsProviderGroupName}`,
      sheetProps: {
        category: 'truck_owner',
        millerId: settings.truckOwnerDefaultIdLabel,
        letterheadHeaderUrl: settings.truckOwnerLetterheadUrl,
        letterheadFooterUrl: settings.truckOwnerFooterUrl,
        letterheadMode: settings.truckOwnerLetterheadMode,
        topMarginMm: settings.truckOwnerTopMarginMm,
        createdAt: new Date().toISOString(),
        vehicles: rows.map((r) => ({
          id: r.vehicleId,
          vehicleNumber: r.vehicleNumber,
          serialNumber: r.serialNumber,
          deviceName: r.deviceName,
        })),
        settings,
      },
    });
    setPrintPreviewOpen(true);
  };

  const handlePrintNow = async () => {
    if (activePrintJob?.submissionId && !activePrintJob.isAlreadySent) {
      await handleUpdateSubmissionStatus(activePrintJob.submissionId, 'printed');
    }
    window.print();
  };

  const pendingTruckVehiclesCount = React.useMemo(
    () =>
      submissions
        .filter((s) => s.category === 'truck_owner' && s.status === 'pending')
        .reduce((sum, s) => sum + s.vehicles.length, 0),
    [submissions]
  );

  const navItems: Array<{
    key: TabKey;
    label: string;
    mobileLabel: string;
    icon: React.ComponentType<{ className?: string; strokeWidth?: number }>;
    count?: number;
  }> = [
    { key: 'entry', label: 'Quick Entry', mobileLabel: 'Entry', icon: FilePlus2 },
    {
      key: 'batches',
      label: 'Batches',
      mobileLabel: 'Batches',
      icon: Layers,
      count: pendingTruckVehiclesCount > 0 ? pendingTruckVehiclesCount : undefined,
    },
    {
      key: 'log',
      label: 'Master Log',
      mobileLabel: 'Log',
      icon: History,
      count: submissions.length > 0 ? submissions.length : undefined,
    },
    { key: 'settings', label: 'Mills & Settings', mobileLabel: 'Settings', icon: Settings },
  ];

  if (firebaseEnabled && !authReady) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[var(--bg-page)] text-[var(--text-secondary)] text-[14px]">
        Connecting to counter workspace...
      </div>
    );
  }

  if (firebaseEnabled && !authUserEmail) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[var(--bg-page)] p-4 text-[var(--text-primary)]">
        <form
          onSubmit={handleFirebaseLogin}
          className="w-full max-w-sm rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 space-y-4"
        >
          <div className="flex items-center gap-2.5">
            <div className="h-8 w-8 rounded-[6px] bg-[var(--accent-ink)] text-[var(--accent-ink-fg)] flex items-center justify-center font-mono-tabular text-[12px] font-semibold">
              GP
            </div>
            <div>
              <h1 className="text-[15px] font-semibold">Counter Operator Sign In</h1>
              <p className="text-[12px] text-[var(--text-muted)]">
                Markfed GPS Dispatch · Firebase Sync
              </p>
            </div>
          </div>

          {loginError && (
            <div className="rounded-[6px] border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] px-3 py-2 text-[12px] text-[var(--status-danger)]">
              {loginError}
            </div>
          )}

          <div>
            <FieldLabel htmlFor="login-email">Operator Email</FieldLabel>
            <Input
              id="login-email"
              type="email"
              value={loginEmail}
              onChange={(e) => setLoginEmail(e.target.value)}
              placeholder="counter@example.com"
              required
              autoFocus
            />
          </div>

          <div>
            <FieldLabel htmlFor="login-password">Password</FieldLabel>
            <Input
              id="login-password"
              type="password"
              value={loginPassword}
              onChange={(e) => setLoginPassword(e.target.value)}
              required
            />
          </div>

          <Button type="submit" variant="primary" className="w-full" disabled={loggingIn}>
            <Lock className="w-4 h-4" strokeWidth={1.75} />
            {loggingIn ? 'Signing in...' : 'Sign In'}
          </Button>
        </form>
      </div>
    );
  }

  return (
    <>
      <div className="no-print min-h-screen flex flex-col bg-[var(--bg-page)] text-[var(--text-primary)]">
        {/* Top Utility Bar */}
        <header className="sticky top-0 z-30 border-b border-[var(--border-hairline)] bg-[var(--bg-surface)]">
          <div className="mx-auto max-w-[1280px] px-3 sm:px-6">
            <div className="flex h-12 sm:h-14 items-center justify-between gap-2 sm:gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="h-7 w-7 rounded-[6px] bg-[var(--accent-ink)] text-[var(--accent-ink-fg)] flex items-center justify-center font-mono-tabular text-[12px] font-semibold shrink-0">
                  GP
                </div>
                <div className="min-w-0">
                  <h1 className="text-[14px] sm:text-[15px] font-semibold tracking-tight text-[var(--text-primary)] truncate leading-tight">
                    GPS Recharge & Dispatch
                  </h1>
                  <p className="text-[11px] text-[var(--text-muted)] truncate leading-tight">
                    Markfed KMS · Kawardha Counter
                  </p>
                </div>
              </div>

              {/* Desktop Navigation */}
              <nav aria-label="Primary" className="hidden md:flex items-center gap-1">
                {navItems.map((item) => {
                  const Icon = item.icon;
                  const active = activeTab === item.key;
                  return (
                    <button
                      key={item.key}
                      type="button"
                      onClick={() => setActiveTab(item.key)}
                      className={cn(
                        'inline-flex items-center gap-2 h-8 px-3 rounded-[6px] text-[13px] font-medium cursor-pointer transition-colors',
                        active
                          ? 'bg-[var(--bg-raised)] text-[var(--text-primary)] border border-[var(--border-strong)]'
                          : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-raised)] border border-transparent'
                      )}
                    >
                      <Icon className="w-4 h-4" strokeWidth={1.75} />
                      <span>{item.label}</span>
                      {typeof item.count === 'number' && (
                        <span className="font-mono-tabular text-[11px] rounded-[4px] bg-[var(--bg-sunken)] border border-[var(--border-hairline)] px-1.5 py-0.5 leading-none text-[var(--text-secondary)]">
                          {item.count}
                        </span>
                      )}
                    </button>
                  );
                })}
              </nav>

              <div className="flex items-center gap-2">
                {loaded && hasDemoData ? (
                  <Button size="sm" variant="danger" onClick={handleExitDemoData}>
                    <X className="w-3.5 h-3.5" strokeWidth={1.75} />
                    <span>Exit Demo</span>
                  </Button>
                ) : (
                  loaded &&
                  mills.length === 0 &&
                  submissions.length === 0 && (
                    <Button size="sm" variant="secondary" onClick={handleLoadDemoData}>
                      <Database className="w-3.5 h-3.5" strokeWidth={1.75} />
                      <span className="hidden sm:inline">Load Demo</span>
                      <span className="sm:hidden">Demo</span>
                    </Button>
                  )
                )}

                <Button
                  size="sm"
                  variant="secondary"
                  title="Download Trackolet Companion Browser Extension"
                  onClick={() => setExtensionModalOpen(true)}
                >
                  <Puzzle className="w-3.5 h-3.5" strokeWidth={1.75} />
                  <span className="hidden sm:inline">Extension</span>
                </Button>

                {firebaseEnabled && authUserEmail && (
                  <Button
                    size="sm"
                    variant="ghost"
                    title={`Signed in as ${authUserEmail}`}
                    onClick={async () => {
                      await signOutFirebaseCounter();
                      setAuthUserEmail(null);
                    }}
                  >
                    <LogOut className="w-3.5 h-3.5" strokeWidth={1.75} />
                    <span className="hidden lg:inline">Sign Out</span>
                  </Button>
                )}

                <button
                  type="button"
                  aria-label={darkMode ? 'Switch to light mode' : 'Switch to dark mode'}
                  onClick={() => setDarkMode((d) => !d)}
                  className="h-8 w-8 inline-flex items-center justify-center rounded-[6px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-raised)] cursor-pointer"
                >
                  {darkMode ? (
                    <Sun className="w-4 h-4" strokeWidth={1.75} />
                  ) : (
                    <Moon className="w-4 h-4" strokeWidth={1.75} />
                  )}
                </button>
              </div>
            </div>

            {/* Mobile 4-Tab Bar (fits cleanly without horizontal scroll) */}
            <nav aria-label="Mobile Navigation" className="grid grid-cols-4 md:hidden gap-1 pb-2">
              {navItems.map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.key;
                return (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => setActiveTab(item.key)}
                    className={cn(
                      'inline-flex items-center justify-center gap-1 h-8 px-1.5 rounded-[6px] text-[12px] font-medium whitespace-nowrap cursor-pointer transition-colors',
                      active
                        ? 'bg-[var(--bg-raised)] text-[var(--text-primary)] border border-[var(--border-strong)]'
                        : 'text-[var(--text-secondary)] border border-transparent'
                    )}
                  >
                    <Icon className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
                    <span className="truncate">{item.mobileLabel}</span>
                    {typeof item.count === 'number' && (
                      <span className="font-mono-tabular text-[11px] text-[var(--text-muted)]">
                        {item.count}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>
          </div>
        </header>

        {/* Main Workspace */}
        <main className="mx-auto w-full max-w-[1280px] flex-1 px-3 sm:px-6 py-3 sm:py-5">
          {activeTab === 'entry' && (
            <QuickEntryWorkspace
              mills={mills}
              submissions={submissions}
              kawardhaDevices={mergedKawardhaDevices}
              settings={settings}
              onSaveSubmission={handleSaveSubmission}
              onCreateMillProfile={handleSaveMillProfile}
              onOpenPrintPreview={openSubmissionPrintPreview}
              onGoToBatch={(win) => {
                setSelectedBatchWindow(win);
                setActiveTab('batches');
              }}
            />
          )}

          <React.Suspense
            fallback={
              <div className="py-12 text-center text-[13px] text-[var(--text-muted)]">
                Loading view...
              </div>
            }
          >
            {activeTab === 'batches' && (
              <BatchQueueView
                submissions={submissions}
                settings={settings}
                selectedWindow={selectedBatchWindow}
                onSelectWindow={setSelectedBatchWindow}
                onOpenBatchPrintPreview={openBatchPrintPreview}
                onMarkBatchSent={handleMarkBatchSent}
                onUpdateStatus={handleUpdateSubmissionStatus}
                onUpdateVehiclePayment={handleUpdateVehiclePayment}
                onSaveSubmission={handleSaveSubmission}
                onDeleteSubmission={handleDeleteSubmission}
              />
            )}

            {activeTab === 'log' && (
              <MasterLogView
                submissions={submissions}
                mills={mills}
                onOpenPrintPreview={(sub) => openSubmissionPrintPreview(sub)}
                onUpdateStatus={handleUpdateSubmissionStatus}
                onUpdatePayment={handleUpdateSubmissionPayment}
                onUpdateVehiclePayment={handleUpdateVehiclePayment}
                onDeleteSubmission={handleDeleteSubmission}
              />
            )}

            {activeTab === 'settings' && (
              <MillProfilesAndSettingsView
                mills={mills}
                submissions={submissions}
                settings={settings}
                intouchCreds={intouchCreds}
                onSaveIntouchCreds={firebaseEnabled ? handleSaveIntouchCreds : undefined}
                extensionDownloadUrl={extensionDownloadUrl}
                onAddMill={() => {
                  setEditingMill(null);
                  setMillModalOpen(true);
                }}
                onEditMill={(mill) => {
                  setEditingMill(mill);
                  setMillModalOpen(true);
                }}
                onDeleteMill={handleDeleteMillProfile}
                onDeleteDuplicateSubmissions={handleDeleteDuplicateSubmissions}
                onSaveSettings={handleSaveSettings}
                onExportBackup={handleExportBackup}
                onImportBackup={handleImportBackup}
                onLoadDemoData={handleLoadDemoData}
                onClearAllData={handleClearAllData}
                storageLabel={
                  firebaseEnabled && authUserEmail
                    ? `Firebase Spark (${authUserEmail})`
                    : 'Browser LocalStorage'
                }
                kawardhaDeviceCount={mergedKawardhaDevices.length}
              />
            )}
          </React.Suspense>
        </main>
      </div>

      {/* Modals */}
      <MillProfileModal
        open={millModalOpen}
        onOpenChange={setMillModalOpen}
        initialProfile={editingMill}
        onSave={handleSaveMillProfile}
      />

      <Modal
        open={extensionModalOpen}
        onOpenChange={setExtensionModalOpen}
        title="Trackolet Companion Extension"
        description="Clean public package with zero hardcoded passwords. Signing into this portal syncs your InTouch login automatically."
        maxWidthClass="max-w-lg"
      >
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-raised)] p-3">
            <div className="text-[12px] text-[var(--text-secondary)]">
              <div className="font-medium text-[var(--text-primary)]">
                Markfed-GPS-Extension.zip
              </div>
              <div>Works on Google Chrome &amp; Microsoft Edge (Windows/Mac)</div>
            </div>
            <a
              href={extensionDownloadUrl}
              download="Markfed-GPS-Extension.zip"
              className="inline-flex items-center gap-1.5 h-8 px-3 rounded-[6px] bg-[var(--accent-ink)] text-[var(--accent-ink-fg)] text-[13px] font-medium hover:opacity-90"
            >
              <Download className="w-3.5 h-3.5" strokeWidth={1.75} />
              Download ZIP
            </a>
          </div>

          <ol className="text-[12px] text-[var(--text-secondary)] space-y-1.5 list-decimal list-inside">
            <li>
              Extract the downloaded ZIP into a permanent folder (e.g.{' '}
              <span className="font-mono-tabular">C:\gps-extension</span>).
            </li>
            <li>
              Open <span className="font-mono-tabular">edge://extensions</span> or{' '}
              <span className="font-mono-tabular">chrome://extensions</span>, turn{' '}
              <strong>Developer mode</strong> ON, click <strong>Load unpacked</strong>, and select
              that folder.
            </li>
            <li>
              Because you are logged into this GPS Portal tab, the extension automatically picks up
              your Firebase session and InTouch login without re-typing passwords.
            </li>
          </ol>

          <div className="flex items-center justify-between pt-2 border-t border-[var(--border-hairline)] text-[12px]">
            <span className="text-[var(--text-muted)]">
              {intouchCreds?.username ? (
                <span className="inline-flex items-center gap-1 text-[var(--status-active)] font-medium">
                  <Check className="w-3.5 h-3.5" strokeWidth={1.75} />
                  InTouch auto-login ready ({intouchCreds.username})
                </span>
              ) : (
                'Set your InTouch login in Settings to enable auto-fill on new PCs.'
              )}
            </span>
            <Button
              size="sm"
              variant="secondary"
              onClick={() => {
                setExtensionModalOpen(false);
                setActiveTab('settings');
              }}
            >
              Configure in Settings
            </Button>
          </div>
        </div>
      </Modal>

      {activePrintJob && (
        <PrintPreviewModal
          open={printPreviewOpen}
          onOpenChange={setPrintPreviewOpen}
          title={activePrintJob.title}
          subtitle={activePrintJob.subtitle}
          sheetProps={activePrintJob.sheetProps}
          totalAmount={activePrintJob.totalAmount}
          onPrint={handlePrintNow}
          isAlreadySent={activePrintJob.isAlreadySent}
          onMarkSent={
            activePrintJob.submissionId
              ? async () => {
                  await handleUpdateSubmissionStatus(activePrintJob.submissionId!, 'sent');
                  setActivePrintJob((prev) => (prev ? { ...prev, isAlreadySent: true } : null));
                }
              : undefined
          }
        />
      )}

      {/* Hidden on screen, sole output on @media print */}
      {activePrintJob && (
        <div className="hidden print-only-portal">
          <PrintLetterheadSheet {...activePrintJob.sheetProps} />
        </div>
      )}
    </>
  );
}

export default App;
