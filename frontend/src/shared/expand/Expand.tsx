import { useEffect, useReducer, useRef, type ReactNode } from 'react';
import './expand.css';

/** 접힘 전환(200ms)이 끝난 뒤 마지막 내용을 내리는 시간임. */
const closeHoldMs = 240;

/**
 * 펼침·접힘 높이를 부드럽게 바꾸는 틀임(휴대폰 카드 상세). 내용은 열렸을 때만 그리며,
 * 접힐 때는 높이 전환이 끝날 때까지 마지막 내용을 잠시 유지함. 접힌 내용은 inert라 초점·보조기기에서 빠짐.
 */
export function Expand({ open, children }: { open: boolean; children?: ReactNode }) {
  const [, rerender] = useReducer((count: number) => count + 1, 0);
  // 접히는 동안 보여줄 마지막 내용임. 열려 있는 동안은 항상 최신 내용으로 둠.
  const last = useRef<ReactNode>(null);
  if (open) last.current = children;

  useEffect(() => {
    if (open || !last.current) return;
    const timer = window.setTimeout(() => {
      last.current = null;
      rerender();
    }, closeHoldMs);
    return () => window.clearTimeout(timer);
  }, [open]);

  return (
    <div className="crm-expand" data-open={open} inert={!open}>
      <div className="crm-expand-body">{open ? children : last.current}</div>
    </div>
  );
}
