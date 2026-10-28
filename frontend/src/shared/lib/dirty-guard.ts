import { useEffect } from 'react';

// 저장하지 않은 변경이 있는 칸들임. 메뉴 이동(앱의 라우터 차단)이 이 값으로 확인 창을 띄움.
const dirtyOwners = new Set<symbol>();
export const hasUnsavedChanges = () => dirtyOwners.size > 0;

/**
 * 저장하지 않은 변경을 목록 화면에 알리고, 창을 닫거나 새로고침할 때 브라우저 확인을 띄움.
 * 다른 메뉴로 옮길 때의 확인은 앱이 hasUnsavedChanges로 함.
 */
export function useDirtyGuard(dirty: boolean, onDirtyChange: (dirty: boolean) => void) {
  useEffect(() => onDirtyChange(dirty), [dirty, onDirtyChange]);
  useEffect(() => () => onDirtyChange(false), [onDirtyChange]);
  useEffect(() => {
    if (!dirty) return;
    const owner = Symbol('dirty');
    dirtyOwners.add(owner);
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => {
      dirtyOwners.delete(owner);
      window.removeEventListener('beforeunload', warn);
    };
  }, [dirty]);
}
