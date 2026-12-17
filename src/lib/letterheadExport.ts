import type { PrintLetterheadProps } from '@/components/PrintLetterheadSheet';
import { formatLetterDate } from '@/lib/utils';

const A4_WIDTH_PX = 1240; // ~150 DPI A4 width (210mm)
const A4_HEIGHT_PX = 1754; // ~150 DPI A4 height (297mm)
const MM_TO_PX = A4_WIDTH_PX / 210;

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Could not load image: ${src}`));
    img.src = src;
  });
}

function wrapText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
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

/**
 * Renders the completed A4 letterhead sheet (ZERO customer name) into a crisp PNG Blob
 * so the counter operator can immediately copy/upload it into the GPS Provider WhatsApp Group.
 */
export async function renderLetterheadToPngBlob(props: PrintLetterheadProps): Promise<Blob> {
  const canvas = document.createElement('canvas');
  canvas.width = A4_WIDTH_PX;
  canvas.height = A4_HEIGHT_PX;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context unavailable');

  // White A4 page background
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, A4_WIDTH_PX, A4_HEIGHT_PX);

  let bodyStartY = Math.round(props.topMarginMm * MM_TO_PX);

  // Draw letterhead background or header banner
  if (props.letterheadHeaderUrl) {
    try {
      const headerImg = await loadImage(props.letterheadHeaderUrl);
      if (props.letterheadMode === 'full_page') {
        ctx.drawImage(headerImg, 0, 0, A4_WIDTH_PX, A4_HEIGHT_PX);
      } else {
        const aspect = headerImg.height / Math.max(1, headerImg.width);
        const drawH = Math.min(Math.round(A4_WIDTH_PX * aspect), Math.round(68 * MM_TO_PX));
        ctx.drawImage(headerImg, 0, 0, A4_WIDTH_PX, drawH);
        bodyStartY = drawH + Math.round(4 * MM_TO_PX);
      }
    } catch {
      // Continue rendering letter text even if letterhead fails
    }
  }

  // Draw footer image in header_banner mode
  if (props.letterheadMode === 'header_banner' && props.letterheadFooterUrl) {
    try {
      const footerImg = await loadImage(props.letterheadFooterUrl);
      const aspect = footerImg.height / Math.max(1, footerImg.width);
      const drawH = Math.min(Math.round(A4_WIDTH_PX * aspect), Math.round(16 * MM_TO_PX));
      ctx.drawImage(footerImg, 0, A4_HEIGHT_PX - drawH, A4_WIDTH_PX, drawH);
    } catch {
      // ignore
    }
  }

  const leftX = Math.round(24 * MM_TO_PX);
  const rightX = A4_WIDTH_PX - Math.round(20 * MM_TO_PX);
  const contentWidth = rightX - leftX;

  ctx.fillStyle = '#111111';
  ctx.textBaseline = 'top';

  let y = bodyStartY;

  // Date right aligned
  ctx.font = '500 22px "JetBrains Mono", monospace';
  ctx.textAlign = 'right';
  ctx.fillText(`DATE:-${formatLetterDate(props.createdAt)}`, rightX, y);
  y += 38;

  // Recipient block
  ctx.textAlign = 'left';
  ctx.font = '400 22px "Noto Sans Devanagari", "Inter", sans-serif';
  ctx.fillText('प्रति,', leftX, y);
  y += 32;
  ctx.fillText(props.settings.dmoOfficeLine1, leftX + 68, y);
  y += 32;
  ctx.fillText(props.settings.dmoOfficeLine2, leftX + 68, y);
  y += 42;

  // Subject
  ctx.font = '600 21px "Noto Sans Devanagari", "Inter", sans-serif';
  const subjectPrefix = 'विषय: ';
  const prefixW = ctx.measureText(subjectPrefix).width;
  ctx.fillText(subjectPrefix, leftX, y);
  ctx.font = '400 21px "Noto Sans Devanagari", "Inter", sans-serif';
  const subjectLines = wrapText(ctx, props.settings.dmoSubject, contentWidth - prefixW);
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
    Math.round(contentWidth * 0.11),
    Math.round(contentWidth * 0.27),
    Math.round(contentWidth * 0.38),
    contentWidth -
      Math.round(contentWidth * 0.11) -
      Math.round(contentWidth * 0.27) -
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
        ? '600 19px "Noto Sans Devanagari", "Inter", sans-serif'
        : idx === 1
          ? '600 20px "JetBrains Mono", monospace'
          : '400 19px "JetBrains Mono", monospace';
      ctx.textAlign = idx === 0 ? 'center' : 'left';
      const textX = idx === 0 ? x + w / 2 : x + 10;
      ctx.fillText(val, textX, y + 9, w - 16);
      x += w;
    });
    y += rowH;
  };

  drawRow(['क्र.सं.', 'वाहन नंबर', 'डिवाइस आईएमईआई नंबर', 'डिवाइस मेक/मॉडल'], true);
  props.vehicles.forEach((v, idx) => {
    drawRow([String(idx + 1), v.vehicleNumber, v.serialNumber, v.deviceName], false);
  });

  y += 28;

  // Declaration
  ctx.textAlign = 'left';
  ctx.font = '400 21px "Noto Sans Devanagari", "Inter", sans-serif';
  const declText = `उपरोक्त वाहनों में धान / चावल परिवहन के लिए ${props.settings.gpsProviderName} द्वारा GPS सिस्टम Install / Integrate कर लिया गया है।`;
  const declLines = wrapText(ctx, declText, contentWidth);
  declLines.forEach((line) => {
    ctx.fillText(line, leftX, y);
    y += 30;
  });

  y += 42;

  // Miller / Transport ID bottom-left + optional Signature block bottom-right
  const effectiveIdLabel =
    props.millerId.trim() ||
    (props.category === 'truck_owner' ? props.settings.truckOwnerDefaultIdLabel : '');

  ctx.font = '400 21px "Noto Sans Devanagari", "Inter", sans-serif';
  const idPrefix = 'मिलर/परिवहन आईडी: ';
  const idPrefixW = ctx.measureText(idPrefix).width;
  ctx.fillText(idPrefix, leftX, y);
  ctx.font = '600 21px "JetBrains Mono", monospace';
  ctx.fillText(effectiveIdLabel, leftX + idPrefixW, y);

  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error('Failed to generate PNG image'));
    }, 'image/png');
  });
}
