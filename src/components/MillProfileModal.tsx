import * as React from 'react';
import { Upload, RotateCcw, Image as ImageIcon } from 'lucide-react';
import { Button, FieldLabel, Input, Modal, SegmentedOptionButton } from '@/components/ui/primitives';
import type { LetterheadMode, MillProfile } from '@/types/dispatch';
import { createUuid, normalizeWhatsappNumber } from '@/lib/utils';
import { DEFAULT_RICE_MILL_LETTERHEAD, fileToDataUrl } from '@/services/storageService';

interface MillProfileModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initialProfile?: MillProfile | null;
  onSave: (profile: MillProfile) => Promise<void> | void;
}

export function MillProfileModal({
  open,
  onOpenChange,
  initialProfile,
  onSave,
}: MillProfileModalProps) {
  const [millName, setMillName] = React.useState('');
  const [millerId, setMillerId] = React.useState('');
  const [defaultContactName, setDefaultContactName] = React.useState('');
  const [defaultWhatsapp, setDefaultWhatsapp] = React.useState('');
  const [letterheadImageDataUrl, setLetterheadImageDataUrl] = React.useState(
    DEFAULT_RICE_MILL_LETTERHEAD
  );
  const [letterheadFooterDataUrl, setLetterheadFooterDataUrl] = React.useState<string | undefined>(
    undefined
  );
  const [letterheadMode, setLetterheadMode] = React.useState<LetterheadMode>('full_page');
  const [topMarginMm, setTopMarginMm] = React.useState(74);
  const [letterheadHasSignature, setLetterheadHasSignature] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [saving, setSaving] = React.useState(false);

  React.useEffect(() => {
    if (!open) return;
    if (initialProfile) {
      setMillName(initialProfile.millName);
      setMillerId(initialProfile.millerId);
      setDefaultContactName(initialProfile.defaultContactName);
      setDefaultWhatsapp(initialProfile.defaultWhatsapp);
      setLetterheadImageDataUrl(
        initialProfile.letterheadImageDataUrl || DEFAULT_RICE_MILL_LETTERHEAD
      );
      setLetterheadFooterDataUrl(initialProfile.letterheadFooterDataUrl);
      setLetterheadMode(initialProfile.letterheadMode || 'full_page');
      setTopMarginMm(initialProfile.topMarginMm ?? 74);
      setLetterheadHasSignature(Boolean(initialProfile.letterheadHasSignature));
    } else {
      setMillName('');
      setMillerId('');
      setDefaultContactName('');
      setDefaultWhatsapp('');
      setLetterheadImageDataUrl(DEFAULT_RICE_MILL_LETTERHEAD);
      setLetterheadFooterDataUrl(undefined);
      setLetterheadMode('full_page');
      setTopMarginMm(74);
      setLetterheadHasSignature(false);
    }
    setError(null);
  }, [open, initialProfile]);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await fileToDataUrl(file);
      setLetterheadMode('full_page');
      setTopMarginMm(74);
      setLetterheadImageDataUrl(dataUrl);
      setLetterheadFooterDataUrl(undefined);
    } catch {
      setError('Could not load the selected image file. Try a PNG or JPG image.');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = millName.trim();
    const cleanId = millerId.trim().toUpperCase();
    if (!cleanName) {
      setError('Enter the Rice Mill name');
      return;
    }
    if (!cleanId) {
      setError('Enter the Miller ID (printed on letterhead)');
      return;
    }
    setSaving(true);
    try {
      const profile: MillProfile = {
        id: initialProfile?.id ?? createUuid(),
        millName: cleanName,
        millerId: cleanId,
        letterheadImageDataUrl: letterheadImageDataUrl || DEFAULT_RICE_MILL_LETTERHEAD,
        letterheadFooterDataUrl,
        letterheadMode,
        topMarginMm,
        letterheadHasSignature,
        defaultContactName: defaultContactName.trim(),
        defaultWhatsapp: normalizeWhatsappNumber(defaultWhatsapp),
        createdAt: initialProfile?.createdAt ?? new Date().toISOString(),
      };
      await onSave(profile);
      onOpenChange(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save mill profile');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onOpenChange={onOpenChange}
      title={initialProfile ? 'Edit Rice Mill Profile' : 'New Rice Mill Profile'}
      description="Store the mill's Miller ID, clean letterhead image, and phone number"
      maxWidthClass="max-w-xl"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {error && (
          <div className="rounded-[6px] border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] px-3 py-2 text-[13px] text-[var(--status-danger)]">
            {error}
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <FieldLabel htmlFor="mill-name-input">Mill Name</FieldLabel>
            <Input
              id="mill-name-input"
              value={millName}
              onChange={(e) => setMillName(e.target.value)}
              placeholder="Maa Ambey Rice Mill"
              autoFocus
            />
          </div>
          <div>
            <FieldLabel htmlFor="miller-id-input" hint="Printed on slip">
              Miller ID
            </FieldLabel>
            <Input
              id="miller-id-input"
              mono
              value={millerId}
              onChange={(e) => setMillerId(e.target.value.toUpperCase())}
              placeholder="MA572067"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <FieldLabel htmlFor="mill-wa-input" hint="10 digits">
              Mill Mobile Number
            </FieldLabel>
            <Input
              id="mill-wa-input"
              mono
              inputMode="numeric"
              value={defaultWhatsapp}
              onChange={(e) => setDefaultWhatsapp(normalizeWhatsappNumber(e.target.value))}
              placeholder="9713117797"
            />
          </div>
          <div>
            <FieldLabel htmlFor="mill-contact-input" hint="Optional · internal">
              Contact Person
            </FieldLabel>
            <Input
              id="mill-contact-input"
              value={defaultContactName}
              onChange={(e) => setDefaultContactName(e.target.value)}
              placeholder="Optional"
            />
          </div>
        </div>

        {/* Variable Letterhead Image Upload */}
        <div className="rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-raised)] p-3 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="text-[13px] font-medium text-[var(--text-primary)]">
                Mill Letterhead Image
              </div>
              <div className="text-[12px] text-[var(--text-muted)]">
                Upload a clean full-page A4 letterhead or cropped header banner
              </div>
            </div>
            <div className="flex items-center gap-2">
              <label className="inline-flex items-center gap-1.5 h-8 px-3 rounded-[6px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[13px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-page)] cursor-pointer">
                <Upload className="w-3.5 h-3.5" strokeWidth={1.75} />
                Upload Image
                <input
                  type="file"
                  accept="image/*"
                  className="sr-only"
                  onChange={handleFileChange}
                />
              </label>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => {
                  setLetterheadImageDataUrl(DEFAULT_RICE_MILL_LETTERHEAD);
                  setLetterheadFooterDataUrl(undefined);
                  setLetterheadMode('full_page');
                  setTopMarginMm(74);
                }}
              >
                <RotateCcw className="w-3.5 h-3.5" strokeWidth={1.75} />
                Default
              </Button>
            </div>
          </div>

          <div className="rounded-[6px] border border-[var(--border-hairline)] bg-white p-2 flex items-center justify-center max-h-36 overflow-hidden">
            {letterheadImageDataUrl ? (
              <img
                src={letterheadImageDataUrl}
                alt="Selected mill letterhead preview"
                className="max-h-32 w-auto object-contain"
              />
            ) : (
              <div className="flex items-center gap-2 text-[12px] text-[#71717a] py-6">
                <ImageIcon className="w-4 h-4" strokeWidth={1.75} />
                No image selected
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <div
              role="radiogroup"
              aria-label="Letterhead placement mode"
              className="inline-flex items-center rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-sunken)] p-0.5"
            >
              <SegmentedOptionButton
                active={letterheadMode === 'header_banner'}
                onClick={() => setLetterheadMode('header_banner')}
              >
                Header Banner
              </SegmentedOptionButton>
              <SegmentedOptionButton
                active={letterheadMode === 'full_page'}
                onClick={() => setLetterheadMode('full_page')}
              >
                Full-Page A4
              </SegmentedOptionButton>
            </div>

            {letterheadMode === 'full_page' && (
              <div className="flex items-center gap-2">
                <label
                  htmlFor="mill-top-margin"
                  className="text-[12px] text-[var(--text-secondary)]"
                >
                  Top safe zone (mm)
                </label>
                <Input
                  id="mill-top-margin"
                  type="number"
                  mono
                  min={20}
                  max={130}
                  value={topMarginMm}
                  onChange={(e) => setTopMarginMm(Number(e.target.value) || 64)}
                  className="w-20 h-8 text-[13px]"
                />
              </div>
            )}
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 pt-2 border-t border-[var(--border-hairline)]">
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" disabled={saving}>
            {saving ? 'Saving...' : initialProfile ? 'Save Changes' : 'Create Mill Profile'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
