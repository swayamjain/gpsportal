import * as React from 'react';
import {
  Printer,
  ShieldCheck,
  CheckCircle2,
  Download,
  Copy,
  Check,
  GripHorizontal,
} from 'lucide-react';
import { Badge, Button, Modal } from '@/components/ui/primitives';
import { PrintLetterheadSheet, type PrintLetterheadProps } from '@/components/PrintLetterheadSheet';
import { formatCurrencyINR } from '@/lib/utils';
import { renderLetterheadToPngBlob } from '@/lib/letterheadExport';

interface PrintPreviewModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  subtitle: string;
  sheetProps: PrintLetterheadProps;
  totalAmount?: number;
  onPrint: () => void;
  onMarkSent?: () => void;
  isAlreadySent?: boolean;
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') resolve(reader.result);
      else reject(new Error('Failed to encode image'));
    };
    reader.onerror = () => reject(reader.error ?? new Error('Read error'));
    reader.readAsDataURL(blob);
  });
}

export function PrintPreviewModal({
  open,
  onOpenChange,
  title,
  subtitle,
  sheetProps,
  totalAmount,
  onPrint,
  onMarkSent,
  isAlreadySent,
}: PrintPreviewModalProps) {
  const [downloadingPng, setDownloadingPng] = React.useState(false);
  const [copiedImg, setCopiedImg] = React.useState(false);
  const [previewPngUrl, setPreviewPngUrl] = React.useState<string | null>(null);
  const [previewPngBlob, setPreviewPngBlob] = React.useState<Blob | null>(null);

  const filename = React.useMemo(() => {
    const slug =
      sheetProps.category === 'rice_miller'
        ? `miller-${sheetProps.millerId || 'slip'}`
        : 'truck-owner-batch';
    return `${slug.toLowerCase().replace(/[^a-z0-9-]+/g, '-')}.png`;
  }, [sheetProps.category, sheetProps.millerId]);

  React.useEffect(() => {
    if (!open) {
      setPreviewPngUrl(null);
      setPreviewPngBlob(null);
      return;
    }
    let cancelled = false;
    void renderLetterheadToPngBlob(sheetProps)
      .then(async (blob) => {
        const dataUrl = await blobToDataUrl(blob);
        if (!cancelled) {
          setPreviewPngBlob(blob);
          setPreviewPngUrl(dataUrl);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setPreviewPngBlob(null);
          setPreviewPngUrl(null);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [open, sheetProps]);

  const getPngBlob = async (): Promise<Blob> => {
    return previewPngBlob ?? renderLetterheadToPngBlob(sheetProps);
  };

  const handleDownloadPng = async () => {
    setDownloadingPng(true);
    try {
      const blob = await getPngBlob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      a.click();
      URL.revokeObjectURL(url);
    } finally {
      setDownloadingPng(false);
    }
  };

  const handleCopyImage = async () => {
    try {
      const blob = await getPngBlob();
      if (typeof ClipboardItem !== 'undefined' && navigator.clipboard?.write) {
        await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
        setCopiedImg(true);
        setTimeout(() => setCopiedImg(false), 2200);
      } else {
        await handleDownloadPng();
      }
    } catch {
      await handleDownloadPng();
    }
  };

  const handleDragStart = (e: React.DragEvent<HTMLImageElement>) => {
    if (!previewPngUrl) return;
    e.dataTransfer.effectAllowed = 'copy';
    // Allows dragging directly to Desktop / File Explorer as a real PNG file in Chrome & Edge
    e.dataTransfer.setData('DownloadURL', `image/png:${filename}:${previewPngUrl}`);
    // Allows dragging into dropzones / extension card that read dropped image data URIs
    e.dataTransfer.setData('text/uri-list', previewPngUrl);
    e.dataTransfer.setData('text/plain', previewPngUrl);
  };

  return (
    <Modal
      open={open}
      onOpenChange={onOpenChange}
      title={title}
      description={subtitle}
      maxWidthClass="max-w-4xl"
    >
      <div className="flex flex-col gap-4">
        {/* Image Export & Print Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-raised)] px-3.5 py-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="active">
              <ShieldCheck className="w-3.5 h-3.5" strokeWidth={1.75} />
              Customer Name omitted from letterhead
            </Badge>
            <Badge variant="neutral" mono>
              {sheetProps.vehicles.length} vehicle{sheetProps.vehicles.length === 1 ? '' : 's'}
            </Badge>
            {typeof totalAmount === 'number' && (
              <Badge variant="neutral" mono>
                Counter Fee {formatCurrencyINR(totalAmount)}
              </Badge>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button variant="whatsapp" size="sm" onClick={handleCopyImage}>
              {copiedImg ? (
                <>
                  <Check className="w-4 h-4" strokeWidth={1.75} />
                  Image Copied (Paste in Group)
                </>
              ) : (
                <>
                  <Copy className="w-4 h-4" strokeWidth={1.75} />
                  Copy Letterhead Image
                </>
              )}
            </Button>

            <Button
              variant="secondary"
              size="sm"
              disabled={downloadingPng}
              onClick={handleDownloadPng}
            >
              <Download className="w-3.5 h-3.5" strokeWidth={1.75} />
              {downloadingPng ? 'Rendering...' : 'Download PNG'}
            </Button>

            {onMarkSent && !isAlreadySent && (
              <Button variant="secondary" size="sm" onClick={onMarkSent}>
                <CheckCircle2 className="w-4 h-4" strokeWidth={1.75} />
                Mark Sent
              </Button>
            )}

            <Button variant="primary" size="sm" onClick={onPrint}>
              <Printer className="w-4 h-4" strokeWidth={1.75} />
              Print Text Only
            </Button>
          </div>
        </div>

        {/* Drag hint */}
        <div className="flex items-center gap-1.5 text-[12px] text-[var(--text-muted)]">
          <GripHorizontal className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
          <span>
            {previewPngUrl
              ? 'Drag the letterhead image below directly to Desktop, WhatsApp Web, or the extension card (right-click → Copy Image / Save Image also works).'
              : 'Preparing draggable PNG letterhead...'}
          </span>
        </div>

        {/* Draggable A4 PNG preview (falls back briefly to HTML sheet while rendering) */}
        <div className="w-full overflow-x-auto rounded-[8px] border border-[var(--border-hairline)] bg-[#e4e4e7] dark:bg-[#12141a] p-4 flex justify-start lg:justify-center">
          <div className="shrink-0 shadow-[0_4px_16px_rgba(0,0,0,0.12)] border border-[#d4d4d8] bg-white">
            {previewPngUrl ? (
              <img
                src={previewPngUrl}
                alt={`Letterhead ${filename}`}
                draggable={true}
                onDragStart={handleDragStart}
                className="block w-[794px] max-w-none h-auto cursor-grab active:cursor-grabbing select-none"
                title="Drag to Desktop, WhatsApp Web, or another tab"
              />
            ) : (
              <PrintLetterheadSheet {...sheetProps} />
            )}
          </div>
        </div>
      </div>
    </Modal>
  );
}
