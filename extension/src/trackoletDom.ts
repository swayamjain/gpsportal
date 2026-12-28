// Exact Angular + Taiga UI v5.16.0 DOM extractor, IMEI auto-filler, and file uploader
// for https://cgvts.trackolet.in/device-stock/requests/new

export interface ExtractedTrackoletVehicle {
  index: number;
  requestType: string;
  imei: string;
  vehicleNumber: string;
}

export interface ExtractedTrackoletForm {
  categoryText: string;
  isMiller: boolean;
  isOtrRadio: boolean;
  millerCode: string;
  fetchedPartyName: string;
  installationDate: string;
  remark: string;
  vehicles: ExtractedTrackoletVehicle[];
  hasFileInput: boolean;
}

function normalizeText(s: string | null | undefined): string {
  return (s ?? '').replace(/\s+/g, ' ').trim();
}

export function normalizeVehicle(s: string): string {
  return s.toUpperCase().replace(/[\s-]+/g, '').trim();
}

export function setAngularInputValue(input: HTMLInputElement, value: string): void {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
  if (setter) {
    setter.call(input, value);
  } else {
    input.value = value;
  }
  input.dispatchEvent(
    new InputEvent('input', { bubbles: true, data: value, inputType: 'insertText' })
  );
  input.dispatchEvent(new Event('change', { bubbles: true }));
}

export function getVehicleEditorCards(): HTMLElement[] {
  const editors = Array.from(document.querySelectorAll<HTMLElement>('app-request-line-editor'));
  if (editors.length > 0) return editors;

  // Fallback if tag name changes: group by IMEI input containers
  const imeiInputs = Array.from(
    document.querySelectorAll<HTMLInputElement>(
      'input[placeholder*="IMEI" i], input[placeholder*="15-digit" i]'
    )
  );
  return imeiInputs
    .map((el) => el.closest('section, article, div.rounded-xl, div.border') as HTMLElement | null)
    .filter((el): el is HTMLElement => Boolean(el));
}

export function getCardInputs(card: HTMLElement): {
  imeiInput: HTMLInputElement | null;
  vehicleInput: HTMLInputElement | null;
  requestTypeSelect: HTMLSelectElement | null;
} {
  const imeiInput = card.querySelector<HTMLInputElement>(
    'input[placeholder*="IMEI" i], input[placeholder*="15-digit" i]'
  );
  const vehicleInput = card.querySelector<HTMLInputElement>(
    'input[placeholder*="CG04" i], input[placeholder*="vehicle" i]'
  );
  const requestTypeSelect = card.querySelector<HTMLSelectElement>('select');
  return { imeiInput, vehicleInput, requestTypeSelect };
}

/**
 * Reads the vehicle's IMEI even after Trackolet converts the `Device (IMEI)` input
 * into a selected-device chip (`<div><span>863221046194146</span><button>✕</button></div>`).
 */
export function getCardSelectedImei(card: HTMLElement): string {
  const { imeiInput } = getCardInputs(card);
  const inputVal = normalizeText(imeiInput?.value);
  if (inputVal) return inputVal;

  const inlineBar = card.querySelector('.gps-portal-inline-bar');
  const collectTextExcludingBar = (root: Element): string => {
    let out = '';
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    let node: Node | null = walker.nextNode();
    while (node) {
      if (!inlineBar || !inlineBar.contains(node)) {
        out += ` ${node.textContent ?? ''}`;
      }
      node = walker.nextNode();
    }
    return out;
  };

  // 1. Inspect the "Device (IMEI)" field container first
  const labels = Array.from(card.querySelectorAll('label, span, div, p'));
  const imeiLabel = labels.find((el) => {
    const txt = normalizeText(el.textContent).toLowerCase();
    return txt.startsWith('device (imei)') && txt.length < 28;
  });
  if (imeiLabel) {
    let box: HTMLElement | null = imeiLabel.parentElement;
    for (let depth = 0; depth < 3 && box && card.contains(box); depth++) {
      const text = collectTextExcludingBar(box);
      const digitMatch = text.match(/\b(\d{14,17})\b/);
      if (digitMatch) return digitMatch[1];
      box = box.parentElement;
    }
  }

  // 2. Fallback anywhere inside the card (excluding our injected inline bar)
  const cardText = collectTextExcludingBar(card);
  const imeiMatch = cardText.match(/\b(\d{15})\b/);
  return imeiMatch ? imeiMatch[1] : '';
}

/**
 * Fills Trackolet's `Device (IMEI)` Taiga UI input for a given `<app-request-line-editor>` card.
 * If Trackolet currently holds a selected-device chip (`✕`), clears it first before typing.
 */
export function fillCardImei(card: HTMLElement, imei: string): boolean {
  if (!imei) return false;
  const applyValue = (input: HTMLInputElement) => {
    setAngularInputValue(input, imei);
    setTimeout(() => {
      const dropdownBtns = Array.from(
        card.querySelectorAll<HTMLButtonElement>('div.absolute button')
      );
      const matchBtn = dropdownBtns.find((b) =>
        normalizeText(b.textContent).toUpperCase().startsWith(imei.toUpperCase())
      );
      if (matchBtn) {
        matchBtn.click();
      }
    }, 220);
  };

  const { imeiInput } = getCardInputs(card);
  if (imeiInput) {
    applyValue(imeiInput);
    return true;
  }

  const clearBtn = Array.from(card.querySelectorAll<HTMLButtonElement>('button')).find((b) => {
    const t = normalizeText(b.textContent);
    return t === '✕' || t === '×' || t.toLowerCase() === 'x';
  });
  if (clearBtn) {
    clearBtn.click();
    setTimeout(() => {
      const refreshed = getCardInputs(card).imeiInput;
      if (refreshed) applyValue(refreshed);
    }, 60);
    return true;
  }

  return false;
}

export function extractTrackoletForm(): ExtractedTrackoletForm {
  const stockCard = document.querySelector<HTMLElement>('app-stock-card');
  const categorySelect =
    stockCard?.querySelector<HTMLSelectElement>('select') ??
    document.querySelector<HTMLSelectElement>('select');

  const categoryText = categorySelect
    ? normalizeText(categorySelect.selectedOptions[0]?.textContent || categorySelect.value)
    : '';

  let isOtrRadio = false;
  const radios = Array.from(document.querySelectorAll<HTMLInputElement>('input[type="radio"]'));
  for (const r of radios) {
    if (!r.checked) continue;
    const labelText = normalizeText(r.closest('label')?.textContent || r.parentElement?.textContent);
    if (labelText.toLowerCase().includes('otr')) {
      isOtrRadio = true;
    }
  }

  const isMiller =
    !isOtrRadio &&
    (!categoryText || categoryText.toLowerCase().includes('miller'));

  const codeInput =
    document.querySelector<HTMLInputElement>('#request-form-party-code') ??
    document.querySelector<HTMLInputElement>(
      'input[placeholder*="portal" i], input[placeholder*="miller" i], input[placeholder*="code" i]'
    );

  const millerCode = normalizeText(codeInput?.value).toUpperCase();

  let fetchedPartyName = '';
  if (codeInput) {
    const searchScope = stockCard ?? codeInput.closest('div')?.parentElement?.parentElement;
    if (searchScope) {
      const partyBox = searchScope.querySelector<HTMLElement>('div.bg-slate-50');
      const val = normalizeText(partyBox?.textContent);
      if (
        val &&
        val.length >= 3 &&
        val.length <= 120 &&
        !val.toLowerCase().includes('type the code') &&
        !val.toLowerCase().includes('not found') &&
        val !== millerCode
      ) {
        fetchedPartyName = val;
      }
    }
  }

  const dateInput = document.querySelector<HTMLInputElement>('input[type="date"]');
  const installationDate = normalizeText(dateInput?.value);
  const remarkCtrl = document.querySelector<HTMLTextAreaElement>('textarea');
  const remark = normalizeText(remarkCtrl?.value);

  const cards = getVehicleEditorCards();
  const vehicles: ExtractedTrackoletVehicle[] = [];

  cards.forEach((card, idx) => {
    const { vehicleInput, requestTypeSelect } = getCardInputs(card);
    const imei = getCardSelectedImei(card);
    const vehicleNumber = normalizeVehicle(vehicleInput?.value ?? '');
    const requestType = requestTypeSelect
      ? normalizeText(requestTypeSelect.selectedOptions[0]?.textContent || requestTypeSelect.value)
      : 'Onboarding';

    if (imei || vehicleNumber) {
      vehicles.push({
        index: idx + 1,
        requestType: requestType || 'Onboarding',
        imei,
        vehicleNumber,
      });
    }
  });

  const fileInput = findTrackoletLetterheadInput();

  return {
    categoryText,
    isMiller,
    isOtrRadio,
    millerCode,
    fetchedPartyName,
    installationDate,
    remark,
    vehicles,
    hasFileInput: Boolean(fileInput),
  };
}

export function findTrackoletLetterheadInput(): HTMLInputElement | null {
  const fileInputs = Array.from(
    document.querySelectorAll<HTMLInputElement>('input[type="file"]')
  );
  return fileInputs[0] ?? null;
}

/**
 * Injects the generated PNG letterhead File directly into Trackolet's hidden <input type="file">
 * so it uploads with zero manual file-picking.
 */
export function attachPngToTrackolet(pngBlob: Blob, filename: string): boolean {
  const input = findTrackoletLetterheadInput();
  if (!input) return false;

  const file = new File([pngBlob], filename, { type: 'image/png' });
  const dt = new DataTransfer();
  dt.items.add(file);

  input.files = dt.files;
  input.dispatchEvent(new Event('input', { bubbles: true }));
  input.dispatchEvent(new Event('change', { bubbles: true }));

  const dropZone = input.closest('label') ?? input.parentElement;
  if (dropZone) {
    try {
      dropZone.dispatchEvent(
        new DragEvent('drop', {
          bubbles: true,
          cancelable: true,
          dataTransfer: dt,
        })
      );
    } catch {
      // Synthetic drop ignored if browser restricts DataTransfer; change event already fired
    }
  }

  return true;
}
