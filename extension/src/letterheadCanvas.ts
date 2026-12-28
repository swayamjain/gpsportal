// Generates an A4 1240x1754 PNG letterhead image (zero customer name) for upload to Trackolet

export interface ExtensionLetterheadInput {
  category: 'rice_miller' | 'truck_owner';
  millerId: string;
  letterheadImageDataUrl: string;
  topMarginMm: number;
  createdAt: string;
  vehicles: Array<{
    vehicleNumber: string;
    serialNumber: string;
    deviceName: string;
  }>;
  dmoOfficeLine1: string;
  dmoOfficeLine2: string;
  dmoSubject: string;
  gpsProviderName: string;
  truckOwnerDefaultIdLabel: string;
}

const A4_WIDTH_PX = 1240;
const A4_HEIGHT_PX = 1754;
const MM_TO_PX = A4_WIDTH_PX / 210;

function formatLetterDate(iso: string): string {
  const d = new Date(iso);
  return `${d.getDate()}-${d.getMonth() + 1}-${d.getFullYear()}`;
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Could not load letterhead image: ${src}`));
    img.src = src;
  });
}

function wrapText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let current = '';
  for (const word of words) {
    const test = current ? `${current} ${word}` : word;
    if (ctx.measureText(test).width > maxWidth && current) {
      lines.push(current);
      current = word;
    } else {
      current = test;
    }
  }
  if (current) lines.push(current);
  return lines;
}

export async function renderExtensionLetterheadPng(
  input: ExtensionLetterheadInput
): Promise<Blob> {
  const canvas = document.createElement('canvas');
  canvas.width = A4_WIDTH_PX;
  canvas.height = A4_HEIGHT_PX;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context unavailable');

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, A4_WIDTH_PX, A4_HEIGHT_PX);

  if (input.letterheadImageDataUrl) {
    try {
      const bg = await loadImage(input.letterheadImageDataUrl);
      ctx.drawImage(bg, 0, 0, A4_WIDTH_PX, A4_HEIGHT_PX);
    } catch {
      // Fallback to crisp white A4 if external URL fails
    }
  }

  const leftX = Math.round(24 * MM_TO_PX);
  const rightX = A4_WIDTH_PX - Math.round(20 * MM_TO_PX);
  const contentWidth = rightX - leftX;

  ctx.fillStyle = '#111111';
  ctx.textBaseline = 'top';

  let y = Math.round((input.topMarginMm || 74) * MM_TO_PX);

  // Date right aligned
  ctx.font = '500 22px "Consolas", "Courier New", monospace';
  ctx.textAlign = 'right';
  ctx.fillText(`DATE:-${formatLetterDate(input.createdAt)}`, rightX, y);
  y += 38;

  // Recipient block
  ctx.textAlign = 'left';
  ctx.font = '400 22px "Nirmala UI", "Mangal", "Segoe UI", sans-serif';
  ctx.fillText('प्रति,', leftX, y);
  y += 32;
  ctx.fillText(input.dmoOfficeLine1, leftX + 68, y);
  y += 32;
  ctx.fillText(input.dmoOfficeLine2, leftX + 68, y);
  y += 42;

  // Subject
  ctx.font = '600 21px "Nirmala UI", "Mangal", "Segoe UI", sans-serif';
  const subjectPrefix = 'विषय: ';
  const prefixW = ctx.measureText(subjectPrefix).width;
  ctx.fillText(subjectPrefix, leftX, y);
  ctx.font = '400 21px "Nirmala UI", "Mangal", "Segoe UI", sans-serif';
  const subjectLines = wrapText(ctx, input.dmoSubject, contentWidth - prefixW);
  subjectLines.forEach((line, idx) => {
    ctx.fillText(line, idx === 0 ? leftX + prefixW : leftX, y);
    y += 30;
  });

  y += 6;
  ctx.fillText('आदरणीय सर/मैम,', leftX, y);
  y += 30;
  const leadLines = wrapText(
    ctx,
    'मार्कफेड द्वारा धान/चावल परिवहन के लिए उपयोग में लाये जाने वाले वाहन निम्नलिखित हैं',
    contentWidth
  );
  leadLines.forEach((line) => {
    ctx.fillText(line, leftX, y);
    y += 30;
  });
  y += 10;

  // 4-Column Vehicle Table (Zero Customer Name)
  const colWidths = [
    Math.round(contentWidth * 0.10),
    Math.round(contentWidth * 0.26),
    Math.round(contentWidth * 0.38),
    contentWidth -
      Math.round(contentWidth * 0.10) -
      Math.round(contentWidth * 0.26) -
      Math.round(contentWidth * 0.38),
  ];
  const rowH = 38;

  const drawRow = (cells: string[], isHeader: boolean) => {
    ctx.strokeStyle = '#1f1f1f';
    ctx.lineWidth = 1.5;

    let x = leftX;
    cells.forEach((val, idx) => {
      const w = colWidths[idx];
      ctx.strokeRect(x, y, w, rowH);
      ctx.fillStyle = '#111111';
      ctx.font = isHeader
        ? '600 19px "Nirmala UI", "Mangal", "Segoe UI", sans-serif'
        : idx === 1
          ? '600 20px "Consolas", "Courier New", monospace'
          : '400 19px "Consolas", "Courier New", monospace';
      ctx.textAlign = idx === 0 ? 'center' : 'left';
      const textX = idx === 0 ? x + w / 2 : x + 10;
      ctx.fillText(val, textX, y + 9, w - 16);
      x += w;
    });
    y += rowH;
  };

  drawRow(['क्र.सं.', 'वाहन नंबर', 'डिवाइस आईएमईआई नंबर', 'डिवाइस मेक/मॉडल'], true);
  input.vehicles.forEach((v, idx) => {
    drawRow([String(idx + 1), v.vehicleNumber, v.serialNumber, v.deviceName], false);
  });

  y += 28;

  // Declaration
  ctx.textAlign = 'left';
  ctx.font = '400 21px "Nirmala UI", "Mangal", "Segoe UI", sans-serif';
  const declText = `उपरोक्त वाहनों में धान / चावल परिवहन के लिए ${input.gpsProviderName} द्वारा GPS सिस्टम Install / Integrate कर लिया गया है।`;
  const declLines = wrapText(ctx, declText, contentWidth);
  declLines.forEach((line) => {
    ctx.fillText(line, leftX, y);
    y += 30;
  });

  y += 38;

  const effectiveIdLabel =
    input.millerId.trim() ||
    (input.category === 'truck_owner' ? input.truckOwnerDefaultIdLabel : '');

  ctx.font = '400 21px "Nirmala UI", "Mangal", "Segoe UI", sans-serif';
  const idPrefix = 'मिलर/परिवहन आईडी: ';
  const idPrefixW = ctx.measureText(idPrefix).width;
  ctx.fillText(idPrefix, leftX, y);
  ctx.font = '600 21px "Consolas", "Courier New", monospace';
  ctx.fillText(effectiveIdLabel, leftX + idPrefixW, y);

  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error('Failed to generate PNG image'));
    }, 'image/png');
  });
}
