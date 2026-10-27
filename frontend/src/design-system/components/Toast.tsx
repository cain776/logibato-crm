import { useEffect, useRef } from 'react';
import { Icon } from './Icon';

export function Toast({
  message,
  onClose,
  duration = 3000,
}: {
  message: string;
  onClose: () => void;
  duration?: number;
}) {
  const close = useRef(onClose);
  close.current = onClose;

  useEffect(() => {
    const timer = window.setTimeout(() => close.current(), duration);
    return () => window.clearTimeout(timer);
  }, [duration, message]);

  return (
    <div className="lb-toast" role="alert">
      <span>{message}</span>
      <button type="button" aria-label="알림 닫기" onClick={onClose}>
        <Icon name="close" size="sm" />
      </button>
    </div>
  );
}
