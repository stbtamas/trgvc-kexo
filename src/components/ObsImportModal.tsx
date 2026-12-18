import { X } from 'lucide-react';
import { KexoLogoMark } from './KexoIcons';
import { ObsImportCommitPayload, ObsImportPanel } from './ObsImportPanel';

interface ObsImportModalProps {
  open: boolean;
  onClose: () => void;
  onCommitImport: (payload: ObsImportCommitPayload) => void;
}

export function ObsImportModal({ open, onClose, onCommitImport }: ObsImportModalProps) {
  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Import OBS Studio Scene Collection"
      data-testid="obs-import-modal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4"
    >
      <div className="w-full max-w-2xl rounded-2xl kexo-panel border border-white/[0.1] shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
        <div className="flex items-start justify-between gap-4 px-6 py-4 border-b border-white/[0.06] shrink-0">
          <div className="flex items-start gap-3">
            <KexoLogoMark className="w-9 h-9 shrink-0 mt-0.5" />
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#E11D48]">
                OBS Studio Compatibility
              </p>
              <h2 className="font-display text-base font-bold text-[#FAFAFA] mt-0.5">
                Import OBS Scene Collection (.json)
              </h2>
              <p className="text-xs text-[#A1A1AA] mt-0.5">
                Accurately reconstructs scenes, nested folder groups, source coordinates, chroma key, color grading, blur, and audio filters.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close OBS import dialog"
            className="p-1.5 rounded-lg text-[#71717A] hover:text-[#FAFAFA] hover:bg-white/[0.06] transition-colors shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto">
          <ObsImportPanel
            compact
            onCommitImport={(payload) => {
              onCommitImport(payload);
              onClose();
            }}
          />
        </div>
      </div>
    </div>
  );
}
