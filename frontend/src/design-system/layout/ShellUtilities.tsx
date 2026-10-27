import { useEffect, useId, useRef, useState } from 'react';
import { Button } from '../components/controls';
import { Icon } from '../components/Icon';

export function ShellUtilities({ title, mobile }: { title: string; mobile: boolean }) {
  const [helpOpen, setHelpOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [fullscreen, setFullscreen] = useState(Boolean(document.fullscreenElement));
  const [fullscreenError, setFullscreenError] = useState('');
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const help = useRef<HTMLElement>(null);
  const helpId = useId();
  const moreId = useId();

  useEffect(() => {
    const update = () => setFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', update);
    return () => document.removeEventListener('fullscreenchange', update);
  }, []);

  useEffect(() => {
    if (!helpOpen && !moreOpen) return;
    const dismiss = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) {
        setHelpOpen(false);
        setMoreOpen(false);
      }
    };
    document.addEventListener('pointerdown', dismiss);
    return () => document.removeEventListener('pointerdown', dismiss);
  }, [helpOpen, moreOpen]);

  useEffect(() => {
    if (moreOpen) root.current?.querySelector<HTMLButtonElement>('[role="menuitem"]')?.focus();
    else if (helpOpen) help.current?.focus();
  }, [helpOpen, moreOpen]);

  async function toggleFullscreen() {
    setFullscreenError('');
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    } catch {
      setFullscreenError('전체화면을 전환하지 못했습니다. 브라우저 설정을 확인해 주세요.');
    }
  }

  function openHelp() {
    setMoreOpen(false);
    setHelpOpen((current) => !current);
  }

  return (
    <div
      className="lb-shell-utilities"
      ref={root}
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          setHelpOpen(false);
          setMoreOpen(false);
          trigger.current?.focus();
        }
      }}
    >
      {mobile ? (
        <Button
          ref={trigger}
          variant="ghost"
          className="lb-icon-button"
          aria-label="상단 도구"
          aria-haspopup="menu"
          aria-expanded={moreOpen}
          aria-controls={moreOpen ? moreId : undefined}
          onClick={() => {
            setHelpOpen(false);
            setMoreOpen((current) => !current);
          }}
        >
          <Icon name="more" />
        </Button>
      ) : (
        <>
          <Button
            ref={trigger}
            variant="ghost"
            className="lb-icon-button"
            aria-label={`${title} 화면 도움말`}
            aria-haspopup="dialog"
            aria-expanded={helpOpen}
            aria-controls={helpOpen ? helpId : undefined}
            title="화면 도움말"
            onClick={openHelp}
          >
            <Icon name="help" />
          </Button>
          <span className="lb-shell-utility-divider" aria-hidden="true" />
          <Button
            variant="ghost"
            className="lb-icon-button"
            aria-label={fullscreen ? '전체화면 종료' : '전체화면'}
            title={fullscreen ? '전체화면 종료' : '전체화면'}
            onClick={() => void toggleFullscreen()}
          >
            <Icon name={fullscreen ? 'fullscreenExit' : 'fullscreen'} />
          </Button>
        </>
      )}

      {moreOpen && (
        <div id={moreId} className="lb-shell-utility-menu" role="menu" aria-label="상단 도구">
          <Button variant="ghost" role="menuitem" onClick={openHelp}>
            <Icon name="help" />
            화면 도움말
          </Button>
          <Button
            variant="ghost"
            role="menuitem"
            onClick={() => {
              setMoreOpen(false);
              void toggleFullscreen();
            }}
          >
            <Icon name={fullscreen ? 'fullscreenExit' : 'fullscreen'} />
            {fullscreen ? '전체화면 종료' : '전체화면'}
          </Button>
        </div>
      )}

      {helpOpen && (
        <section
          ref={help}
          tabIndex={-1}
          id={helpId}
          className="lb-shell-help"
          data-initial-focus=""
          onBlur={(event) => event.currentTarget.removeAttribute('data-initial-focus')}
          role="dialog"
          aria-label={`${title} 화면 도움말`}
        >
          <strong>{title} 화면 도움말</strong>
          <p>조회 조건과 작업 버튼은 현재 권한과 선택한 작업 범위에 따라 표시됩니다.</p>
          <small>
            대리접속 중에는 왼쪽 메뉴에서 대상 셀러를 확인하고 관리자 화면으로 복귀할 수 있습니다.
          </small>
        </section>
      )}
      {fullscreenError && (
        <span className="sr-only" role="alert">
          {fullscreenError}
        </span>
      )}
    </div>
  );
}
