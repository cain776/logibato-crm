import {
  createContext,
  useContext,
  useEffect,
  useState,
  type RefObject,
  type SetStateAction,
} from 'react';

export const PanelResetContext = createContext(0);

// Reset presentation only; preserve search inputs, results and unsaved edits.
export function usePanelExpanded(defaultExpanded: boolean) {
  const revision = useContext(PanelResetContext);
  const [state, setState] = useState({ revision, expanded: defaultExpanded });
  const expanded = state.revision === revision ? state.expanded : defaultExpanded;
  function setExpanded(value: SetStateAction<boolean>) {
    setState((current) => {
      const previous = current.revision === revision ? current.expanded : defaultExpanded;
      return { revision, expanded: typeof value === 'function' ? value(previous) : value };
    });
  }
  return [expanded, setExpanded] as const;
}

/** 펼친 패널의 조상 경로 밖에 있는 내용을 감추고 접을 때 원래 상태로 복구함. */
export function useExpandedPanelIsolation(ref: RefObject<HTMLElement | null>, expanded: boolean) {
  useEffect(() => {
    if (!expanded || !ref.current) return;
    const panel = ref.current;
    const boundary = panel.closest('.lb-main') ?? panel.parentElement;
    const hiddenElements = new Map<HTMLElement, boolean>();
    let branch: HTMLElement = panel;
    while (branch.parentElement) {
      const parent = branch.parentElement;
      for (const sibling of parent.children) {
        if (sibling instanceof HTMLElement && sibling !== branch) {
          hiddenElements.set(sibling, sibling.hidden);
          sibling.hidden = true;
        }
      }
      if (parent === boundary) break;
      branch = parent;
    }
    return () => {
      for (const [element, wasHidden] of hiddenElements) element.hidden = wasHidden;
    };
  }, [ref, expanded]);
}
