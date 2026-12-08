import React, { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { IconX } from '../../icons';

interface ModalProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  children: React.ReactNode;
  maxWidth?: 'sm' | 'md' | 'lg' | 'xl' | '2xl' | '4xl';
}

export const Modal: React.FC<ModalProps> = ({
  isOpen,
  onClose,
  title,
  subtitle,
  children,
  maxWidth = 'lg',
}) => {
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    if (isOpen) {
      document.body.style.overflow = 'hidden';
      window.addEventListener('keydown', handleKeyDown);
    }
    return () => {
      document.body.style.overflow = 'unset';
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const widthMap = {
    sm: 'max-w-sm',
    md: 'max-w-md',
    lg: 'max-w-lg',
    xl: 'max-w-xl',
    '2xl': 'max-w-2xl',
    '4xl': 'max-w-4xl',
  };

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto p-4 sm:p-6">
      <div
        className="fixed inset-0 bg-black/55 backdrop-blur-[2px] transition-opacity duration-150"
        onClick={onClose}
      />

      <div
        role="dialog"
        aria-modal="true"
        className={`relative z-10 my-8 w-full ${widthMap[maxWidth]} overflow-hidden rounded-2xl border border-[var(--ui-border-strong)] bg-[var(--ui-surface)] text-[var(--ui-text)] shadow-[var(--shadow-popover)]`}
      >
        <div className="flex items-start justify-between gap-4 border-b border-[var(--ui-border)] bg-[var(--ui-surface-raised)] px-6 py-4">
          <div className="min-w-0">
            <h3 className="text-base font-semibold leading-snug text-[var(--ui-text)]">
              {title}
            </h3>
            {subtitle && (
              <p className="mt-1 text-xs leading-5 text-[var(--ui-muted)]">
                {subtitle}
              </p>
            )}
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            title="Close modal"
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[var(--ui-subtle)] transition-colors hover:bg-[var(--ui-surface)] hover:text-[var(--ui-text)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ui-accent)]"
          >
            <IconX className="h-4 w-4" strokeWidth={1.75} />
          </button>
        </div>

        <div className="max-h-[calc(85vh-120px)] overflow-y-auto p-6 text-[var(--ui-text)]">
          {children}
        </div>
      </div>
    </div>,
    document.body,
  );
};
