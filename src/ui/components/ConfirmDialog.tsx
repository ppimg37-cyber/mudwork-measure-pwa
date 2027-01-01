import { useEffect, useId, useRef } from 'react';

interface ConfirmDialogProps {
  open: boolean;
  title: string;
  message: string;
  confirmLabel: string;
  cancelLabel?: string;
  secondaryAction?: {
    label: string;
    onClick: () => void;
  };
  danger?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmDialog({
  open,
  title,
  message,
  confirmLabel,
  cancelLabel = '取消',
  secondaryAction,
  danger = false,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  return (
    <dialog
      ref={dialogRef}
      className="app-dialog"
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault();
        onCancel();
      }}
    >
      <h1 id={titleId}>{title}</h1>
      <p style={{ margin: 0 }}>{message}</p>
      <div className="dialog-actions">
        <button type="button" className="btn btn-outline" autoFocus onClick={onCancel}>
          {cancelLabel}
        </button>
        {secondaryAction && (
          <button
            type="button"
            className="btn btn-primary"
            onClick={secondaryAction.onClick}
          >
            {secondaryAction.label}
          </button>
        )}
        <button
          type="button"
          className={`btn ${danger ? 'btn-danger' : 'btn-accent'}`}
          onClick={onConfirm}
        >
          {confirmLabel}
        </button>
      </div>
    </dialog>
  );
}
