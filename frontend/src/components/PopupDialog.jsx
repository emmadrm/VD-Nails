import { useId } from 'react';
import './PopupDialog.css';

const icons = {
  success: (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="m5 12 4.5 4.5L19 7" />
    </svg>
  ),
  error: (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M12 7v6m0 4h.01M10.3 3.9 2.9 17a2 2 0 0 0 1.7 3h14.8a2 2 0 0 0 1.7-3l-7.4-13.1a2 2 0 0 0-3.4 0Z" />
    </svg>
  ),
  warning: (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M12 7v6m0 4h.01M10.3 3.9 2.9 17a2 2 0 0 0 1.7 3h14.8a2 2 0 0 0 1.7-3l-7.4-13.1a2 2 0 0 0-3.4 0Z" />
    </svg>
  ),
  info: (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M12 11v6m0-10h.01M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z" />
    </svg>
  )
};

export default function PopupDialog({
  title,
  message,
  variant = 'info',
  actions,
  onClose,
  busy = false
}) {
  const titleId = useId();
  const messageId = useId();
  const dialogActions = actions?.length
    ? actions
    : [{ label: 'ΟΚ', onClick: onClose, variant: 'primary' }];

  return (
    <div className="app-popup-backdrop">
      <section
        className={`app-popup app-popup--${variant}`}
        role="alertdialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={messageId}
      >
        <div className="app-popup-icon">{icons[variant] || icons.info}</div>
        <h2 id={titleId} className="app-popup-title">{title}</h2>
        <p id={messageId} className="app-popup-message">{message}</p>
        <div className="app-popup-actions">
          {dialogActions.map((action, index) => (
            <button
              key={`${action.label}-${index}`}
              type="button"
              className={`app-popup-button app-popup-button--${action.variant || 'primary'}`}
              onClick={action.onClick}
              disabled={busy || action.disabled}
              autoFocus={index === dialogActions.length - 1}
            >
              {action.label}
            </button>
          ))}
        </div>
      </section>
    </div>
  );
}
