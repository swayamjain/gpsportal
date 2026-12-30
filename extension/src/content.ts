import kawardhaBaseRaw from '../../src/data/kawardhaDevices.json';
import type { InTouchDeviceCandidate, InTouchLiveStatus } from './intouchFreshness';
import { renderExtensionLetterheadPng } from './letterheadCanvas';
import {
  attachPngToTrackolet,
  extractTrackoletForm,
  fillCardImei,
  getCardInputs,
  getCardSelectedImei,
  getVehicleEditorCards,
  normalizeVehicle,
  setAngularInputValue,
} from './trackoletDom';

interface KawardhaRecord {
  id: string;
  vehicleNumber: string;
  entityName: string;
  deviceName: string;
  deviceType: string;
  trackingCode: string;
  expiryDate: string;
  isActive: boolean;
  updatedAt?: string;
}

interface MillProfileRecord {
  id: string;
  millName: string;
  millerId: string;
  letterheadImageDataUrl?: string;
  topMarginMm?: number;
  defaultWhatsapp?: string;
  createdAt?: string;
}

interface PortalSettingsRecord {
  riceMillerRate?: number;
  truckOwnerRate?: number;
  truckOwnerLetterheadUrl?: string;
  truckOwnerTopMarginMm?: number;
  truckOwnerDefaultIdLabel?: string;
  dmoOfficeLine1?: string;
  dmoOfficeLine2?: string;
  dmoSubject?: string;
  gpsProviderName?: string;
}

interface DrawerVehicle {
  vehicleNumber: string;
  serialNumber: string;
  deviceName: string;
  paymentStatus: 'paid' | 'unpaid';
}

const BASE_DEVICES = kawardhaBaseRaw as KawardhaRecord[];

const DEFAULT_SETTINGS: Required<PortalSettingsRecord> = {
  riceMillerRate: 150,
  truckOwnerRate: 250,
  truckOwnerLetterheadUrl: '',
  truckOwnerTopMarginMm: 74,
  truckOwnerDefaultIdLabel: 'OTR FOR SIX MONTH',
  dmoOfficeLine1: 'जिला विपणन अधिकारी (डीएमओ),',
  dmoOfficeLine2: 'कवर्धा, छत्तीसगढ़',
  dmoSubject:
    'मार्कफेड KMS 2024-25/25-26 परिवहन कार्य हेतु जीपीएस डिवाइस Install/Integrate की जानकारी देने बाबत।',
  gpsProviderName: 'DigitaazTrans Technologies Private Limited',
};

function sendExtMessage<T>(payload: Record<string, unknown>): Promise<T> {
  return new Promise((resolve, reject) => {
    try {
      if (typeof chrome === 'undefined' || !chrome.runtime?.id) {
        reject(new Error('Extension was reloaded — refresh this Trackolet tab (F5).'));
        return;
      }
      chrome.runtime.sendMessage<T>(payload, (resp) => {
        if (chrome.runtime.lastError) {
          const raw = chrome.runtime.lastError.message || '';
          if (raw.toLowerCase().includes('context invalidated')) {
            reject(new Error('Extension was reloaded — refresh this Trackolet tab (F5).'));
          } else {
            reject(new Error(raw));
          }
          return;
        }
        if (!resp?.ok) {
          reject(new Error(resp?.error || 'Extension error'));
          return;
        }
        resolve(resp.data as T);
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.toLowerCase().includes('context invalidated')) {
        reject(new Error('Extension was reloaded — refresh this Trackolet tab (F5).'));
      } else {
        reject(new Error(msg));
      }
    }
  });
}

function createUuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

function mergeDevices(base: KawardhaRecord[], custom: KawardhaRecord[]): KawardhaRecord[] {
  if (custom.length === 0) return base;
  const sorted = [...custom].sort((a, b) =>
    (b.updatedAt || '').localeCompare(a.updatedAt || '')
  );
  const deduped: KawardhaRecord[] = [];
  const seenVeh = new Set<string>();
  const seenImei = new Set<string>();

  for (const r of sorted) {
    const v = normalizeVehicle(r.vehicleNumber);
    const i = r.trackingCode.trim().toUpperCase();
    if ((v && seenVeh.has(v)) || (i && seenImei.has(i))) continue;
    if (v) seenVeh.add(v);
    if (i) seenImei.add(i);
    deduped.push({ ...r, vehicleNumber: v });
  }

  const filteredBase = base.filter((b) => {
    const v = normalizeVehicle(b.vehicleNumber);
    const i = b.trackingCode.trim().toUpperCase();
    return !(v && seenVeh.has(v)) && !(i && seenImei.has(i));
  });

  return [...deduped, ...filteredBase];
}

function compressFileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const raw = reader.result;
      if (typeof raw !== 'string') {
        reject(new Error('Could not read image'));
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

function initCompanion() {
  if (document.getElementById('gps-portal-companion-host')) return;

  const host = document.createElement('div');
  host.id = 'gps-portal-companion-host';
  host.style.position = 'fixed';
  host.style.bottom = '16px';
  host.style.left = '72px';
  host.style.zIndex = '2147483647';
  document.body.appendChild(host);

  const shadow = host.attachShadow({ mode: 'open' });

  const style = document.createElement('style');
  style.textContent = `
    * { box-sizing: border-box; font-family: "Inter", "Segoe UI", system-ui, sans-serif; }
    .pill {
      display: inline-flex; align-items: center; gap: 8px;
      height: 36px; padding: 0 14px; border-radius: 8px;
      background: #171717; color: #fafafa; border: 1px solid #3f3f46;
      font-size: 13px; font-weight: 500; cursor: pointer;
      box-shadow: 0 4px 14px rgba(0,0,0,0.18);
    }
    .pill:hover { background: #27272a; }
    .dot { width: 8px; height: 8px; border-radius: 999px; background: #10b981; }
    .dot.warn { background: #f59e0b; }
    .drawer {
      width: 390px; max-width: calc(100vw - 90px); max-height: calc(100vh - 32px);
      background: #ffffff; color: #171717; border: 1px solid #d4d4d8;
      border-radius: 10px; box-shadow: 0 12px 32px rgba(0,0,0,0.18);
      display: flex; flex-direction: column; overflow: hidden;
    }
    .hidden { display: none !important; }
    .hdr {
      display: flex; align-items: center; justify-content: space-between; gap: 8px;
      padding: 10px 12px; border-bottom: 1px solid #e4e4e7; background: #f4f4f5;
      cursor: grab; user-select: none;
    }
    .hdr.dragging { cursor: grabbing; }
    .lh-drop {
      display: flex; align-items: center; justify-content: space-between; gap: 8px;
      padding: 8px 10px; border-radius: 8px; border: 1.5px dashed #cbd5e1;
      background: #fafafa; cursor: pointer; transition: border-color 0.12s, background 0.12s;
      font-size: 11.5px; color: #525252;
    }
    .lh-drop:hover, .lh-drop.dragover {
      border-color: #171717; background: #f4f4f5; color: #171717;
    }
    .lh-thumb {
      width: 34px; height: 28px; object-fit: contain; border-radius: 4px;
      border: 1px solid #e4e4e7; background: #ffffff; flex-shrink: 0;
    }
    .hdr-title { font-size: 13px; font-weight: 600; display: flex; align-items: center; gap: 6px; }
    .badge {
      display: inline-flex; align-items: center; gap: 4px;
      padding: 2px 6px; border-radius: 4px; font-size: 11px; font-weight: 500;
      border: 1px solid #e4e4e7; background: #ffffff; color: #525252;
    }
    .badge.ok { background: #ecfdf5; color: #059669; border-color: #a7f3d0; }
    .badge.warn { background: #fffbeb; color: #b45309; border-color: #fde68a; }
    .body { padding: 12px; overflow-y: auto; display: flex; flex-direction: column; gap: 10px; }
    .row2 { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
    label.lbl { display: block; font-size: 11px; font-weight: 500; color: #525252; margin-bottom: 3px; }
    input.inp, select.inp {
      width: 100%; height: 32px; padding: 0 8px; border-radius: 6px;
      border: 1px solid #e4e4e7; background: #ffffff; color: #171717; font-size: 12px;
    }
    input.mono { font-family: "Consolas", "JetBrains Mono", monospace; }
    input.inp:focus, select.inp:focus { outline: 2px solid #171717; outline-offset: -1px; }
    .veh-box { border: 1px solid #e4e4e7; border-radius: 8px; overflow: hidden; }
    .veh-hdr {
      display: flex; align-items: center; justify-content: space-between;
      padding: 6px 10px; background: #f4f4f5; border-bottom: 1px solid #e4e4e7;
      font-size: 12px; font-weight: 600;
    }
    .veh-list { max-height: 180px; overflow-y: auto; }
    .veh-item {
      display: grid; grid-template-columns: 1fr 1fr; gap: 6px;
      padding: 8px 10px; border-bottom: 1px solid #f4f4f5; font-size: 11px;
    }
    .veh-item:last-child { border-bottom: none; }
    .veh-meta { grid-column: 1 / -1; display: flex; justify-content: space-between; color: #525252; font-family: monospace; }
    .btn {
      display: inline-flex; align-items: center; justify-content: center; gap: 6px;
      height: 32px; padding: 0 10px; border-radius: 6px; font-size: 12px; font-weight: 500;
      border: 1px solid #e4e4e7; background: #ffffff; color: #171717; cursor: pointer;
    }
    .btn:hover { background: #f4f4f5; }
    .btn:disabled { opacity: 0.5; cursor: not-allowed; }
    .btn-paid { background: #059669; color: #ffffff; border-color: transparent; }
    .btn-paid:hover { opacity: 0.92; background: #059669; }
    .btn-unpaid { background: #fffbeb; color: #b45309; border-color: #fde68a; }
    .btn-unpaid:hover { background: #fef3c7; }
    .btn-sm { height: 26px; padding: 0 8px; font-size: 11px; }
    .ftr {
      padding: 10px 12px; border-top: 1px solid #e4e4e7; background: #f4f4f5;
      display: flex; flex-direction: column; gap: 8px;
    }
    .status { font-size: 12px; padding: 6px 8px; border-radius: 6px; border: 1px solid transparent; }
    .status.err { background: #fef2f2; color: #dc2626; border-color: #fecaca; }
    .status.ok { background: #ecfdf5; color: #059669; border-color: #a7f3d0; }
    .summary { display: flex; justify-content: space-between; font-size: 12px; color: #525252; }
    .summary strong { color: #171717; font-family: monospace; }
  `;
  shadow.appendChild(style);

  const root = document.createElement('div');
  shadow.appendChild(root);

  root.innerHTML = `
    <button type="button" id="ext-pill" class="pill">
      <span id="ext-dot" class="dot warn"></span>
      <span>GPS Portal · Attach & Sync</span>
    </button>

    <div id="ext-drawer" class="drawer hidden">
      <div class="hdr" id="ext-drag-hdr" title="Drag card to move">
        <div class="hdr-title">
          <span>Trackolet → GPS Portal</span>
          <span id="auth-badge" class="badge warn">Checking...</span>
        </div>
        <div style="display:flex;gap:4px;">
          <button type="button" id="btn-read" class="btn btn-sm">Read Form</button>
          <button type="button" id="btn-clear" class="btn btn-sm" title="Clear extension form">Clear</button>
          <button type="button" id="btn-close" class="btn btn-sm">Hide</button>
        </div>
      </div>

      <div class="body">
        <div class="row2">
          <div>
            <label class="lbl">Category</label>
            <select id="inp-cat" class="inp">
              <option value="rice_miller">Rice Miller</option>
              <option value="truck_owner">Truck Owner</option>
            </select>
          </div>
          <div>
            <label class="lbl">Miller / Transport ID</label>
            <input id="inp-miller-id" class="inp mono" placeholder="MA572067" />
          </div>
        </div>

        <div class="row2">
          <div>
            <label class="lbl">Mill / Customer Name</label>
            <input id="inp-name" class="inp" placeholder="Mill or Driver Name" />
          </div>
          <div>
            <label class="lbl">Mobile (optional)</label>
            <input id="inp-phone" class="inp mono" placeholder="Optional" />
          </div>
        </div>

        <div>
          <label class="lbl">Letterhead Sheet</label>
          <select id="inp-lh-mode" class="inp">
            <option value="auto">Auto (Saved Mill / Blank)</option>
            <option value="blank">Blank White A4</option>
            <option value="custom">Custom Dropped / Uploaded Image</option>
          </select>
        </div>

        <label id="lh-drop" class="lh-drop" title="Drag & drop image or click to browse">
          <div style="display:flex;align-items:center;gap:8px;min-width:0;">
            <img id="lh-thumb" class="lh-thumb hidden" alt="Letterhead preview" />
            <div style="min-width:0;">
              <div id="lh-drop-title" style="font-weight:500;color:#171717;">
                Drop mill letterhead image here
              </div>
              <div id="lh-drop-sub" style="font-size:11px;color:#71717a;">
                or click to choose JPG / PNG
              </div>
            </div>
          </div>
          <button type="button" id="btn-lh-clear" class="btn btn-sm hidden">Clear</button>
          <input id="inp-lh-file" type="file" accept="image/*" style="display:none;" />
        </label>

        <div class="veh-box">
          <div class="veh-hdr">
            <span>Extracted Vehicles (<span id="veh-count">0</span>)</span>
            <span style="font-weight:400;color:#525252;">Edit Device Name if new</span>
          </div>
          <div id="veh-list" class="veh-list"></div>
        </div>

        <div id="ext-msg" class="status hidden"></div>
      </div>

      <div class="ftr">
        <div class="summary">
          <span>Rate: <strong id="sum-rate">₹150</strong></span>
          <span>Total: <strong id="sum-total">₹0</strong></span>
        </div>
        <button type="button" id="btn-sync-marked" class="btn hidden" style="background:#171717;color:#ffffff;border-color:transparent;">Attach &amp; Sync (As Marked)</button>
        <div class="row2">
          <button type="button" id="btn-unpaid" class="btn btn-unpaid">Unpaid · Attach &amp; Sync</button>
          <button type="button" id="btn-paid" class="btn btn-paid">Paid · Attach &amp; Sync</button>
        </div>
        <button type="button" id="btn-dl" class="btn">Download Letterhead PNG Only</button>
      </div>
    </div>
  `;

  const pill = shadow.getElementById('ext-pill') as HTMLButtonElement;
  const dot = shadow.getElementById('ext-dot') as HTMLSpanElement;
  const drawer = shadow.getElementById('ext-drawer') as HTMLDivElement;
  const dragHdr = shadow.getElementById('ext-drag-hdr') as HTMLDivElement;
  const authBadge = shadow.getElementById('auth-badge') as HTMLSpanElement;
  const btnRead = shadow.getElementById('btn-read') as HTMLButtonElement;
  const btnClear = shadow.getElementById('btn-clear') as HTMLButtonElement;
  const btnClose = shadow.getElementById('btn-close') as HTMLButtonElement;
  const inpCat = shadow.getElementById('inp-cat') as HTMLSelectElement;
  const inpMillerId = shadow.getElementById('inp-miller-id') as HTMLInputElement;
  const inpName = shadow.getElementById('inp-name') as HTMLInputElement;
  const inpPhone = shadow.getElementById('inp-phone') as HTMLInputElement;
  const inpLhMode = shadow.getElementById('inp-lh-mode') as HTMLSelectElement;
  const lhDrop = shadow.getElementById('lh-drop') as HTMLLabelElement;
  const lhThumb = shadow.getElementById('lh-thumb') as HTMLImageElement;
  const lhDropTitle = shadow.getElementById('lh-drop-title') as HTMLDivElement;
  const lhDropSub = shadow.getElementById('lh-drop-sub') as HTMLDivElement;
  const btnLhClear = shadow.getElementById('btn-lh-clear') as HTMLButtonElement;
  const inpLhFile = shadow.getElementById('inp-lh-file') as HTMLInputElement;
  const vehCount = shadow.getElementById('veh-count') as HTMLSpanElement;
  const vehList = shadow.getElementById('veh-list') as HTMLDivElement;
  const extMsg = shadow.getElementById('ext-msg') as HTMLDivElement;
  const sumRate = shadow.getElementById('sum-rate') as HTMLElement;
  const sumTotal = shadow.getElementById('sum-total') as HTMLElement;
  const btnSyncMarked = shadow.getElementById('btn-sync-marked') as HTMLButtonElement;
  const btnUnpaid = shadow.getElementById('btn-unpaid') as HTMLButtonElement;
  const btnPaid = shadow.getElementById('btn-paid') as HTMLButtonElement;
  const btnDl = shadow.getElementById('btn-dl') as HTMLButtonElement;

  let signedIn = false;
  let mills: MillProfileRecord[] = [];
  let customDevices: KawardhaRecord[] = [];
  let settings: Required<PortalSettingsRecord> = { ...DEFAULT_SETTINGS };
  let customUploadedImage = '';
  let drawerVehicles: DrawerVehicle[] = [];
  /** Reused across repeated Attach & Sync clicks on the same form so Firestore updates instead of duplicating. */
  let activeSubmissionId: string | null = null;

  // Cache InTouch lookups for 30s per normalized vehicle or IMEI key
  const inTouchCache = new Map<string, { ts: number; data: InTouchLiveStatus }>();
  const debounceTimers = new WeakMap<HTMLElement, number>();
  const cardAutoImei = new WeakMap<HTMLElement, string>();

  const getMergedPool = () => mergeDevices(BASE_DEVICES, customDevices);

  const findAllByVehicle = (normVeh: string): KawardhaRecord[] => {
    if (!normVeh) return [];
    return getMergedPool().filter((d) => normalizeVehicle(d.vehicleNumber) === normVeh);
  };

  const findByVehicle = (normVeh: string): KawardhaRecord | undefined => {
    return findAllByVehicle(normVeh)[0];
  };

  const findCachedLiveByImei = (cleanImei: string): InTouchDeviceCandidate | undefined => {
    if (!cleanImei) return undefined;
    for (const entry of inTouchCache.values()) {
      const hit = entry.data.candidates?.find(
        (c) => c.trackingCode.trim().toUpperCase() === cleanImei
      );
      if (hit) return hit;
    }
    return undefined;
  };

  const lookupDeviceName = (imei: string, vehicleNo: string): string => {
    const cleanImei = imei.trim().toUpperCase();
    const cleanVeh = normalizeVehicle(vehicleNo);

    // 1. Prefer live InTouch Manage Device model name matching the exact IMEI
    const liveByImei = findCachedLiveByImei(cleanImei);
    if (liveByImei?.deviceName) return liveByImei.deviceName;

    // 2. Fallback to Kawardha/Firestore DB matching exact IMEI
    const pool = getMergedPool();
    const byImei = cleanImei
      ? pool.find((d) => d.trackingCode.trim().toUpperCase() === cleanImei)
      : undefined;
    if (byImei?.deviceName) return byImei.deviceName;

    // 3. Fallback to live InTouch / DB by vehicle number
    const cachedIt = cleanVeh ? inTouchCache.get(cleanVeh)?.data : undefined;
    if (cachedIt?.deviceName) return cachedIt.deviceName;
    const byVeh = cleanVeh
      ? pool.find((d) => normalizeVehicle(d.vehicleNumber) === cleanVeh)
      : undefined;
    return byVeh?.deviceName || '';
  };

  interface MergedGpsRow {
    entityId?: number;
    entityName: string;
    trackingCode: string;
    deviceName: string;
    dbDeviceName?: string;
    gprsTime: string;
    ageText: string;
    isLive: boolean;
    gprsEpochMs: number;
    hasTelemetry: boolean;
    modelUpdated: boolean;
    fromDb: boolean;
    fromInTouch: boolean;
  }

  /**
   * Joins live InTouch candidates with local/Firestore DB rows using:
   * 1) entityId -> 2) trackingCode (IMEI) -> keep unmatched rows from both sources.
   */
  const mergeVehicleGpsRows = (
    dbRows: KawardhaRecord[],
    inTouch: InTouchLiveStatus | null
  ): MergedGpsRow[] => {
    const matchedDbIds = new Set<number>();
    const rows: MergedGpsRow[] = [];

    const liveCandidates: InTouchDeviceCandidate[] =
      inTouch?.candidates && inTouch.candidates.length > 0
        ? inTouch.candidates
        : inTouch?.found
          ? [
              {
                entityName: inTouch.entityName,
                trackingCode: inTouch.trackingCode || '',
                deviceName: inTouch.deviceName,
                gprsTime: inTouch.gprsTime,
                ageText: inTouch.ageText,
                isLive: inTouch.isLive,
                gprsEpochMs: 0,
                source: 'intouch_api',
              },
            ]
          : [];

    for (const c of liveCandidates) {
      const cImei = (c.trackingCode || '').trim().toUpperCase();
      let dbIdx = -1;
      if (c.entityId !== undefined) {
        dbIdx = dbRows.findIndex(
          (d, idx) => !matchedDbIds.has(idx) && d.id && String(d.id) === String(c.entityId)
        );
      }
      if (dbIdx < 0 && cImei) {
        dbIdx = dbRows.findIndex(
          (d, idx) =>
            !matchedDbIds.has(idx) && d.trackingCode.trim().toUpperCase() === cImei
        );
      }
      const dbHit = dbIdx >= 0 ? dbRows[dbIdx] : undefined;
      if (dbIdx >= 0) matchedDbIds.add(dbIdx);

      const resolvedImei = cImei || (dbHit?.trackingCode.trim().toUpperCase() ?? '');
      const resolvedModel = c.deviceName || dbHit?.deviceName || '';
      const dbModel = dbHit?.deviceName || '';
      const modelUpdated = Boolean(
        c.deviceName && dbModel && c.deviceName.toUpperCase() !== dbModel.toUpperCase()
      );

      rows.push({
        entityId: c.entityId,
        entityName: c.entityName || dbHit?.entityName || '',
        trackingCode: resolvedImei,
        deviceName: resolvedModel,
        dbDeviceName: dbModel || undefined,
        gprsTime: c.gprsTime || 'No GPRS time',
        ageText: c.ageText || '',
        isLive: c.isLive,
        gprsEpochMs: c.gprsEpochMs || 0,
        hasTelemetry: true,
        modelUpdated,
        fromDb: Boolean(dbHit),
        fromInTouch: true,
      });
    }

    dbRows.forEach((d, idx) => {
      if (matchedDbIds.has(idx)) return;
      rows.push({
        entityName: d.entityName,
        trackingCode: d.trackingCode.trim().toUpperCase(),
        deviceName: d.deviceName,
        dbDeviceName: d.deviceName,
        gprsTime: '',
        ageText: '',
        isLive: false,
        gprsEpochMs: 0,
        hasTelemetry: false,
        modelUpdated: false,
        fromDb: true,
        fromInTouch: false,
      });
    });

    return rows.sort((a, b) => {
      if (a.isLive !== b.isLive) return a.isLive ? -1 : 1;
      if (a.hasTelemetry !== b.hasTelemetry) return a.hasTelemetry ? -1 : 1;
      return b.gprsEpochMs - a.gprsEpochMs;
    });
  };

  // --- Inline Multi-GPS Live Picker Inside Each Trackolet <app-request-line-editor> ---
  const ensureInlineBar = (card: HTMLElement): HTMLDivElement => {
    let bar = card.querySelector<HTMLDivElement>('.gps-portal-inline-bar');
    if (bar) return bar;
    bar = document.createElement('div');
    bar.className = 'gps-portal-inline-bar';
    bar.style.cssText =
      'margin-top:8px;padding:8px 10px;border-radius:8px;border:1px solid #e2e8f0;background:#f8fafc;display:flex;flex-direction:column;gap:6px;font-size:11.5px;color:#334155;';
    card.appendChild(bar);
    return bar;
  };

  const renderInlineBar = (
    card: HTMLElement,
    vehNorm: string,
    dbRows: KawardhaRecord[],
    imeiActionMsg: string,
    inTouch: InTouchLiveStatus | null,
    checkingInTouch: boolean,
    imeiOnly?: string
  ) => {
    const bar = ensureInlineBar(card);
    const hasVeh = Boolean(vehNorm && vehNorm.length >= 4);
    const hasImei = Boolean(imeiOnly && imeiOnly.length >= 14);
    if (!hasVeh && !hasImei) {
      bar.style.display = 'none';
      return;
    }

    bar.style.display = 'flex';
    bar.innerHTML = '';

    const mergedRows = mergeVehicleGpsRows(dbRows, inTouch);
    const currentSelectedImei = getCardSelectedImei(card).trim().toUpperCase();

    // Top summary row + Check InTouch button
    const topRow = document.createElement('div');
    topRow.style.cssText =
      'display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:6px;';

    const topLeft = document.createElement('div');
    topLeft.style.cssText = 'display:flex;flex-wrap:wrap;align-items:center;gap:6px;';

    const countChip = document.createElement('span');
    countChip.style.cssText =
      'padding:2px 6px;border-radius:4px;background:#ffffff;border:1px solid #cbd5e1;font-weight:600;color:#0f172a;';
    if (mergedRows.length > 1) {
      const liveCnt = mergedRows.filter((r) => r.isLive).length;
      countChip.textContent = checkingInTouch
        ? `${mergedRows.length} GPS units · checking live...`
        : `${mergedRows.length} GPS units (${liveCnt} live)`;
    } else if (mergedRows.length === 1) {
      countChip.textContent = imeiActionMsg || (mergedRows[0].fromInTouch ? 'InTouch' : 'DB');
    } else if (checkingInTouch) {
      countChip.textContent = 'Checking InTouch...';
    } else {
      countChip.textContent = inTouch?.message || 'Not in local DB or InTouch';
    }
    topLeft.appendChild(countChip);

    if (checkingInTouch) {
      const spinBadge = document.createElement('span');
      spinBadge.style.cssText =
        'padding:2px 7px;border-radius:4px;background:#f1f5f9;border:1px solid #cbd5e1;color:#475569;';
      spinBadge.textContent = 'GPRS: Checking...';
      topLeft.appendChild(spinBadge);
    } else if (inTouch && !inTouch.found && mergedRows.length === 0) {
      const errBadge = document.createElement('span');
      errBadge.style.cssText =
        'padding:2px 7px;border-radius:4px;background:#ffffff;border:1px solid #e2e8f0;color:#64748b;';
      errBadge.textContent = inTouch.message || 'Not found in InTouch';
      topLeft.appendChild(errBadge);
    }

    const actions = document.createElement('div');
    actions.style.cssText = 'display:flex;align-items:center;gap:6px;';

    const checkBtn = document.createElement('button');
    checkBtn.type = 'button';
    checkBtn.textContent = 'Check InTouch';
    checkBtn.style.cssText =
      'height:24px;padding:0 8px;border-radius:5px;border:1px solid #cbd5e1;background:#ffffff;color:#334155;font-size:11px;font-weight:500;cursor:pointer;';
    checkBtn.addEventListener('click', () => {
      if (vehNorm) inTouchCache.delete(vehNorm);
      if (imeiOnly) inTouchCache.delete(`IMEI:${imeiOnly}`);
      void runInTouchCheckForCard(card, vehNorm, dbRows, imeiActionMsg, imeiOnly);
    });
    actions.appendChild(checkBtn);

    topRow.appendChild(topLeft);
    topRow.appendChild(actions);
    bar.appendChild(topRow);

    // Compact row per GPS unit (handles 1, 2, 3, 4+ GPS devices cleanly)
    if (mergedRows.length > 0) {
      const list = document.createElement('div');
      list.style.cssText = 'display:flex;flex-direction:column;gap:4px;';

      for (const row of mergedRows) {
        const isSelected = Boolean(
          row.trackingCode && currentSelectedImei === row.trackingCode.toUpperCase()
        );
        const item = document.createElement('div');
        item.style.cssText = row.hasTelemetry
          ? row.isLive
            ? 'display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:6px;padding:5px 8px;border-radius:6px;background:#f0fdf4;border:1px solid #86efac;'
            : 'display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:6px;padding:5px 8px;border-radius:6px;background:#fef2f2;border:1px solid #fecaca;'
          : 'display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:6px;padding:5px 8px;border-radius:6px;background:#ffffff;border:1px solid #e2e8f0;';

        const info = document.createElement('div');
        info.style.cssText = 'display:flex;flex-wrap:wrap;align-items:center;gap:6px;';

        const statusTag = document.createElement('span');
        if (row.hasTelemetry) {
          statusTag.style.cssText = row.isLive
            ? 'font-weight:700;color:#15803d;'
            : 'font-weight:600;color:#dc2626;';
          const dotChar = row.isLive ? '●' : '○';
          const verdict = row.isLive ? 'LIVE' : 'STALE';
          const age = row.ageText ? ` (${row.ageText})` : '';
          statusTag.textContent = `${dotChar} ${verdict} ${row.gprsTime}${age}`;
        } else {
          statusTag.style.cssText = 'color:#64748b;';
          statusTag.textContent = 'DB only';
        }
        info.appendChild(statusTag);

        if (row.deviceName) {
          const modelSpan = document.createElement('span');
          modelSpan.style.cssText =
            'font-family:monospace;font-weight:600;color:#0f172a;background:#ffffff;border:1px solid #e2e8f0;padding:1px 5px;border-radius:4px;';
          modelSpan.textContent = row.deviceName;
          info.appendChild(modelSpan);
        }

        if (row.modelUpdated && row.dbDeviceName) {
          const updTag = document.createElement('span');
          updTag.style.cssText = 'font-size:10.5px;color:#b45309;';
          updTag.title = `Previous DB model: ${row.dbDeviceName}`;
          updTag.textContent = '(updated)';
          info.appendChild(updTag);
        }

        if (row.trackingCode) {
          const imeiSpan = document.createElement('span');
          imeiSpan.style.cssText = 'font-family:monospace;color:#334155;';
          imeiSpan.textContent = row.trackingCode;
          info.appendChild(imeiSpan);
        }

        item.appendChild(info);

        if (row.trackingCode) {
          const pickBtn = document.createElement('button');
          pickBtn.type = 'button';
          if (isSelected) {
            pickBtn.textContent = 'Selected';
            pickBtn.disabled = true;
            pickBtn.style.cssText =
              'height:22px;padding:0 8px;border-radius:4px;border:1px solid #16a34a;background:#dcfce7;color:#15803d;font-size:11px;font-weight:600;cursor:default;';
          } else {
            pickBtn.textContent = mergedRows.length > 1 ? 'Use This' : `Use IMEI`;
            pickBtn.style.cssText =
              'height:22px;padding:0 8px;border-radius:4px;border:1px solid #0f172a;background:#0f172a;color:#ffffff;font-size:11px;font-weight:500;cursor:pointer;';
            pickBtn.addEventListener('click', () => {
              fillCardImei(card, row.trackingCode);
              cardAutoImei.set(card, row.trackingCode);
              const { imeiInput } = getCardInputs(card);
              if (imeiInput) imeiInput.dataset.gpsAutoImei = row.trackingCode;
              renderInlineBar(card, vehNorm, dbRows, 'IMEI selected', inTouch, false, imeiOnly);
            });
          }
          item.appendChild(pickBtn);
        }

        list.appendChild(item);
      }

      bar.appendChild(list);
    }
  };

  const maybeAutoSelectBestGps = (
    card: HTMLElement,
    dbRows: KawardhaRecord[],
    inTouch: InTouchLiveStatus | null
  ): string => {
    const currImei = getCardSelectedImei(card).trim().toUpperCase();
    const prevAuto = (cardAutoImei.get(card) ?? '').trim().toUpperCase();
    const canAutoFill = !currImei || (Boolean(prevAuto) && currImei === prevAuto);
    if (!canAutoFill) return '';

    const merged = mergeVehicleGpsRows(dbRows, inTouch).filter((r) => Boolean(r.trackingCode));
    if (merged.length === 0) return '';

    let pick: MergedGpsRow | undefined;
    if (merged.length === 1) {
      pick = merged[0];
    } else {
      const liveRows = merged.filter((r) => r.isLive);
      if (liveRows.length === 1) {
        pick = liveRows[0];
      }
    }

    if (pick?.trackingCode) {
      if (currImei !== pick.trackingCode.toUpperCase()) {
        fillCardImei(card, pick.trackingCode);
        cardAutoImei.set(card, pick.trackingCode);
        const { imeiInput } = getCardInputs(card);
        if (imeiInput) imeiInput.dataset.gpsAutoImei = pick.trackingCode;
      }
      return pick.isLive ? 'Live GPS auto-filled' : 'IMEI auto-filled';
    }
    return '';
  };

  const runInTouchCheckForCard = async (
    card: HTMLElement,
    vehNorm: string,
    dbRows: KawardhaRecord[],
    imeiActionMsg: string,
    imeiOnly?: string
  ) => {
    const cacheKey = vehNorm || `IMEI:${imeiOnly}`;
    const cached = inTouchCache.get(cacheKey);
    if (cached && Date.now() - cached.ts < 30000) {
      const autoMsg = vehNorm ? maybeAutoSelectBestGps(card, dbRows, cached.data) : '';
      renderInlineBar(card, vehNorm, dbRows, autoMsg || imeiActionMsg, cached.data, false, imeiOnly);
      return;
    }

    renderInlineBar(card, vehNorm, dbRows, imeiActionMsg, null, true, imeiOnly);
    try {
      const currCardImei = getCardSelectedImei(card).trim();
      const res = vehNorm
        ? await sendExtMessage<InTouchLiveStatus>({
            type: 'CHECK_INTOUCH_STATUS',
            vehicleNumber: vehNorm,
            ...(currCardImei.length >= 14 ? { imei: currCardImei } : {}),
          })
        : await sendExtMessage<InTouchLiveStatus>({
            type: 'CHECK_INTOUCH_IMEI',
            imei: imeiOnly,
          });
      inTouchCache.set(cacheKey, { ts: Date.now(), data: res });

      const { vehicleInput } = getCardInputs(card);
      const stillMatchesVeh = vehNorm && normalizeVehicle(vehicleInput?.value ?? '') === vehNorm;
      const stillMatchesImei =
        !vehNorm && imeiOnly && getCardSelectedImei(card).trim().toUpperCase() === imeiOnly;

      if (stillMatchesVeh || stillMatchesImei) {
        const autoMsg = stillMatchesVeh ? maybeAutoSelectBestGps(card, dbRows, res) : '';
        renderInlineBar(card, vehNorm, dbRows, autoMsg || imeiActionMsg, res, false, imeiOnly);
      }
    } catch (err) {
      renderInlineBar(
        card,
        vehNorm,
        dbRows,
        imeiActionMsg,
        {
          found: false,
          isListView: false,
          vehicleNumber: vehNorm,
          entityName: '',
          deviceName: '',
          gprsTime: '',
          ageText: '',
          isLive: false,
          message: err instanceof Error ? err.message : 'InTouch check failed',
          candidates: [],
        },
        false,
        imeiOnly
      );
    }
  };

  const handleVehicleInputChange = (card: HTMLElement) => {
    const { vehicleInput } = getCardInputs(card);
    if (!vehicleInput) return;
    const vehNorm = normalizeVehicle(vehicleInput.value);

    const existingTimer = debounceTimers.get(card);
    if (existingTimer) window.clearTimeout(existingTimer);

    if (vehNorm.length < 6) {
      renderInlineBar(card, vehNorm, [], '', null, false);
      return;
    }

    const dbRows = findAllByVehicle(vehNorm);
    const cached = inTouchCache.get(vehNorm);
    const freshCache = cached && Date.now() - cached.ts < 30000 ? cached.data : null;

    // Only auto-fill immediately before InTouch returns if there is exactly 1 DB record
    const imeiActionMsg =
      dbRows.length === 1 || freshCache
        ? maybeAutoSelectBestGps(card, dbRows, freshCache)
        : '';

    renderInlineBar(card, vehNorm, dbRows, imeiActionMsg, freshCache, false);

    if (vehNorm.length >= 8) {
      const tid = window.setTimeout(() => {
        void runInTouchCheckForCard(card, vehNorm, dbRows, imeiActionMsg);
      }, 480);
      debounceTimers.set(card, tid);
    }
  };

  const handleImeiInputChange = (card: HTMLElement, imeiVal: string) => {
    const cleanImei = imeiVal.trim().toUpperCase();
    const { vehicleInput } = getCardInputs(card);
    const vehNorm = normalizeVehicle(vehicleInput?.value ?? '');
    if (vehNorm.length >= 6) return; // Vehicle check already includes IMEI

    const existingTimer = debounceTimers.get(card);
    if (existingTimer) window.clearTimeout(existingTimer);

    if (!/^\d{15}$/.test(cleanImei)) return;

    const dbRows = getMergedPool().filter(
      (d) => d.trackingCode.trim().toUpperCase() === cleanImei
    );
    const tid = window.setTimeout(() => {
      void runInTouchCheckForCard(card, '', dbRows, 'IMEI Lookup', cleanImei);
    }, 520);
    debounceTimers.set(card, tid);
  };

  // --- Vehicle Number Autocomplete Dropdown (Kawardha DB + 28k InTouch Vehicles) ---
  interface VehicleSuggestion {
    vehicleNumber: string;
    deviceCount: number;
    source: 'db' | 'intouch';
  }

  let acMenu: HTMLDivElement | null = null;
  let acAnchorInput: HTMLInputElement | null = null;
  let acAnchorCard: HTMLElement | null = null;
  let acItems: VehicleSuggestion[] = [];
  let acActiveIdx = -1;
  let acReqSeq = 0;

  const hideAcMenu = () => {
    if (acMenu) acMenu.style.display = 'none';
    acItems = [];
    acActiveIdx = -1;
    acAnchorInput = null;
    acAnchorCard = null;
  };

  const ensureAcMenu = (): HTMLDivElement => {
    if (acMenu) return acMenu;
    acMenu = document.createElement('div');
    acMenu.id = 'gps-portal-veh-ac';
    acMenu.style.cssText =
      'position:fixed;z-index:2147483646;display:none;max-height:260px;overflow-y:auto;background:#ffffff;border:1px solid #cbd5e1;border-radius:8px;box-shadow:0 10px 28px rgba(0,0,0,0.16);padding:4px;font-family:"Inter","Segoe UI",system-ui,sans-serif;';
    document.body.appendChild(acMenu);
    return acMenu;
  };

  const positionAcMenu = (input: HTMLInputElement) => {
    const menu = ensureAcMenu();
    const r = input.getBoundingClientRect();
    menu.style.left = `${Math.max(8, r.left)}px`;
    menu.style.top = `${r.bottom + 4}px`;
    menu.style.width = `${Math.max(240, r.width)}px`;
  };

  const applyAcSelection = (item: VehicleSuggestion) => {
    if (!acAnchorInput || !acAnchorCard) return;
    const input = acAnchorInput;
    const card = acAnchorCard;
    hideAcMenu();
    setAngularInputValue(input, item.vehicleNumber);
    handleVehicleInputChange(card);
  };

  const renderAcMenu = () => {
    const menu = ensureAcMenu();
    if (!acAnchorInput || acItems.length === 0) {
      menu.style.display = 'none';
      return;
    }
    positionAcMenu(acAnchorInput);
    menu.innerHTML = '';

    acItems.forEach((item, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      const isAct = idx === acActiveIdx;
      btn.style.cssText = `width:100%;display:flex;align-items:center;justify-content:space-between;gap:8px;padding:6px 8px;border:none;border-radius:6px;background:${isAct ? '#f1f5f9' : '#ffffff'};color:#0f172a;font-size:12px;cursor:pointer;text-align:left;`;

      const plate = document.createElement('span');
      plate.style.cssText = 'font-family:"Consolas","JetBrains Mono",monospace;font-weight:600;';
      plate.textContent = item.vehicleNumber;
      btn.appendChild(plate);

      const meta = document.createElement('span');
      meta.style.cssText = 'display:inline-flex;align-items:center;gap:4px;font-size:10.5px;';
      if (item.deviceCount > 1) {
        const multiTag = document.createElement('span');
        multiTag.style.cssText =
          'padding:1px 5px;border-radius:4px;background:#fffbeb;border:1px solid #fde68a;color:#b45309;font-weight:600;';
        multiTag.textContent = `${item.deviceCount} GPS`;
        meta.appendChild(multiTag);
      }
      const srcTag = document.createElement('span');
      srcTag.style.cssText =
        item.source === 'db'
          ? 'padding:1px 5px;border-radius:4px;background:#ecfdf5;border:1px solid #a7f3d0;color:#047857;'
          : 'padding:1px 5px;border-radius:4px;background:#f8fafc;border:1px solid #e2e8f0;color:#64748b;';
      srcTag.textContent = item.source === 'db' ? 'DB' : 'InTouch';
      meta.appendChild(srcTag);
      btn.appendChild(meta);

      btn.addEventListener('mouseenter', () => {
        acActiveIdx = idx;
        renderAcMenu();
      });
      btn.addEventListener('mousedown', (ev) => {
        ev.preventDefault();
        applyAcSelection(item);
      });
      menu.appendChild(btn);
    });

    menu.style.display = 'block';
  };

  const buildLocalDbSuggestions = (normQ: string): VehicleSuggestion[] => {
    const counts = new Map<string, number>();
    for (const rec of getMergedPool()) {
      const v = normalizeVehicle(rec.vehicleNumber);
      if (!v) continue;
      counts.set(v, (counts.get(v) ?? 0) + 1);
    }
    const exact: VehicleSuggestion[] = [];
    const prefix: VehicleSuggestion[] = [];
    const suffix: VehicleSuggestion[] = [];
    const contains: VehicleSuggestion[] = [];
    for (const [veh, deviceCount] of counts.entries()) {
      const entry: VehicleSuggestion = { vehicleNumber: veh, deviceCount, source: 'db' };
      if (veh === normQ) exact.push(entry);
      else if (veh.startsWith(normQ)) prefix.push(entry);
      else if (veh.endsWith(normQ)) suffix.push(entry);
      else if (veh.includes(normQ)) contains.push(entry);
    }
    return [...exact, ...prefix, ...suffix, ...contains].slice(0, 10);
  };

  const updateVehicleAutocomplete = (card: HTMLElement, input: HTMLInputElement) => {
    const q = normalizeVehicle(input.value);
    if (q.length < 2) {
      hideAcMenu();
      return;
    }

    acAnchorInput = input;
    acAnchorCard = card;
    const mySeq = ++acReqSeq;

    const localList = buildLocalDbSuggestions(q);
    // Hide menu if the only match is already the exact typed plate
    if (localList.length === 1 && localList[0].vehicleNumber === q) {
      acItems = [];
      renderAcMenu();
    } else {
      acItems = localList.slice(0, 12);
      acActiveIdx = acItems.length > 0 ? 0 : -1;
      renderAcMenu();
    }

    void sendExtMessage<Array<{ vehicleNumber: string; deviceCount: number }>>({
      type: 'SEARCH_VEHICLES',
      query: q,
      limit: 12,
    })
      .then((remoteList) => {
        if (mySeq !== acReqSeq || acAnchorInput !== input) return;
        const merged = new Map<string, VehicleSuggestion>();
        for (const l of localList) merged.set(l.vehicleNumber, l);
        for (const r of remoteList ?? []) {
          const existing = merged.get(r.vehicleNumber);
          if (existing) {
            existing.deviceCount = Math.max(existing.deviceCount, r.deviceCount);
          } else {
            merged.set(r.vehicleNumber, {
              vehicleNumber: r.vehicleNumber,
              deviceCount: r.deviceCount,
              source: 'intouch',
            });
          }
        }
        const finalItems = Array.from(merged.values()).slice(0, 12);
        if (finalItems.length === 1 && finalItems[0].vehicleNumber === q) {
          hideAcMenu();
          return;
        }
        acItems = finalItems;
        acActiveIdx = acItems.length > 0 ? 0 : -1;
        renderAcMenu();
      })
      .catch(() => {
        // ignore if extension reloaded or index not warmed yet
      });
  };

  // Event delegation across all Trackolet Vehicle cards (handles + Add vehicle dynamically)
  document.addEventListener(
    'input',
    (e) => {
      const target = e.target;
      if (!(target instanceof HTMLInputElement)) return;
      const card = target.closest('app-request-line-editor') as HTMLElement | null;
      if (!card) return;
      const { vehicleInput, imeiInput } = getCardInputs(card);
      if (target === vehicleInput) {
        updateVehicleAutocomplete(card, vehicleInput);
        handleVehicleInputChange(card);
      } else if (target === imeiInput) {
        if (imeiInput.value !== imeiInput.dataset.gpsAutoImei) {
          delete imeiInput.dataset.gpsAutoImei;
          cardAutoImei.delete(card);
        }
        handleImeiInputChange(card, imeiInput.value);
      }
    },
    true
  );

  document.addEventListener(
    'keydown',
    (e) => {
      if (!acMenu || acMenu.style.display !== 'block' || acItems.length === 0) return;
      if (e.target !== acAnchorInput) return;
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        acActiveIdx = (acActiveIdx + 1) % acItems.length;
        renderAcMenu();
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        acActiveIdx = (acActiveIdx - 1 + acItems.length) % acItems.length;
        renderAcMenu();
      } else if (e.key === 'Enter' && acActiveIdx >= 0 && acItems[acActiveIdx]) {
        e.preventDefault();
        e.stopPropagation();
        applyAcSelection(acItems[acActiveIdx]);
      } else if (e.key === 'Escape') {
        hideAcMenu();
      }
    },
    true
  );

  document.addEventListener(
    'focusout',
    (e) => {
      if (e.target === acAnchorInput) {
        window.setTimeout(hideAcMenu, 140);
      }
    },
    true
  );

  window.addEventListener(
    'scroll',
    () => {
      if (acMenu?.style.display === 'block' && acAnchorInput) {
        positionAcMenu(acAnchorInput);
      }
    },
    true
  );
  window.addEventListener('resize', () => {
    if (acMenu?.style.display === 'block' && acAnchorInput) {
      positionAcMenu(acAnchorInput);
    }
  });

  // Also scan existing vehicle cards when page loads/re-renders
  const scanExistingCards = () => {
    for (const card of getVehicleEditorCards()) {
      const { vehicleInput } = getCardInputs(card);
      if (vehicleInput && normalizeVehicle(vehicleInput.value).length >= 6) {
        handleVehicleInputChange(card);
      }
    }
  };

  // --- Drawer Helpers ---
  const showStatus = (text: string, type: 'ok' | 'err') => {
    extMsg.textContent = text;
    extMsg.className = `status ${type}`;
  };

  const clearStatus = () => {
    extMsg.className = 'status hidden';
  };

  const updateTotals = () => {
    const isMiller = inpCat.value === 'rice_miller';
    const rate = isMiller ? settings.riceMillerRate : settings.truckOwnerRate;
    const total = drawerVehicles.length * rate;
    sumRate.textContent = `₹${rate}`;
    sumTotal.textContent = `₹${total}`;
    vehCount.textContent = String(drawerVehicles.length);

    const paidCnt = drawerVehicles.filter((v) => v.paymentStatus === 'paid').length;
    const unpaidCnt = drawerVehicles.length - paidCnt;
    if (drawerVehicles.length > 1 && paidCnt > 0 && unpaidCnt > 0) {
      btnSyncMarked.classList.remove('hidden');
      btnSyncMarked.textContent = `Attach & Sync (${paidCnt} Paid · ${unpaidCnt} Unpaid)`;
    } else {
      btnSyncMarked.classList.add('hidden');
    }
  };

  const renderVehicles = () => {
    vehList.innerHTML = '';
    if (drawerVehicles.length === 0) {
      vehList.innerHTML =
        '<div style="padding:12px;text-align:center;color:#71717a;font-size:12px;">Enter Vehicle No &amp; IMEI in Trackolet, then click Read Form.</div>';
      updateTotals();
      return;
    }
    drawerVehicles.forEach((v, idx) => {
      const isPaid = v.paymentStatus === 'paid';
      const item = document.createElement('div');
      item.className = 'veh-item';
      item.innerHTML = `
        <div class="veh-meta" style="align-items:center;gap:6px;">
          <span>#${idx + 1} ${v.vehicleNumber || '-'}</span>
          <button type="button" class="pay-pill" data-idx="${idx}" style="height:20px;padding:0 7px;border-radius:4px;font-size:10.5px;font-weight:600;cursor:pointer;border:1px solid ${isPaid ? '#4ade80' : '#fde68a'};background:${isPaid ? '#dcfce7' : '#fffbeb'};color:${isPaid ? '#15803d' : '#b45309'};">${isPaid ? 'Paid' : 'Unpaid'}</button>
        </div>
        <div>
          <input data-idx="${idx}" class="inp mono imei-inp" value="${v.serialNumber.replace(/"/g, '&quot;')}" placeholder="15-digit IMEI" />
        </div>
        <div>
          <input data-idx="${idx}" class="inp mono dev-inp" value="${v.deviceName.replace(/"/g, '&quot;')}" placeholder="Device Name" />
        </div>
      `;
      const payBtn = item.querySelector('.pay-pill') as HTMLButtonElement;
      const imeiInp = item.querySelector('.imei-inp') as HTMLInputElement;
      const devInput = item.querySelector('.dev-inp') as HTMLInputElement;
      payBtn.addEventListener('click', () => {
        drawerVehicles[idx].paymentStatus =
          drawerVehicles[idx].paymentStatus === 'paid' ? 'unpaid' : 'paid';
        renderVehicles();
      });
      imeiInp.addEventListener('input', () => {
        const clean = imeiInp.value.trim();
        drawerVehicles[idx].serialNumber = clean;
        if (!drawerVehicles[idx].deviceName) {
          const devName = lookupDeviceName(clean, drawerVehicles[idx].vehicleNumber);
          if (devName) {
            drawerVehicles[idx].deviceName = devName;
            devInput.value = devName;
          }
        }
      });
      devInput.addEventListener('input', () => {
        drawerVehicles[idx].deviceName = devInput.value.trim();
      });
      vehList.appendChild(item);
    });
    updateTotals();
  };

  const syncFromTrackoletDom = () => {
    clearStatus();
    const extracted = extractTrackoletForm();
    inpCat.value = extracted.isMiller ? 'rice_miller' : 'truck_owner';
    if (extracted.millerCode) {
      inpMillerId.value = extracted.millerCode;
    } else if (!extracted.isMiller && !inpMillerId.value) {
      inpMillerId.value = settings.truckOwnerDefaultIdLabel;
    }

    const matchedMill = mills.find(
      (m) => m.millerId.toUpperCase() === inpMillerId.value.trim().toUpperCase()
    );
    if (extracted.fetchedPartyName) {
      inpName.value = extracted.fetchedPartyName;
    } else if (matchedMill?.millName && !inpName.value) {
      inpName.value = matchedMill.millName;
    }
    if (matchedMill?.defaultWhatsapp && !inpPhone.value) {
      inpPhone.value = matchedMill.defaultWhatsapp;
    }

    // Preserve per-vehicle Paid/Unpaid toggles when re-reading the same form
    const prevPayByKey = new Map<string, 'paid' | 'unpaid'>();
    for (const prev of drawerVehicles) {
      if (prev.vehicleNumber) prevPayByKey.set(`V:${prev.vehicleNumber}`, prev.paymentStatus);
      if (prev.serialNumber) prevPayByKey.set(`I:${prev.serialNumber}`, prev.paymentStatus);
    }

    drawerVehicles = extracted.vehicles.map((ev) => {
      const resolvedImei = ev.imei || findByVehicle(ev.vehicleNumber)?.trackingCode || '';
      const keptPay =
        prevPayByKey.get(`I:${resolvedImei}`) ??
        prevPayByKey.get(`V:${ev.vehicleNumber}`) ??
        'unpaid';
      return {
        vehicleNumber: ev.vehicleNumber,
        serialNumber: resolvedImei,
        deviceName: lookupDeviceName(resolvedImei, ev.vehicleNumber),
        paymentStatus: keptPay,
      };
    });
    renderVehicles();
  };

  const loadCloudContext = async () => {
    try {
      const auth = await sendExtMessage<{ signedIn: boolean; email: string | null }>({
        type: 'GET_AUTH_STATUS',
      });
      signedIn = auth.signedIn;
      if (signedIn) {
        authBadge.textContent = 'Synced';
        authBadge.className = 'badge ok';
        dot.className = 'dot';
        const data = await sendExtMessage<{
          mills: MillProfileRecord[];
          customDevices: KawardhaRecord[];
          settings: PortalSettingsRecord | null;
        }>({ type: 'LOAD_WORKSPACE_DATA' });
        mills = data.mills ?? [];
        customDevices = data.customDevices ?? [];
        if (data.settings) {
          settings = { ...DEFAULT_SETTINGS, ...data.settings };
        }
        syncFromTrackoletDom();
        scanExistingCards();
      } else {
        authBadge.textContent = 'Sign in at icon';
        authBadge.className = 'badge warn';
        dot.className = 'dot warn';
      }
    } catch {
      authBadge.textContent = 'Offline mode';
      authBadge.className = 'badge warn';
      dot.className = 'dot warn';
    }
  };

  const resolveLetterheadImage = (): { imageUrl: string; topMarginMm: number } => {
    if (inpLhMode.value === 'blank') {
      return { imageUrl: '', topMarginMm: 74 };
    }
    if (inpLhMode.value === 'custom' && customUploadedImage) {
      return { imageUrl: customUploadedImage, topMarginMm: 74 };
    }
    const isMiller = inpCat.value === 'rice_miller';
    if (isMiller) {
      if (customUploadedImage) return { imageUrl: customUploadedImage, topMarginMm: 74 };
      const matched = mills.find(
        (m) => m.millerId.toUpperCase() === inpMillerId.value.trim().toUpperCase()
      );
      return {
        imageUrl: matched?.letterheadImageDataUrl ?? '',
        topMarginMm: matched?.topMarginMm ?? 74,
      };
    }
    return {
      imageUrl: settings.truckOwnerLetterheadUrl || '',
      topMarginMm: settings.truckOwnerTopMarginMm || 74,
    };
  };

  const generatePng = async (): Promise<Blob> => {
    const category = inpCat.value as 'rice_miller' | 'truck_owner';
    const { imageUrl, topMarginMm } = resolveLetterheadImage();
    return renderExtensionLetterheadPng({
      category,
      millerId: inpMillerId.value.trim().toUpperCase(),
      letterheadImageDataUrl: imageUrl,
      topMarginMm,
      createdAt: new Date().toISOString(),
      vehicles: drawerVehicles,
      dmoOfficeLine1: settings.dmoOfficeLine1,
      dmoOfficeLine2: settings.dmoOfficeLine2,
      dmoSubject: settings.dmoSubject,
      gpsProviderName: settings.gpsProviderName,
      truckOwnerDefaultIdLabel: settings.truckOwnerDefaultIdLabel,
    });
  };

  const handleAttachAndSync = async (mode: 'paid' | 'unpaid' | 'keep') => {
    clearStatus();
    if (drawerVehicles.length === 0) {
      syncFromTrackoletDom();
      if (drawerVehicles.length === 0) {
        showStatus('No vehicles found in Trackolet form yet.', 'err');
        return;
      }
    }
    const category = inpCat.value as 'rice_miller' | 'truck_owner';
    const millerIdClean = inpMillerId.value.trim().toUpperCase();
    if (category === 'rice_miller' && !millerIdClean) {
      showStatus('Enter Miller ID first.', 'err');
      return;
    }

    if (mode === 'paid' || mode === 'unpaid') {
      drawerVehicles = drawerVehicles.map((v) => ({ ...v, paymentStatus: mode }));
      renderVehicles();
    }

    btnPaid.disabled = true;
    btnUnpaid.disabled = true;
    btnSyncMarked.disabled = true;

    try {
      const pngBlob = await generatePng();
      const filename =
        category === 'rice_miller'
          ? `miller-${millerIdClean || 'letterhead'}.png`
          : `truck-owner-${Date.now()}.png`;

      const attached = attachPngToTrackolet(pngBlob, filename);

      if (!signedIn) {
        showStatus(
          attached
            ? 'Letterhead PNG attached to Trackolet! (Sign in via toolbar icon to also save to Firestore.)'
            : 'Could not find Trackolet file input — use Download PNG below.',
          attached ? 'ok' : 'err'
        );
        return;
      }

      const now = new Date();
      const nowIso = now.toISOString();
      const rate = category === 'rice_miller' ? settings.riceMillerRate : settings.truckOwnerRate;
      const partyName =
        inpName.value.trim() || (category === 'rice_miller' ? `Mill ${millerIdClean}` : 'Truck Owner');
      const phone = inpPhone.value.replace(/\D/g, '').slice(-10);

      let millProfilePayload: Record<string, unknown> | undefined;
      let millProfileId: string | null = null;

      if (category === 'rice_miller') {
        const existing = mills.find((m) => m.millerId.toUpperCase() === millerIdClean);
        millProfileId = existing?.id ?? createUuid();
        const { imageUrl, topMarginMm } = resolveLetterheadImage();
        millProfilePayload = {
          id: millProfileId,
          millName: partyName,
          millerId: millerIdClean,
          letterheadImageDataUrl: imageUrl,
          letterheadMode: 'full_page',
          topMarginMm,
          letterheadHasSignature: true,
          defaultContactName: '',
          defaultWhatsapp: phone || existing?.defaultWhatsapp || '',
          createdAt: existing?.createdAt || nowIso,
        };
      }

      const vehiclesWithIds = drawerVehicles.map((v) => ({
        id: createUuid(),
        vehicleNumber: v.vehicleNumber,
        serialNumber: v.serialNumber,
        deviceName: v.deviceName || '-',
        paymentStatus: v.paymentStatus,
      }));

      const allPaid = vehiclesWithIds.every((v) => v.paymentStatus === 'paid');
      const paidCnt = vehiclesWithIds.filter((v) => v.paymentStatus === 'paid').length;
      const summaryPayment: 'paid' | 'unpaid' = allPaid ? 'paid' : 'unpaid';

      // Reuse the same submission ID when re-clicking Attach & Sync on the same form (prevents duplicates!)
      const isUpdate = Boolean(activeSubmissionId);
      const submissionId = activeSubmissionId ?? createUuid();
      activeSubmissionId = submissionId;

      const batchWindow =
        category === 'rice_miller'
          ? 'immediate'
          : now.getHours() < 14
            ? 'batch_1_2pm'
            : 'batch_2_6pm';

      const submissionPayload: Record<string, unknown> = {
        id: submissionId,
        category,
        customerName: partyName,
        whatsappNumber: phone,
        millProfileId,
        ...(category === 'rice_miller' ? { millNameSnapshot: partyName } : {}),
        millerId: millerIdClean || settings.truckOwnerDefaultIdLabel,
        ratePerVehicle: rate,
        totalAmount: vehiclesWithIds.length * rate,
        batchWindow,
        status: 'sent',
        paymentStatus: summaryPayment,
        ...(allPaid ? { paidAt: nowIso } : {}),
        createdAt: nowIso,
        vehicles: vehiclesWithIds,
      };

      const devicePayloads = vehiclesWithIds.map((v) => ({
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

      await sendExtMessage({
        type: 'SYNC_SUBMISSION',
        millProfile: millProfilePayload,
        submission: submissionPayload,
        devices: devicePayloads,
      });

      customDevices = [...(devicePayloads as KawardhaRecord[]), ...customDevices];

      const paySummary =
        paidCnt === vehiclesWithIds.length
          ? 'ALL PAID'
          : paidCnt === 0
            ? 'UNPAID'
            : `${paidCnt}/${vehiclesWithIds.length} PAID`;

      showStatus(
        attached
          ? `${isUpdate ? 'Updated existing entry' : 'Saved'} (${paySummary}) & attached letterhead!`
          : `${isUpdate ? 'Updated existing entry' : 'Saved'} (${paySummary}) — click Download PNG if needed.`,
        attached ? 'ok' : 'err'
      );
    } catch (err) {
      showStatus(err instanceof Error ? err.message : 'Sync failed', 'err');
    } finally {
      btnPaid.disabled = false;
      btnUnpaid.disabled = false;
      btnSyncMarked.disabled = false;
    }
  };

  const resetDrawerForm = (notice?: string) => {
    inpMillerId.value = '';
    inpName.value = '';
    inpPhone.value = '';
    drawerVehicles = [];
    activeSubmissionId = null;
    clearCustomLetterhead();
    renderVehicles();
    if (notice) showStatus(notice, 'ok');
    else clearStatus();
  };

  pill.addEventListener('click', () => {
    pill.classList.add('hidden');
    drawer.classList.remove('hidden');
    void loadCloudContext();
    syncFromTrackoletDom();
  });

  btnClose.addEventListener('click', () => {
    drawer.classList.add('hidden');
    pill.classList.remove('hidden');
  });

  btnRead.addEventListener('click', syncFromTrackoletDom);
  btnClear.addEventListener('click', () => resetDrawerForm('Cleared for next entry.'));
  inpCat.addEventListener('change', updateTotals);

  // Auto-clear extension drawer shortly after user clicks Trackolet's "Send to admin" button
  document.addEventListener(
    'click',
    (e) => {
      const target = e.target as HTMLElement | null;
      const btn = target?.closest('button');
      if (!btn || host.contains(btn)) return;
      const label = (btn.textContent ?? '').replace(/\s+/g, ' ').trim().toLowerCase();
      if (label === 'send to admin') {
        window.setTimeout(() => {
          resetDrawerForm('Sent to admin — form cleared for next entry.');
        }, 700);
      }
    },
    true
  );

  const applyLetterheadFile = async (file: File) => {
    if (!file.type.startsWith('image/')) {
      showStatus('Please drop a JPG or PNG letterhead image.', 'err');
      return;
    }
    customUploadedImage = await compressFileToDataUrl(file);
    inpLhMode.value = 'custom';
    lhThumb.src = customUploadedImage;
    lhThumb.classList.remove('hidden');
    btnLhClear.classList.remove('hidden');
    lhDropTitle.textContent = file.name || 'Custom letterhead ready';
    lhDropSub.textContent = 'Drop another image to replace';
    showStatus('Custom letterhead loaded for this submission.', 'ok');
  };

  const clearCustomLetterhead = (e?: Event) => {
    e?.preventDefault();
    e?.stopPropagation();
    customUploadedImage = '';
    if (inpLhMode.value === 'custom') inpLhMode.value = 'auto';
    lhThumb.src = '';
    lhThumb.classList.add('hidden');
    btnLhClear.classList.add('hidden');
    lhDropTitle.textContent = 'Drop mill letterhead image here';
    lhDropSub.textContent = 'or click to choose JPG / PNG';
  };

  inpLhFile.addEventListener('change', async () => {
    const file = inpLhFile.files?.[0];
    if (!file) return;
    await applyLetterheadFile(file);
    inpLhFile.value = '';
  });

  btnLhClear.addEventListener('click', (e) => clearCustomLetterhead(e));

  // Allow dropping a letterhead image (file OR dragged data URL from GPS Portal) on dropzone OR drawer
  const hasDroppablePayload = (dt: DataTransfer | null): boolean => {
    if (!dt) return false;
    return (
      dt.types.includes('Files') ||
      dt.types.includes('text/uri-list') ||
      dt.types.includes('text/plain')
    );
  };

  for (const targetZone of [lhDrop, drawer]) {
    targetZone.addEventListener('dragenter', (ev) => {
      const e = ev as DragEvent;
      if (hasDroppablePayload(e.dataTransfer)) {
        e.preventDefault();
        lhDrop.classList.add('dragover');
      }
    });
    targetZone.addEventListener('dragover', (ev) => {
      const e = ev as DragEvent;
      if (hasDroppablePayload(e.dataTransfer)) {
        e.preventDefault();
        if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy';
        lhDrop.classList.add('dragover');
      }
    });
    targetZone.addEventListener('dragleave', (ev) => {
      if (ev.target === targetZone) {
        lhDrop.classList.remove('dragover');
      }
    });
    targetZone.addEventListener('drop', (ev) => {
      const e = ev as DragEvent;
      const file = e.dataTransfer?.files?.[0];
      if (file) {
        e.preventDefault();
        e.stopPropagation();
        lhDrop.classList.remove('dragover');
        void applyLetterheadFile(file);
        return;
      }
      const uriRaw =
        e.dataTransfer?.getData('text/uri-list') ||
        e.dataTransfer?.getData('text/plain') ||
        '';
      const trimmed = uriRaw.trim();
      if (trimmed.startsWith('data:image/')) {
        e.preventDefault();
        e.stopPropagation();
        lhDrop.classList.remove('dragover');
        void fetch(trimmed)
          .then((r) => r.blob())
          .then((blob) =>
            applyLetterheadFile(new File([blob], 'letterhead.png', { type: blob.type || 'image/png' }))
          )
          .catch(() => showStatus('Could not read dropped image.', 'err'));
      }
    });
  }

  // Allow dragging the extension card anywhere inside the viewport via its header bar
  let draggingCard = false;
  let dragOffsetX = 0;
  let dragOffsetY = 0;

  dragHdr.addEventListener('pointerdown', (e) => {
    if ((e.target as HTMLElement).closest('button')) return;
    const rect = host.getBoundingClientRect();
    draggingCard = true;
    dragOffsetX = e.clientX - rect.left;
    dragOffsetY = e.clientY - rect.top;
    dragHdr.classList.add('dragging');
    dragHdr.setPointerCapture(e.pointerId);
  });

  dragHdr.addEventListener('pointermove', (e) => {
    if (!draggingCard) return;
    const rect = host.getBoundingClientRect();
    const maxLeft = Math.max(8, window.innerWidth - rect.width - 8);
    const maxTop = Math.max(8, window.innerHeight - rect.height - 8);
    const nextLeft = Math.min(maxLeft, Math.max(8, e.clientX - dragOffsetX));
    const nextTop = Math.min(maxTop, Math.max(8, e.clientY - dragOffsetY));
    host.style.left = `${nextLeft}px`;
    host.style.top = `${nextTop}px`;
    host.style.bottom = 'auto';
  });

  const stopCardDrag = (e: PointerEvent) => {
    if (!draggingCard) return;
    draggingCard = false;
    dragHdr.classList.remove('dragging');
    if (dragHdr.hasPointerCapture(e.pointerId)) {
      dragHdr.releasePointerCapture(e.pointerId);
    }
  };
  dragHdr.addEventListener('pointerup', stopCardDrag);
  dragHdr.addEventListener('pointercancel', stopCardDrag);

  btnSyncMarked.addEventListener('click', () => void handleAttachAndSync('keep'));
  btnUnpaid.addEventListener('click', () => void handleAttachAndSync('unpaid'));
  btnPaid.addEventListener('click', () => void handleAttachAndSync('paid'));

  btnDl.addEventListener('click', async () => {
    if (drawerVehicles.length === 0) syncFromTrackoletDom();
    const blob = await generatePng();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `letterhead-${inpMillerId.value.trim() || 'sheet'}.png`;
    a.click();
    URL.revokeObjectURL(url);
  });

  // Load Firestore data on Trackolet startup so Vehicle -> IMEI auto-fill works right away
  void loadCloudContext();
}

initCompanion();
