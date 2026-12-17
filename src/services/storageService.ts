import type {
  DispatchDataStore,
  MillProfile,
  PortalSettings,
  Submission,
  SubmissionStatus,
} from '@/types/dispatch';
import { createUuid } from '@/lib/utils';

const STORAGE_KEYS = {
  MILLS: 'gps_portal_mill_profiles_v1',
  SUBMISSIONS: 'gps_portal_submissions_v1',
  SETTINGS: 'gps_portal_settings_v1',
} as const;

const BASE = import.meta.env.BASE_URL || './';
const joinBase = (p: string) => `${BASE.endsWith('/') ? BASE : `${BASE}/`}${p}`;

export const DEFAULT_RICE_MILL_LETTERHEAD = joinBase('letterheads/rice-miller-default.jpg');
export const DEFAULT_TRUCK_OWNER_LETTERHEAD = joinBase('letterheads/truck-owner-default.jpg');

export const DEFAULT_SETTINGS: PortalSettings = {
  riceMillerRate: 150,
  truckOwnerRate: 250,
  truckOwnerLetterheadUrl: DEFAULT_TRUCK_OWNER_LETTERHEAD,
  truckOwnerFooterUrl: '',
  truckOwnerLetterheadMode: 'full_page',
  truckOwnerTopMarginMm: 74,
  truckOwnerLetterheadHasSignature: true,
  truckOwnerDefaultIdLabel: 'OTR FOR SIX MONTH',
  gpsProviderGroupName: 'DigitaazTrans Activation Group',
  dmoOfficeLine1: 'जिला विपणन अधिकारी (डीएमओ),',
  dmoOfficeLine2: 'कवर्धा, छत्तीसगढ़',
  dmoSubject:
    'मार्कफेड KMS 2024-25/25-26 परिवहन कार्य हेतु जीपीएस डिवाइस Install/Integrate की जानकारी देने बाबत।',
  gpsProviderName: 'DigitaazTrans Technologies Private Limited',
};

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeJson<T>(key: string, value: T): void {
  localStorage.setItem(key, JSON.stringify(value));
}

function migrateMillProfile(m: MillProfile): MillProfile {
  if (
    m.letterheadImageDataUrl === '/letterheads/rice-miller-header.jpg' ||
    m.letterheadImageDataUrl === '/letterheads/rice-miller-default.jpg' ||
    !m.letterheadImageDataUrl
  ) {
    return {
      ...m,
      letterheadImageDataUrl: DEFAULT_RICE_MILL_LETTERHEAD,
      letterheadFooterDataUrl: undefined,
      letterheadMode: 'full_page',
      topMarginMm: 74,
      letterheadHasSignature: true,
    };
  }
  return m;
}

function migrateSettings(stored: Partial<PortalSettings>): PortalSettings {
  const merged = { ...DEFAULT_SETTINGS, ...stored };
  if (
    merged.truckOwnerLetterheadUrl === '/letterheads/truck-owner-header.jpg' ||
    merged.truckOwnerLetterheadUrl === '/letterheads/truck-owner-default.jpg' ||
    !merged.truckOwnerLetterheadUrl
  ) {
    merged.truckOwnerLetterheadUrl = DEFAULT_TRUCK_OWNER_LETTERHEAD;
    merged.truckOwnerFooterUrl = '';
    merged.truckOwnerLetterheadMode = 'full_page';
    merged.truckOwnerTopMarginMm = 74;
    merged.truckOwnerLetterheadHasSignature = true;
  }
  return merged;
}

class LocalStorageDispatchStore implements DispatchDataStore {
  async listMillProfiles(): Promise<MillProfile[]> {
    const raw = readJson<MillProfile[]>(STORAGE_KEYS.MILLS, []);
    return raw.map(migrateMillProfile);
  }

  async saveMillProfile(profile: MillProfile): Promise<MillProfile> {
    const all = await this.listMillProfiles();
    const idx = all.findIndex((m) => m.id === profile.id);
    const updated = idx >= 0 ? all.map((m) => (m.id === profile.id ? profile : m)) : [profile, ...all];
    writeJson(STORAGE_KEYS.MILLS, updated);
    return profile;
  }

  async deleteMillProfile(id: string): Promise<void> {
    const all = await this.listMillProfiles();
    writeJson(
      STORAGE_KEYS.MILLS,
      all.filter((m) => m.id !== id)
    );
  }

  async listSubmissions(): Promise<Submission[]> {
    return readJson<Submission[]>(STORAGE_KEYS.SUBMISSIONS, []);
  }

  async saveSubmission(submission: Submission): Promise<Submission> {
    const all = await this.listSubmissions();
    const idx = all.findIndex((s) => s.id === submission.id);
    const updated =
      idx >= 0 ? all.map((s) => (s.id === submission.id ? submission : s)) : [submission, ...all];
    writeJson(STORAGE_KEYS.SUBMISSIONS, updated);
    return submission;
  }

  async updateSubmissionStatus(id: string, status: SubmissionStatus): Promise<void> {
    const all = await this.listSubmissions();
    const updated = all.map((s) => (s.id === id ? { ...s, status } : s));
    writeJson(STORAGE_KEYS.SUBMISSIONS, updated);
  }

  async updateSubmissionsStatus(ids: string[], status: SubmissionStatus): Promise<void> {
    const idSet = new Set(ids);
    const all = await this.listSubmissions();
    const updated = all.map((s) => (idSet.has(s.id) ? { ...s, status } : s));
    writeJson(STORAGE_KEYS.SUBMISSIONS, updated);
  }

  async deleteSubmission(id: string): Promise<void> {
    const all = await this.listSubmissions();
    writeJson(
      STORAGE_KEYS.SUBMISSIONS,
      all.filter((s) => s.id !== id)
    );
  }

  async getSettings(): Promise<PortalSettings> {
    const stored = readJson<Partial<PortalSettings>>(STORAGE_KEYS.SETTINGS, {});
    return migrateSettings(stored);
  }

  async saveSettings(settings: PortalSettings): Promise<PortalSettings> {
    writeJson(STORAGE_KEYS.SETTINGS, settings);
    return settings;
  }

  async clearAll(): Promise<void> {
    localStorage.removeItem(STORAGE_KEYS.MILLS);
    localStorage.removeItem(STORAGE_KEYS.SUBMISSIONS);
    localStorage.removeItem(STORAGE_KEYS.SETTINGS);
  }
}

export const localDispatchStore: DispatchDataStore = new LocalStorageDispatchStore();

/** Export full backup JSON for zero-loss offline counter backup */
export async function exportBackupPayload(store: DispatchDataStore): Promise<string> {
  const [mills, submissions, settings] = await Promise.all([
    store.listMillProfiles(),
    store.listSubmissions(),
    store.getSettings(),
  ]);
  return JSON.stringify(
    {
      version: 1,
      exportedAt: new Date().toISOString(),
      mills,
      submissions,
      settings,
    },
    null,
    2
  );
}

/** Restore full backup JSON into active store */
export async function restoreBackupPayload(
  store: DispatchDataStore,
  rawJson: string
): Promise<{ mills: number; submissions: number }> {
  const parsed = JSON.parse(rawJson) as {
    mills?: MillProfile[];
    submissions?: Submission[];
    settings?: PortalSettings;
  };
  const mills = Array.isArray(parsed.mills) ? parsed.mills : [];
  const submissions = Array.isArray(parsed.submissions) ? parsed.submissions : [];

  for (const m of mills) {
    await store.saveMillProfile(m);
  }
  for (const s of submissions) {
    await store.saveSubmission(s);
  }
  if (parsed.settings) {
    await store.saveSettings({ ...DEFAULT_SETTINGS, ...parsed.settings });
  }
  return { mills: mills.length, submissions: submissions.length };
}

/**
 * Compresses uploaded letterhead photos on canvas (max 1240px wide JPEG @ 0.82 quality)
 * so multi-MB camera scans fit cleanly inside free-tier Firestore docs (<1 MB) and localStorage.
 */
export function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const raw = reader.result;
      if (typeof raw !== 'string') {
        reject(new Error('Failed to read image file'));
        return;
      }
      const img = new Image();
      img.onload = () => {
        const maxW = 1100;
        const scale = img.width > maxW ? maxW / img.width : 1;
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(raw);
          return;
        }
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, w, h);
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL('image/jpeg', 0.76));
      };
      img.onerror = () => resolve(raw);
      img.src = raw;
    };
    reader.onerror = () => reject(reader.error ?? new Error('File read error'));
    reader.readAsDataURL(file);
  });
}

/** Generates realistic demo entries using actual Kawardha vehicles from DeviceDataList.xlsx */
export function isDemoMillRecord(m: MillProfile): boolean {
  return Boolean(
    m.isDemo ||
      (m.millName === 'Maa Ambey Rice Mill (Dharampura)' &&
        m.millerId === 'MA572067' &&
        m.defaultWhatsapp === '9713117797')
  );
}

export function isDemoSubmissionRecord(s: Submission): boolean {
  if (s.isDemo) return true;
  if (
    s.customerName === 'Mahendra Chandravanshi' &&
    s.whatsappNumber === '9329633101' &&
    s.vehicles.some((v) => v.vehicleNumber === 'CG09JU5668')
  ) {
    return true;
  }
  if (
    s.customerName === 'Suresh Verma' &&
    s.whatsappNumber === '9302259000' &&
    s.vehicles.some((v) => v.vehicleNumber === 'CG09JE7760')
  ) {
    return true;
  }
  if (
    s.customerName === 'Maa Ambey Rice Mill (Dharampura)' &&
    s.millerId === 'MA572067' &&
    s.vehicles.length === 2 &&
    s.vehicles[0]?.serialNumber === '863221046095509'
  ) {
    return true;
  }
  return false;
}

export function buildDemoSeedData(): {
  mills: MillProfile[];
  submissions: Submission[];
} {
  const now = new Date();
  const morningIso = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate(),
    10,
    45,
    0
  ).toISOString();
  const noonIso = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate(),
    12,
    20,
    0
  ).toISOString();
  const afternoonIso = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate(),
    15,
    15,
    0
  ).toISOString();

  const mill1Id = createUuid();

  const mills: MillProfile[] = [
    {
      id: mill1Id,
      millName: 'Maa Ambey Rice Mill (Dharampura)',
      millerId: 'MA572067',
      letterheadImageDataUrl: DEFAULT_RICE_MILL_LETTERHEAD,
      letterheadMode: 'full_page',
      topMarginMm: 74,
      letterheadHasSignature: true,
      defaultContactName: '',
      defaultWhatsapp: '9713117797',
      createdAt: morningIso,
      isDemo: true,
    },
  ];

  const submissions: Submission[] = [
    {
      id: createUuid(),
      category: 'rice_miller',
      customerName: 'Maa Ambey Rice Mill (Dharampura)',
      whatsappNumber: '9713117797',
      millProfileId: mill1Id,
      millNameSnapshot: 'Maa Ambey Rice Mill (Dharampura)',
      millerId: 'MA572067',
      ratePerVehicle: 150,
      totalAmount: 300,
      batchWindow: 'immediate',
      status: 'sent',
      createdAt: morningIso,
      isDemo: true,
      vehicles: [
        {
          id: createUuid(),
          vehicleNumber: 'CG09JD1266',
          serialNumber: '863221046095509',
          deviceName: 'T56044NAVS4R',
        },
        {
          id: createUuid(),
          vehicleNumber: 'CG09JB7316',
          serialNumber: '864356064957963',
          deviceName: 'C5119NAVS5R',
        },
      ],
    },
    {
      id: createUuid(),
      category: 'truck_owner',
      customerName: 'Mahendra Chandravanshi',
      whatsappNumber: '9329633101',
      millProfileId: null,
      millerId: 'OTR FOR SIX MONTH',
      ratePerVehicle: 250,
      totalAmount: 500,
      batchWindow: 'batch_1_2pm',
      status: 'pending',
      createdAt: noonIso,
      isDemo: true,
      vehicles: [
        {
          id: createUuid(),
          vehicleNumber: 'CG09JU5668',
          serialNumber: '864356062397345',
          deviceName: 'B0614NAVS4NOTR',
        },
        {
          id: createUuid(),
          vehicleNumber: 'CG09JN7112',
          serialNumber: '864356066267189',
          deviceName: 'C10575NAVS4NOTR',
        },
      ],
    },
    {
      id: createUuid(),
      category: 'truck_owner',
      customerName: 'Suresh Verma',
      whatsappNumber: '9302259000',
      millProfileId: null,
      millerId: 'OTR FOR SIX MONTH',
      ratePerVehicle: 250,
      totalAmount: 250,
      batchWindow: 'batch_2_6pm',
      status: 'pending',
      createdAt: afternoonIso,
      isDemo: true,
      vehicles: [
        {
          id: createUuid(),
          vehicleNumber: 'CG09JE7760',
          serialNumber: '864356062372512',
          deviceName: 'A5965NAVS4ROTR',
        },
      ],
    },
  ];

  return { mills, submissions };
}
