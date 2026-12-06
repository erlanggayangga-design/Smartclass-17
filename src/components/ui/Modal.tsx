import { useEffect, type ReactNode } from 'react';
import { X } from 'lucide-react';

interface ModalProps {
  open: boolean;
  title: string;
  description?: string;
  onClose: () => void;
  disabled?: boolean;
  size?: 'md' | 'lg';
  children: ReactNode;
}

export function Modal({
  open,
  title,
  description,
  onClose,
  disabled = false,
  size = 'md',
  children,
}: ModalProps) {
  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !disabled) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, disabled, onClose]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="modal-heading"
      className="fixed inset-0 z-50 flex items-end justify-center bg-[#0F172A]/45 sm:items-center sm:p-4"
      onClick={() => {
        if (!disabled) onClose();
      }}
    >
      <div
        className={[
          'flex max-h-[90vh] w-full flex-col rounded-t-2xl border border-[#E2E8F0] bg-white sm:rounded-lg',
          size === 'lg' ? 'sm:max-w-2xl' : 'sm:max-w-lg',
        ].join(' ')}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4 border-b border-[#E2E8F0] px-5 py-4 sm:px-6">
          <div className="min-w-0">
            <h2 id="modal-heading" className="text-base font-semibold text-[#0F172A]">
              {title}
            </h2>
            {description && (
              <p className="mt-0.5 text-xs text-[#64748B]">{description}</p>
            )}
          </div>
          <button
            type="button"
            disabled={disabled}
            onClick={onClose}
            aria-label={`Tutup dialog ${title}`}
            className="-mr-1.5 -mt-1 flex h-10 w-10 shrink-0 items-center justify-center rounded-md text-[#64748B] transition-colors hover:bg-[#F1F5F9] hover:text-[#0F172A] disabled:opacity-40 cursor-pointer"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
        <div className="overflow-y-auto px-5 py-5 sm:px-6">{children}</div>
      </div>
    </div>
  );
}
