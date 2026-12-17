import * as React from 'react';
import { Upload, Camera, RotateCcw } from 'lucide-react';
import { Button, Input, Modal } from '@/components/ui/primitives';
import type { LetterheadMode } from '@/types/dispatch';
import { cn } from '@/lib/utils';
import { fileToDataUrl } from '@/services/storageService';

interface LetterheadUploaderProps {
  title: string;
  subtitle: string;
  imageUrl: string;
  isDefault: boolean;
  mode: LetterheadMode;
  topMarginMm: number;
  onTopMarginChange: (mm: number) => void;
  onImageSelected: (dataUrl: string) => void;
  onResetDefault?: () => void;
  topMarginInputId?: string;
}

export function LetterheadUploader({
  title,
  subtitle,
  imageUrl,
  isDefault,
  mode,
  topMarginMm,
  onTopMarginChange,
  onImageSelected,
  onResetDefault,
  topMarginInputId = 'letterhead-top-mm',
}: LetterheadUploaderProps) {
  const [dragging, setDragging] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [cameraModalOpen, setCameraModalOpen] = React.useState(false);
  const [cameraError, setCameraError] = React.useState<string | null>(null);

  const cameraFileInputRef = React.useRef<HTMLInputElement | null>(null);
  const videoRef = React.useRef<HTMLVideoElement | null>(null);
  const streamRef = React.useRef<MediaStream | null>(null);

  const processFile = async (file: File | undefined) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setError('Please select or drop an image file (JPG, PNG, WebP)');
      return;
    }
    setError(null);
    try {
      const dataUrl = await fileToDataUrl(file);
      onImageSelected(dataUrl);
    } catch {
      setError('Could not read the selected image');
    }
  };

  const stopCameraStream = React.useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
  }, []);

  React.useEffect(() => {
    if (!cameraModalOpen) {
      stopCameraStream();
      return;
    }
    let cancelled = false;
    setCameraError(null);

    const startStream = async () => {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' }, width: { ideal: 1600 } },
          audio: false,
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
        }
      } catch {
        if (!cancelled) {
          setCameraError(
            'Camera unavailable or permission denied. Use Upload File or drag & drop instead.'
          );
        }
      }
    };

    void startStream();
    return () => {
      cancelled = true;
      stopCameraStream();
    };
  }, [cameraModalOpen, stopCameraStream]);

  const handleOpenCamera = () => {
    const isCoarsePointer =
      typeof window !== 'undefined' &&
      (window.matchMedia('(pointer: coarse)').matches ||
        /Android|iPhone|iPad|iPod/i.test(navigator.userAgent));

    // On phones/tablets, native camera capture gives full-resolution document photos.
    if (isCoarsePointer || !navigator.mediaDevices?.getUserMedia) {
      cameraFileInputRef.current?.click();
      return;
    }
    setCameraModalOpen(true);
  };

  const handleCaptureFrame = () => {
    const video = videoRef.current;
    if (!video || !video.videoWidth) return;
    const maxW = 1100;
    const scale = video.videoWidth > maxW ? maxW / video.videoWidth : 1;
    const w = Math.max(1, Math.round(video.videoWidth * scale));
    const h = Math.max(1, Math.round(video.videoHeight * scale));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, w, h);
    onImageSelected(canvas.toDataURL('image/jpeg', 0.8));
    setCameraModalOpen(false);
  };

  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node)) {
          setDragging(false);
        }
      }}
      onDrop={(e) => {
        e.preventDefault();
        setDragging(false);
        void processFile(e.dataTransfer.files?.[0]);
      }}
      className={cn(
        'rounded-[8px] border transition-colors p-3 space-y-2.5',
        dragging
          ? 'border-[var(--text-primary)] bg-[var(--bg-surface)]'
          : 'border-dashed border-[var(--border-strong)] bg-[var(--bg-raised)]'
      )}
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        <div className="flex items-center gap-3 min-w-0">
          <div className="h-14 w-12 rounded-[6px] border border-[var(--border-hairline)] bg-white p-0.5 shrink-0 flex items-center justify-center overflow-hidden">
            {imageUrl ? (
              <img
                src={imageUrl}
                alt="Letterhead preview"
                className="max-h-full max-w-full object-contain"
              />
            ) : (
              <span className="text-[9px] font-mono-tabular text-[#a1a1aa] text-center leading-tight px-0.5">
                BLANK A4
              </span>
            )}
          </div>
          <div className="min-w-0">
            <div className="text-[13px] font-medium text-[var(--text-primary)] truncate">
              {title}
            </div>
            <div className="text-[12px] text-[var(--text-muted)]">
              {dragging
                ? 'Drop letterhead image here'
                : isDefault
                  ? `${subtitle} · Drag & drop or Camera optional`
                  : 'Custom letterhead ready · Drag & drop to replace'}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {mode === 'full_page' && (
            <div className="flex items-center gap-1.5">
              <label
                htmlFor={topMarginInputId}
                className="text-[12px] text-[var(--text-secondary)] whitespace-nowrap"
              >
                Top mm
              </label>
              <Input
                id={topMarginInputId}
                type="number"
                mono
                min={20}
                max={130}
                value={topMarginMm}
                onChange={(e) => onTopMarginChange(Number(e.target.value) || 74)}
                className="w-16 h-8 text-[12px]"
              />
            </div>
          )}

          <label className="inline-flex items-center gap-1.5 h-8 px-2.5 sm:px-3 rounded-[6px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[13px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-page)] cursor-pointer">
            <Upload className="w-3.5 h-3.5" strokeWidth={1.75} />
            <span>Upload</span>
            <input
              type="file"
              accept="image/*"
              className="sr-only"
              onChange={(e) => {
                void processFile(e.target.files?.[0]);
                e.target.value = '';
              }}
            />
          </label>

          <Button size="sm" variant="secondary" onClick={handleOpenCamera}>
            <Camera className="w-3.5 h-3.5" strokeWidth={1.75} />
            <span>Camera</span>
          </Button>

          {/* Native mobile camera trigger */}
          <input
            ref={cameraFileInputRef}
            type="file"
            accept="image/*"
            capture="environment"
            className="sr-only"
            onChange={(e) => {
              void processFile(e.target.files?.[0]);
              e.target.value = '';
            }}
          />

          {!isDefault && onResetDefault && (
            <Button size="sm" variant="ghost" onClick={onResetDefault}>
              <RotateCcw className="w-3.5 h-3.5" strokeWidth={1.75} />
              <span className="hidden sm:inline">Reset</span>
            </Button>
          )}
        </div>
      </div>

      {error && (
        <div className="text-[12px] text-[var(--status-danger)]">{error}</div>
      )}

      {/* Desktop Webcam Capture Modal */}
      <Modal
        open={cameraModalOpen}
        onOpenChange={setCameraModalOpen}
        title="Capture Letterhead Photo"
        description="Hold the letterhead flat inside the frame and click Capture"
        maxWidthClass="max-w-lg"
      >
        <div className="space-y-3">
          {cameraError ? (
            <div className="rounded-[6px] border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] px-3 py-2 text-[13px] text-[var(--status-danger)]">
              {cameraError}
            </div>
          ) : (
            <div className="rounded-[8px] border border-[var(--border-hairline)] bg-[#0f1115] overflow-hidden aspect-[3/4] max-h-[60vh] mx-auto flex items-center justify-center">
              <video
                ref={videoRef}
                autoPlay
                playsInline
                muted
                className="w-full h-full object-contain"
              />
            </div>
          )}

          <div className="flex items-center justify-between gap-2 pt-1">
            <Button
              size="sm"
              variant="secondary"
              onClick={() => {
                setCameraModalOpen(false);
                cameraFileInputRef.current?.click();
              }}
            >
              Choose Image File Instead
            </Button>
            <div className="flex items-center gap-2">
              <Button size="sm" variant="ghost" onClick={() => setCameraModalOpen(false)}>
                Cancel
              </Button>
              {!cameraError && (
                <Button size="sm" variant="primary" onClick={handleCaptureFrame}>
                  <Camera className="w-3.5 h-3.5" strokeWidth={1.75} />
                  Capture
                </Button>
              )}
            </div>
          </div>
        </div>
      </Modal>
    </div>
  );
}
