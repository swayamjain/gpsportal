// Shared InTouch GPRS Time parsing & ±30-minute freshness logic
// Used by both the background headless API client and the optional open-tab DOM bridge.

export interface InTouchDeviceCandidate {
  entityId?: number;
  entityName: string;
  trackingCode: string;
  deviceName: string;
  gprsTime: string;
  ageText: string;
  isLive: boolean;
  gprsEpochMs: number;
  source: 'intouch_api' | 'intouch_tab' | 'db';
}

export interface InTouchLiveStatus {
  found: boolean;
  isListView: boolean;
  vehicleNumber: string;
  entityName: string;
  deviceName: string;
  trackingCode?: string;
  gprsTime: string;
  ageText: string;
  isLive: boolean;
  message?: string;
  candidates?: InTouchDeviceCandidate[];
}

export const THIRTY_MINUTES_MS = 30 * 60 * 1000;

export function cleanText(raw: string | null | undefined): string {
  return (raw ?? '').replace(/\s+/g, ' ').trim();
}

export function normalizeVehicle(raw: string): string {
  return raw.toUpperCase().replace(/[\s-]+/g, '').trim();
}

export function normalizeImei(raw: string | null | undefined): string {
  return (raw ?? '').trim().toUpperCase().replace(/\s+/g, '');
}

/**
 * Extracts normalized registration plate key from an InTouch entity name
 * like "CG09B0861_KAWARDHA" or "CG19BG4568_KONDAGAON(CLSS4)".
 */
export function extractEntityVehicleKey(raw: string): string {
  const head = raw.split(/[_(\[]/)[0] || raw;
  const norm = normalizeVehicle(head);
  return norm.length >= 4 ? norm : normalizeVehicle(raw);
}

/**
 * Parses InTouch `GPRS Time` formatted as:
 * - `DD/MM/YY HH:mm:ss` or `DD/MM/YYYY HH:mm:ss`
 * - `YYYY-MM-DD HH:mm:ss` (API `gprsTimeStr`)
 * - Compact `DD/MM/YYHH:mm:ss` when `<br>` text nodes are glued without whitespace
 */
export function parseInTouchGprsTime(raw: string): Date | null {
  const cleaned = cleanText(raw);
  if (!cleaned) return null;

  const isoMatch = cleaned.match(
    /^(\d{4})[\/\-](\d{1,2})[\/\-](\d{1,2})[\sT]+(\d{1,2}):(\d{2})(?::(\d{2}))?/
  );
  if (isoMatch) {
    const year = Number(isoMatch[1]);
    const month = Number(isoMatch[2]);
    const day = Number(isoMatch[3]);
    const hour = Number(isoMatch[4]);
    const minute = Number(isoMatch[5]);
    const second = Number(isoMatch[6] ?? 0);
    if (month < 1 || month > 12 || day < 1 || day > 31 || hour > 23 || minute > 59) return null;
    const dt = new Date(year, month - 1, day, hour, minute, second);
    return Number.isNaN(dt.getTime()) ? null : dt;
  }

  let day: number;
  let month: number;
  let rawYear: number;
  let hour: number;
  let minute: number;
  let second: number;

  const spaced = cleaned.match(
    /^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{2,4})[\sT]+(\d{1,2}):(\d{2})(?::(\d{2}))?/
  );
  if (spaced) {
    day = Number(spaced[1]);
    month = Number(spaced[2]);
    rawYear = Number(spaced[3]);
    hour = Number(spaced[4]);
    minute = Number(spaced[5]);
    second = Number(spaced[6] ?? 0);
  } else {
    const compact = cleaned.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{3,6}):(\d{2})(?::(\d{2}))?/);
    if (!compact) return null;
    day = Number(compact[1]);
    month = Number(compact[2]);
    const mid = compact[3];
    if (mid.length === 4 || mid.length === 3) {
      rawYear = Number(mid.slice(0, 2));
      hour = Number(mid.slice(2));
    } else if (mid.length === 6 || mid.length === 5) {
      rawYear = Number(mid.slice(0, 4));
      hour = Number(mid.slice(4));
    } else {
      return null;
    }
    minute = Number(compact[4]);
    second = Number(compact[5] ?? 0);
  }

  const year = rawYear < 100 ? 2000 + rawYear : rawYear;
  if (month < 1 || month > 12 || day < 1 || day > 31 || hour > 23 || minute > 59) {
    return null;
  }
  const dt = new Date(year, month - 1, day, hour, minute, second);
  return Number.isNaN(dt.getTime()) ? null : dt;
}

export function formatLocalShortTimestamp(epochMs: number): string {
  const dt = new Date(epochMs);
  const pad = (n: number) => String(n).padStart(2, '0');
  const dd = pad(dt.getDate());
  const mm = pad(dt.getMonth() + 1);
  const yy = pad(dt.getFullYear() % 100);
  const hh = pad(dt.getHours());
  const mi = pad(dt.getMinutes());
  const ss = pad(dt.getSeconds());
  return `${dd}/${mm}/${yy} ${hh}:${mi}:${ss}`;
}

export function evaluateGprsFreshnessFromMs(
  targetMs: number | null | undefined,
  nowMs: number = Date.now()
): { isLive: boolean; ageText: string } {
  if (typeof targetMs !== 'number' || !Number.isFinite(targetMs) || targetMs <= 0) {
    return { isLive: false, ageText: 'No GPRS time' };
  }

  const diffMs = nowMs - targetMs;
  const absMs = Math.abs(diffMs);
  const mins = Math.round(absMs / 60000);

  let ageText = 'now';
  if (mins < 1) {
    ageText = 'just now';
  } else if (mins < 60) {
    ageText = diffMs >= 0 ? `${mins}m ago` : `in ${mins}m`;
  } else if (mins < 1440) {
    const h = Math.floor(mins / 60);
    const rem = mins % 60;
    ageText = rem > 0 ? `${h}h ${rem}m ago` : `${h}h ago`;
  } else {
    const d = Math.floor(mins / 1440);
    ageText = `${d}d ago`;
  }

  return {
    isLive: absMs <= THIRTY_MINUTES_MS,
    ageText,
  };
}

export function evaluateGprsFreshness(
  gprsRaw: string,
  nowMs: number = Date.now()
): { isLive: boolean; ageText: string } {
  const dt = parseInTouchGprsTime(gprsRaw);
  return evaluateGprsFreshnessFromMs(dt ? dt.getTime() : null, nowMs);
}

/**
 * Sorts GPS candidates with Live units first, then newest GPRS timestamp descending.
 */
export function sortInTouchCandidates(
  list: InTouchDeviceCandidate[]
): InTouchDeviceCandidate[] {
  return [...list].sort((a, b) => {
    if (a.isLive !== b.isLive) return a.isLive ? -1 : 1;
    return b.gprsEpochMs - a.gprsEpochMs;
  });
}
