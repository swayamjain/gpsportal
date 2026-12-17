import type { LetterheadMode, PortalSettings, SubmissionCategory, VehicleRow } from '@/types/dispatch';
import { formatLetterDate } from '@/lib/utils';

/**
 * NOTE ON PRINT PRIVACY:
 * `customerName` is intentionally omitted from PrintLetterheadProps so it can never be rendered
 * inside the @media print / PDF / PNG letterhead sheet.
 */
export interface PrintLetterheadProps {
  category: SubmissionCategory;
  millerId: string;
  letterheadHeaderUrl: string;
  letterheadFooterUrl?: string;
  letterheadMode: LetterheadMode;
  topMarginMm: number;
  createdAt: string;
  vehicles: VehicleRow[];
  settings: PortalSettings;
}

export function PrintLetterheadSheet({
  category,
  millerId,
  letterheadHeaderUrl,
  letterheadFooterUrl,
  letterheadMode,
  topMarginMm,
  createdAt,
  vehicles,
  settings,
}: PrintLetterheadProps) {
  const displayDate = formatLetterDate(createdAt);
  const effectiveIdLabel =
    millerId.trim() ||
    (category === 'truck_owner' ? settings.truckOwnerDefaultIdLabel : '');

  const isBlankPhysicalSheet = !letterheadHeaderUrl;

  return (
    <div className="a4-sheet flex flex-col justify-between overflow-hidden select-none">
      {/* Full-page letterhead renders in preview, omitted when printing onto physical paper */}
      {letterheadMode === 'full_page' && letterheadHeaderUrl && (
        <img
          src={letterheadHeaderUrl}
          alt="Letterhead"
          className="no-print absolute inset-0 w-full h-full object-fill pointer-events-none"
        />
      )}

      {/* Non-printing alignment guides when using a Blank Physical Sheet */}
      {isBlankPhysicalSheet && (
        <div
          aria-hidden="true"
          className="no-print pointer-events-none absolute inset-0 flex flex-col justify-between"
        >
          <div
            className="border-b border-dashed border-[#d4d4d8] flex items-end justify-between px-6 pb-1.5 text-[10px] font-mono-tabular text-[#a1a1aa]"
            style={{ height: `${topMarginMm}mm` }}
          >
            <span>PHYSICAL HEADER ZONE ({topMarginMm} mm — not printed)</span>
            <span>INSERT PRE-PRINTED LETTERHEAD IN TRAY</span>
          </div>
          <div className="h-[38mm] border-t border-dashed border-[#d4d4d8] flex items-start justify-end px-6 pt-1.5 text-[10px] font-mono-tabular text-[#a1a1aa]">
            <span>SEAL &amp; SIGN ZONE (not printed)</span>
          </div>
        </div>
      )}

      {/* Optional cropped header banner mode: invisible in print so exact header gap stays intact */}
      {letterheadMode === 'header_banner' && letterheadHeaderUrl && (
        <div className="w-full shrink-0 bg-transparent print:invisible">
          <img
            src={letterheadHeaderUrl}
            alt="Letterhead header"
            className="w-full block object-contain object-top max-h-[68mm]"
          />
        </div>
      )}

      {/* Main DMO letter body — transparent over the real letterhead paper */}
      <div
        className="relative z-10 flex-1 flex flex-col"
        style={{
          paddingTop:
            letterheadMode === 'full_page' || isBlankPhysicalSheet
              ? `${topMarginMm}mm`
              : '4mm',
          paddingLeft: '24mm',
          paddingRight: '20mm',
          paddingBottom: '8mm',
        }}
      >
        {/* Date right aligned */}
        <div className="text-right text-[11pt] font-medium tracking-tight mb-3 font-mono-tabular">
          DATE:-{displayDate}
        </div>

        {/* Recipient block */}
        <div className="text-[11pt] leading-[1.5] mb-3">
          <div>प्रति,</div>
          <div className="pl-12">{settings.dmoOfficeLine1}</div>
          <div className="pl-12">{settings.dmoOfficeLine2}</div>
        </div>

        {/* Subject & Salutation */}
        <div className="text-[10.5pt] leading-[1.45] mb-2">
          <span className="font-semibold">विषय: </span>
          <span>{settings.dmoSubject}</span>
        </div>
        <div className="text-[10.5pt] leading-[1.45] mb-1">आदरणीय सर/मैम,</div>
        <div className="text-[10.5pt] leading-[1.45] mb-2.5">
          मार्कफेड द्वारा धान/चावल परिवहन के लिए उपयोग में लाये जाने वाले वाहन निम्नलिखित हैं
        </div>

        {/* Transparent 4-column table directly on letterhead paper (Zero Customer Name) */}
        <table className="w-full border-collapse border border-[#1f1f1f] text-[10.5pt] bg-transparent">
          <thead>
            <tr>
              <th className="border border-[#1f1f1f] px-2 py-1.5 text-center font-semibold w-[10%] whitespace-nowrap">
                क्र.सं.
              </th>
              <th className="border border-[#1f1f1f] px-2.5 py-1.5 text-left font-semibold w-[26%]">
                वाहन नंबर
              </th>
              <th className="border border-[#1f1f1f] px-2.5 py-1.5 text-left font-semibold w-[38%]">
                डिवाइस आईएमईआई नंबर
              </th>
              <th className="border border-[#1f1f1f] px-2.5 py-1.5 text-left font-semibold w-[26%]">
                डिवाइस मेक/मॉडल
              </th>
            </tr>
          </thead>
          <tbody>
            {vehicles.map((row, idx) => (
              <tr key={row.id}>
                <td className="border border-[#1f1f1f] px-2 py-1.5 text-center font-mono-tabular">
                  {idx + 1}
                </td>
                <td className="border border-[#1f1f1f] px-2.5 py-1.5 font-mono-tabular font-medium">
                  {row.vehicleNumber}
                </td>
                <td className="border border-[#1f1f1f] px-2.5 py-1.5 font-mono-tabular">
                  {row.serialNumber}
                </td>
                <td className="border border-[#1f1f1f] px-2.5 py-1.5 font-mono-tabular">
                  {row.deviceName}
                </td>
              </tr>
            ))}
          </tbody>
        </table>

        {/* Declaration */}
        <p className="text-[10.5pt] leading-[1.5] mt-6">
          उपरोक्त वाहनों में धान / चावल परिवहन के लिए{' '}
          <span className="font-semibold">{settings.gpsProviderName}</span> द्वारा GPS सिस्टम
          Install / Integrate कर लिया गया है।
        </p>

        {/* Bottom Miller / Transport ID (seal & sign sit undisturbed at bottom of letterhead) */}
        <div className="mt-8 text-[10.5pt]">
          <span>मिलर/परिवहन आईडी: </span>
          <span className="font-mono-tabular font-semibold">{effectiveIdLabel}</span>
        </div>
      </div>

      {/* Footer border image only in header_banner mode (preview only) */}
      {letterheadMode === 'header_banner' && letterheadFooterUrl && (
        <div className="no-print relative z-10 w-full shrink-0 bg-white mt-auto">
          <img
            src={letterheadFooterUrl}
            alt="Letterhead footer"
            className="w-full block object-cover object-bottom max-h-[16mm]"
          />
        </div>
      )}
    </div>
  );
}
