// Runs inside https://intouch.mapmyindia.com/* to look up live GPRS Time when an InTouch tab is open.
// Live rule: GPRS Time within ±30 minutes of current local date & time (ignores Status column).

import {
  cleanText,
  evaluateGprsFreshness,
  normalizeVehicle,
  parseInTouchGprsTime,
  sortInTouchCandidates,
  type InTouchDeviceCandidate,
  type InTouchLiveStatus,
} from './intouchFreshness';

export { evaluateGprsFreshness, parseInTouchGprsTime, type InTouchLiveStatus };

declare global {
  interface Window {
    __GPS_INTOUCH_BRIDGE_ACTIVE__?: boolean;
  }
}

function readCellText(cell: Element | undefined): string {
  if (!cell) return '';
  const raw = cell instanceof HTMLElement && cell.innerText ? cell.innerText : cell.textContent;
  return cleanText(raw);
}

function typeIntoInTouchSearch(input: HTMLInputElement, val: string): void {
  input.focus();
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
  if (setter) {
    setter.call(input, val);
  } else {
    input.value = val;
  }

  input.dispatchEvent(
    new InputEvent('input', {
      bubbles: true,
      cancelable: true,
      data: val || null,
      inputType: val ? 'insertText' : 'deleteContentBackward',
    })
  );
  input.dispatchEvent(new Event('change', { bubbles: true }));
  input.dispatchEvent(
    new KeyboardEvent('keyup', {
      key: val ? val.slice(-1) : 'Backspace',
      code: val ? 'KeyA' : 'Backspace',
      bubbles: true,
    })
  );
}

function readTableForVehicle(normVehicle: string): InTouchLiveStatus | null {
  const table = document.querySelector<HTMLTableElement>(
    'div.listviewTable table.table, table.table'
  );
  if (!table) return null;

  const headers = Array.from(table.querySelectorAll('thead th')).map((th) =>
    cleanText(th.textContent).toLowerCase()
  );
  if (headers.length === 0) return null;

  const colIndex = (needles: string[]): number => {
    for (const n of needles) {
      const idx = headers.findIndex((h) => h === n || h.includes(n));
      if (idx >= 0) return idx;
    }
    return -1;
  };

  const idxName = colIndex(['name']);
  const idxEntityId = colIndex(['entity id']);
  const idxDevice = colIndex(['device name']);
  const idxGprsTime = colIndex(['gprs time']);

  const candidates: InTouchDeviceCandidate[] = [];
  const rows = Array.from(table.querySelectorAll('tbody tr'));
  for (const tr of rows) {
    const cells = Array.from(tr.querySelectorAll('td'));
    if (cells.length === 0) continue;

    const rawName = idxName >= 0 ? readCellText(cells[idxName]) : '';
    const normRowName = normalizeVehicle(rawName.split(/[_(\[]/)[0] || rawName);
    if (!normRowName.includes(normVehicle) && !normalizeVehicle(rawName).includes(normVehicle)) {
      continue;
    }

    const rawEntityId = idxEntityId >= 0 ? readCellText(cells[idxEntityId]) : '';
    const parsedEntityId = /^\d+$/.test(rawEntityId) ? Number(rawEntityId) : undefined;
    const deviceName = idxDevice >= 0 ? readCellText(cells[idxDevice]) : '';
    const gprsTime = idxGprsTime >= 0 ? readCellText(cells[idxGprsTime]) : '';
    const dt = parseInTouchGprsTime(gprsTime);
    const { isLive, ageText } = evaluateGprsFreshness(gprsTime);

    candidates.push({
      entityId: parsedEntityId,
      entityName: rawName,
      trackingCode: '',
      deviceName,
      gprsTime: gprsTime || 'No GPRS time',
      ageText,
      isLive,
      gprsEpochMs: dt ? dt.getTime() : 0,
      source: 'intouch_tab',
    });
  }

  if (candidates.length === 0) return null;

  const sorted = sortInTouchCandidates(candidates);
  const best = sorted[0];

  return {
    found: true,
    isListView: true,
    vehicleNumber: normVehicle,
    entityName: best.entityName,
    deviceName: best.deviceName,
    gprsTime: best.gprsTime,
    ageText: best.ageText,
    isLive: best.isLive,
    candidates: sorted,
  };
}

let lookupQueue: Promise<unknown> = Promise.resolve();

async function performInTouchLookup(rawVehicle: string): Promise<InTouchLiveStatus> {
  const normVehicle = normalizeVehicle(rawVehicle);
  const searchInput = document.querySelector<HTMLInputElement>('input.t-search');
  const table = document.querySelector<HTMLTableElement>(
    'div.listviewTable table.table, table.table'
  );

  if (!searchInput || !table) {
    return {
      found: false,
      isListView: false,
      vehicleNumber: normVehicle,
      entityName: '',
      deviceName: '',
      gprsTime: '',
      ageText: '',
      isLive: false,
      message: 'InTouch tab not in List View',
      candidates: [],
    };
  }

  const immediate = readTableForVehicle(normVehicle);
  if (immediate) return immediate;

  const previousSearch = searchInput.value;
  typeIntoInTouchSearch(searchInput, normVehicle);

  let found: InTouchLiveStatus | null = null;
  for (let attempt = 0; attempt < 10; attempt++) {
    await new Promise((r) => setTimeout(r, 85));
    found = readTableForVehicle(normVehicle);
    if (found) break;
  }

  if (previousSearch !== normVehicle) {
    typeIntoInTouchSearch(searchInput, previousSearch);
  }

  if (found) return found;

  return {
    found: false,
    isListView: true,
    vehicleNumber: normVehicle,
    entityName: '',
    deviceName: '',
    gprsTime: '',
    ageText: '',
    isLive: false,
    message: `${normVehicle} not found in InTouch`,
    candidates: [],
  };
}

if (typeof window !== 'undefined' && typeof chrome !== 'undefined' && chrome.runtime?.onMessage) {
  if (!window.__GPS_INTOUCH_BRIDGE_ACTIVE__) {
    window.__GPS_INTOUCH_BRIDGE_ACTIVE__ = true;
    chrome.runtime.onMessage.addListener(
      (msg: { type?: string; vehicleNumber?: string }, _sender, sendResponse) => {
        if (msg?.type !== 'LOOKUP_VEHICLE_STATUS' || !msg.vehicleNumber) return;
        const target = msg.vehicleNumber;
        lookupQueue = lookupQueue
          .then(() => performInTouchLookup(target))
          .then((data) => sendResponse({ ok: true, data }))
          .catch((err) =>
            sendResponse({
              ok: false,
              error: err instanceof Error ? err.message : String(err),
            })
          );
        return true;
      }
    );
  }
}
