import kawardhaBaseRaw from '../../src/data/kawardhaDevices.json';
import type { InTouchLiveStatus } from './intouchBridge';
import { renderExtensionLetterheadPng } from './letterheadCanvas';
import {
  attachPngToTrackolet,
  extractTrackoletForm,
  fillCardImei,
  getCardInputs,
  getCardSelectedImei,
  getVehicleEditorCards,
  normalizeVehicle,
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
    chrome.runtime.sendMessage<T>(payload, (resp) => {
      if (chrome.runtime.lastError) {
        reject(new Error(chrome.runtime.lastError.message));
        return;
      }
      if (!resp?.ok) {
        reject(new Error(resp?.error || 'Extension error'));
        return;
      }
      resolve(resp.data as T);
    });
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
        <div class="row2">
          <button type="button" id="btn-unpaid" class="btn btn-unpaid">Unpaid · Attach & Sync</button>
          <button type="button" id="btn-paid" class="btn btn-paid">Paid · Attach & Sync</button>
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
  const btnUnpaid = shadow.getElementById('btn-unpaid') as HTMLButtonElement;
  const btnPaid = shadow.getElementById('btn-paid') as HTMLButtonElement;
  const btnDl = shadow.getElementById('btn-dl') as HTMLButtonElement;

  let signedIn = false;
  let mills: MillProfileRecord[] = [];
  let customDevices: KawardhaRecord[] = [];
  let settings: Required<PortalSettingsRecord> = { ...DEFAULT_SETTINGS };
  let customUploadedImage = '';
  let drawerVehicles: DrawerVehicle[] = [];

  // Cache InTouch lookups for 30s per normalized vehicle
  const inTouchCache = new Map<string, { ts: number; data: InTouchLiveStatus }>();
  const debounceTimers = new WeakMap<HTMLElement, number>();

  const getMergedPool = () => mergeDevices(BASE_DEVICES, customDevices);

  const findByVehicle = (normVeh: string): KawardhaRecord | undefined => {
    if (!normVeh) return undefined;
    return getMergedPool().find((d) => normalizeVehicle(d.vehicleNumber) === normVeh);
  };

  const lookupDeviceName = (imei: string, vehicleNo: string): string => {
    const cleanImei = imei.trim().toUpperCase();
    const cleanVeh = normalizeVehicle(vehicleNo);
    const pool = getMergedPool();
    const byImei = cleanImei
      ? pool.find((d) => d.trackingCode.trim().toUpperCase() === cleanImei)
      : undefined;
    if (byImei?.deviceName) return byImei.deviceName;
    const byVeh = cleanVeh
      ? pool.find((d) => normalizeVehicle(d.vehicleNumber) === cleanVeh)
      : undefined;
    if (byVeh?.deviceName) return byVeh.deviceName;
    const cachedIt = cleanVeh ? inTouchCache.get(cleanVeh)?.data : undefined;
    return cachedIt?.deviceName || '';
  };

  // --- Inline Helper Bar Inside Each Trackolet <app-request-line-editor> ---
  const ensureInlineBar = (card: HTMLElement): HTMLDivElement => {
    let bar = card.querySelector<HTMLDivElement>('.gps-portal-inline-bar');
    if (bar) return bar;
    bar = document.createElement('div');
    bar.className = 'gps-portal-inline-bar';
    bar.style.cssText =
      'margin-top:8px;padding:7px 10px;border-radius:8px;border:1px solid #e2e8f0;background:#f8fafc;display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px;font-size:11.5px;color:#334155;';
    card.appendChild(bar);
    return bar;
  };

  const renderInlineBar = (
    card: HTMLElement,
    vehNorm: string,
    dbMatch: KawardhaRecord | undefined,
    imeiActionMsg: string,
    inTouch: InTouchLiveStatus | null,
    checkingInTouch: boolean
  ) => {
    const bar = ensureInlineBar(card);
    if (!vehNorm || vehNorm.length < 4) {
      bar.style.display = 'none';
      return;
    }
    bar.style.display = 'flex';
    bar.innerHTML = '';

    const leftSpan = document.createElement('div');
    leftSpan.style.cssText = 'display:flex;flex-wrap:wrap;align-items:center;gap:6px;';

    // DB badge
    const dbBadge = document.createElement('span');
    dbBadge.style.cssText = dbMatch
      ? 'padding:2px 6px;border-radius:4px;background:#ffffff;border:1px solid #cbd5e1;font-family:monospace;color:#0f172a;'
      : 'padding:2px 6px;border-radius:4px;background:#ffffff;border:1px solid #e2e8f0;color:#64748b;';
    dbBadge.textContent = dbMatch
      ? `${imeiActionMsg || 'DB'}: ${dbMatch.deviceName || dbMatch.trackingCode}`
      : 'Not in Kawardha DB';
    leftSpan.appendChild(dbBadge);

    // InTouch Live GPRS Time badge (±30 min of current time; ignores Status column)
    const itBadge = document.createElement('span');
    if (checkingInTouch) {
      itBadge.style.cssText =
        'padding:2px 7px;border-radius:4px;background:#f1f5f9;border:1px solid #cbd5e1;color:#475569;';
      itBadge.textContent = 'GPRS: Checking...';
    } else if (inTouch?.found) {
      const ok = inTouch.isLive;
      itBadge.style.cssText = ok
        ? 'padding:2px 8px;border-radius:4px;background:#dcfce7;border:1px solid #4ade80;color:#15803d;font-weight:600;'
        : 'padding:2px 8px;border-radius:4px;background:#fef2f2;border:1px solid #fca5a5;color:#dc2626;font-weight:600;';
      const dotChar = ok ? '●' : '○';
      const verdict = ok ? 'GPRS Live' : 'GPRS Stale';
      const timePart = inTouch.gprsTime || 'No GPRS time';
      const agePart = inTouch.ageText ? ` (${inTouch.ageText})` : '';
      itBadge.textContent = `${dotChar} ${verdict}: ${timePart}${agePart}`;
    } else if (inTouch) {
      itBadge.style.cssText =
        'padding:2px 7px;border-radius:4px;background:#f8fafc;border:1px solid #e2e8f0;color:#64748b;';
      itBadge.textContent = inTouch.message || 'GPRS: Not found in InTouch';
    }
    if (itBadge.textContent) {
      leftSpan.appendChild(itBadge);
    }

    const actions = document.createElement('div');
    actions.style.cssText = 'display:flex;align-items:center;gap:6px;';

    // Button to manually force-fill IMEI from DB if user had something else typed or selected
    const currentSelectedImei = getCardSelectedImei(card);
    if (dbMatch?.trackingCode && currentSelectedImei !== dbMatch.trackingCode) {
      const fillBtn = document.createElement('button');
      fillBtn.type = 'button';
      fillBtn.textContent = `Use IMEI ${dbMatch.trackingCode}`;
      fillBtn.style.cssText =
        'height:24px;padding:0 8px;border-radius:5px;border:1px solid #cbd5e1;background:#ffffff;color:#0f172a;font-size:11px;font-weight:500;cursor:pointer;';
      fillBtn.addEventListener('click', () => {
        fillCardImei(card, dbMatch.trackingCode);
        const { imeiInput } = getCardInputs(card);
        if (imeiInput) imeiInput.dataset.gpsAutoImei = dbMatch.trackingCode;
        renderInlineBar(card, vehNorm, dbMatch, 'IMEI filled', inTouch, false);
      });
      actions.appendChild(fillBtn);
    }

    const checkBtn = document.createElement('button');
    checkBtn.type = 'button';
    checkBtn.textContent = 'Check InTouch';
    checkBtn.style.cssText =
      'height:24px;padding:0 8px;border-radius:5px;border:1px solid #cbd5e1;background:#ffffff;color:#334155;font-size:11px;font-weight:500;cursor:pointer;';
    checkBtn.addEventListener('click', () => {
      inTouchCache.delete(vehNorm);
      void runInTouchCheckForCard(card, vehNorm, dbMatch, imeiActionMsg);
    });
    actions.appendChild(checkBtn);

    bar.appendChild(leftSpan);
    bar.appendChild(actions);
  };

  const runInTouchCheckForCard = async (
    card: HTMLElement,
    vehNorm: string,
    dbMatch: KawardhaRecord | undefined,
    imeiActionMsg: string
  ) => {
    const cached = inTouchCache.get(vehNorm);
    if (cached && Date.now() - cached.ts < 30000) {
      renderInlineBar(card, vehNorm, dbMatch, imeiActionMsg, cached.data, false);
      return;
    }
    renderInlineBar(card, vehNorm, dbMatch, imeiActionMsg, null, true);
    try {
      const res = await sendExtMessage<InTouchLiveStatus>({
        type: 'CHECK_INTOUCH_STATUS',
        vehicleNumber: vehNorm,
      });
      inTouchCache.set(vehNorm, { ts: Date.now(), data: res });
      // Verify the input still holds this vehicle number before rendering
      const { vehicleInput } = getCardInputs(card);
      if (normalizeVehicle(vehicleInput?.value ?? '') === vehNorm) {
        renderInlineBar(card, vehNorm, dbMatch, imeiActionMsg, res, false);
      }
    } catch (err) {
      renderInlineBar(
        card,
        vehNorm,
        dbMatch,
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
        },
        false
      );
    }
  };

  const handleVehicleInputChange = (card: HTMLElement) => {
    const { vehicleInput, imeiInput } = getCardInputs(card);
    if (!vehicleInput) return;
    const vehNorm = normalizeVehicle(vehicleInput.value);

    const existingTimer = debounceTimers.get(card);
    if (existingTimer) window.clearTimeout(existingTimer);

    if (vehNorm.length < 6) {
      renderInlineBar(card, vehNorm, undefined, '', null, false);
      return;
    }

    const dbMatch = findByVehicle(vehNorm);
    let imeiActionMsg = '';

    if (dbMatch?.trackingCode) {
      const currImei = getCardSelectedImei(card);
      const prevAuto = imeiInput?.dataset.gpsAutoImei ?? '';
      // Auto-fill IMEI cleanly if empty or previously auto-filled by us
      if (!currImei || (imeiInput && currImei === prevAuto)) {
        if (currImei !== dbMatch.trackingCode) {
          fillCardImei(card, dbMatch.trackingCode);
          if (imeiInput) imeiInput.dataset.gpsAutoImei = dbMatch.trackingCode;
        }
        imeiActionMsg = 'IMEI auto-filled';
      } else {
        imeiActionMsg = 'DB';
      }
    }

    const cached = inTouchCache.get(vehNorm);
    renderInlineBar(
      card,
      vehNorm,
      dbMatch,
      imeiActionMsg,
      cached && Date.now() - cached.ts < 30000 ? cached.data : null,
      false
    );

    if (vehNorm.length >= 8) {
      const tid = window.setTimeout(() => {
        void runInTouchCheckForCard(card, vehNorm, dbMatch, imeiActionMsg);
      }, 480);
      debounceTimers.set(card, tid);
    }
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
        handleVehicleInputChange(card);
      } else if (target === imeiInput && imeiInput.value !== imeiInput.dataset.gpsAutoImei) {
        // User manually typed a custom IMEI (e.g. new/shifted GPS): stop treating it as auto-filled
        delete imeiInput.dataset.gpsAutoImei;
      }
    },
    true
  );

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
      const item = document.createElement('div');
      item.className = 'veh-item';
      item.innerHTML = `
        <div class="veh-meta">
          <span>#${idx + 1} ${v.vehicleNumber || '-'}</span>
          <span>${v.serialNumber ? 'IMEI ready' : 'Enter IMEI'}</span>
        </div>
        <div>
          <input data-idx="${idx}" class="inp mono imei-inp" value="${v.serialNumber.replace(/"/g, '&quot;')}" placeholder="15-digit IMEI" />
        </div>
        <div>
          <input data-idx="${idx}" class="inp mono dev-inp" value="${v.deviceName.replace(/"/g, '&quot;')}" placeholder="Device Name" />
        </div>
      `;
      const imeiInp = item.querySelector('.imei-inp') as HTMLInputElement;
      const devInput = item.querySelector('.dev-inp') as HTMLInputElement;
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

    drawerVehicles = extracted.vehicles.map((ev) => {
      const resolvedImei = ev.imei || findByVehicle(ev.vehicleNumber)?.trackingCode || '';
      return {
        vehicleNumber: ev.vehicleNumber,
        serialNumber: resolvedImei,
        deviceName: lookupDeviceName(resolvedImei, ev.vehicleNumber),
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

  const handleAttachAndSync = async (paymentStatus: 'paid' | 'unpaid') => {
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

    btnPaid.disabled = true;
    btnUnpaid.disabled = true;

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
      }));

      const batchWindow =
        category === 'rice_miller'
          ? 'immediate'
          : now.getHours() < 14
            ? 'batch_1_2pm'
            : 'batch_2_6pm';

      const submissionPayload: Record<string, unknown> = {
        id: createUuid(),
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
        paymentStatus,
        ...(paymentStatus === 'paid' ? { paidAt: nowIso } : {}),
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

      showStatus(
        attached
          ? `Attached letterhead to Trackolet & saved (${paymentStatus.toUpperCase()}) to your database!`
          : `Saved (${paymentStatus.toUpperCase()}) to database, but Trackolet file box wasn't found — click Download PNG.`,
        attached ? 'ok' : 'err'
      );
    } catch (err) {
      showStatus(err instanceof Error ? err.message : 'Sync failed', 'err');
    } finally {
      btnPaid.disabled = false;
      btnUnpaid.disabled = false;
    }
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
  inpCat.addEventListener('change', updateTotals);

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

  // Allow dropping a letterhead image on the dropzone OR anywhere on the extension drawer
  for (const targetZone of [lhDrop, drawer]) {
    targetZone.addEventListener('dragenter', (ev) => {
      const e = ev as DragEvent;
      if (e.dataTransfer?.types.includes('Files')) {
        e.preventDefault();
        lhDrop.classList.add('dragover');
      }
    });
    targetZone.addEventListener('dragover', (ev) => {
      const e = ev as DragEvent;
      if (e.dataTransfer?.types.includes('Files')) {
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
      if (!file) return;
      e.preventDefault();
      e.stopPropagation();
      lhDrop.classList.remove('dragover');
      void applyLetterheadFile(file);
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
