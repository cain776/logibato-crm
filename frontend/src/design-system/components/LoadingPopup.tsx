import { createPortal } from 'react-dom';
import './loading-popup.css';

/** Small centered status card for short waits where the page has nothing else to show yet. */
export function LoadingPopup({ message }: { message: string }) {
  return createPortal(
    <div className="lb-loading-popup-backdrop">
      <div className="lb-loading-popup" role="status" aria-live="polite">
        <span className="lb-loading-popup-spinner" aria-hidden="true" />
        <span className="lb-loading-popup-copy">
          <span>{message}</span>
          <span className="lb-loading-popup-description">잠시만 기다려 주세요.</span>
        </span>
      </div>
    </div>,
    document.body,
  );
}
