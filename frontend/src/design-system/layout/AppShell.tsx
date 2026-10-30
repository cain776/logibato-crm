import {
  Suspense,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
  type Ref,
} from 'react';
import { Button } from '../components/controls';
import { ErrorBoundary, type RenderFailure } from '../components/ErrorBoundary';
import { Select, type SelectOption } from '../components/Select';
import { Icon } from '../components/Icon';
import { LoadingPopup } from '../components/LoadingPopup';
import { PanelResetContext } from '../components/panel-state';
import { UserMenu } from './UserMenu';
import { ShellUtilities } from './ShellUtilities';
import {
  SidebarNav,
  favoritesGroupId,
  type FavoriteMenus,
  type NavigationGroup,
  type NavigationItem,
} from './SidebarNav';

export type { FavoriteMenus, NavigationGroup, NavigationItem };
export type ContextSelector = {
  disabled?: boolean;
  value: string;
  options: readonly SelectOption[];
  onChange: (value: string) => void;
};
export type ExecutionContext = {
  label: string;
  onReturn: () => void;
  busy?: boolean;
  seller?: ContextSelector;
};
export type AppShellProps = {
  children: ReactNode;
  title: string;
  serviceLabel?: 'OMS' | 'WMS';
  /** 기본 로고 대신 표시할 사이트 이름임. 데스크톱 메뉴와 휴대폰 서랍 모두 글자로 보이며, 있으면 서랍의 serviceLabel은 숨김. */
  brandLabel?: string;
  tabs?: ReactNode;
  navigation: readonly NavigationGroup[];
  activeMenuId: string;
  onNavigate: (id: string) => void;
  center?: ContextSelector;
  seller?: ContextSelector;
  executionContext?: ExecutionContext;
  favorites?: FavoriteMenus;
  user: { name: string; loginId?: string | null; role?: string };
  onLogout?: () => void;
  onProfile?: () => void;
  /** 본문 렌더 실패에서 벗어날 기본 경로임. */
  onHome?: () => void;
  /** 본문 렌더 실패를 남길 곳임. 어디에 남길지는 app 계층이 정함. */
  onRenderFailure?: (failure: RenderFailure) => void;
  /**
   * 바뀌면 본문 오류 화면을 지우는 값임. 제목이 같은 헤더 탭끼리 이동해도 오류가 남지 않게 app이 현재
   * 주소를 넘김. 없으면 제목을 씀.
   */
  contentKey?: string;
  sidebarTheme?: 'light' | 'dark';
};

export function Sidebar({
  navigation,
  activeMenuId,
  onNavigate,
  center,
  seller,
  executionContext,
  favorites,
  user,
  onLogout,
  onProfile,
  collapsed,
  mobile,
  onToggle,
  toggleRef,
  serviceLabel = 'WMS',
  brandLabel,
}: Pick<
  AppShellProps,
  | 'navigation'
  | 'activeMenuId'
  | 'onNavigate'
  | 'center'
  | 'seller'
  | 'executionContext'
  | 'favorites'
  | 'user'
  | 'onLogout'
  | 'onProfile'
  | 'serviceLabel'
  | 'brandLabel'
> & {
  collapsed: boolean;
  mobile: boolean;
  onToggle: () => void;
  toggleRef?: Ref<HTMLButtonElement>;
}) {
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({});
  const sidebarRef = useRef<HTMLElement>(null);
  useEffect(() => {
    if (mobile)
      sidebarRef.current
        ?.querySelector<HTMLButtonElement>('button[aria-label="사이드바 접기"]')
        ?.focus();
  }, [mobile]);
  return (
    <aside
      id="app-sidebar"
      ref={sidebarRef}
      className="lb-sidebar"
      data-collapsed={collapsed || undefined}
      aria-label="주 메뉴"
      role={mobile ? 'dialog' : undefined}
      aria-modal={mobile || undefined}
      onKeyDown={(event) => {
        if (!mobile || event.key !== 'Tab') return;
        const focusable = Array.from(
          sidebarRef.current?.querySelectorAll<HTMLElement>(
            'button:not(:disabled),a[href],[tabindex]:not([tabindex="-1"])',
          ) ?? [],
        );
        const first = focusable[0];
        const last = focusable.at(-1);
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last?.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first?.focus();
        }
      }}
    >
      <div className="lb-brand">
        {collapsed ? (
          <button
            type="button"
            className="lb-rail-brand"
            aria-label="사이드바 펼치기"
            aria-expanded="false"
            aria-controls="app-sidebar"
            onClick={onToggle}
            ref={toggleRef}
          >
            <img className="lb-brand-mark" src="/brand/logibato.png" alt="" aria-hidden="true" />
          </button>
        ) : (
          <button
            type="button"
            className="lb-brand-collapse"
            aria-label={`${brandLabel || 'logibato'} 대시보드로 이동`}
            title="대시보드로 이동하고 모든 메뉴 그룹을 접습니다."
            onClick={() => {
              // 합성 그룹인 즐겨찾기도 함께 접어야 다른 그룹과 동작이 같아짐.
              setOpenGroups(
                Object.fromEntries(
                  [...navigation.map((group) => group.id), favoritesGroupId].map((id) => [
                    id,
                    false,
                  ]),
                ),
              );
              onNavigate('dashboard');
            }}
          >
            <span>
              {brandLabel ? (
                <span className="lb-brand-label">{brandLabel}</span>
              ) : (
                <img className="lb-brand-wordmark" src="/brand/logibato.png" alt="logibato" />
              )}
              {mobile && !brandLabel && <small>{serviceLabel}</small>}
            </span>
          </button>
        )}
        {!collapsed && (
          <Button
            variant="ghost"
            className="lb-icon-button ml-auto"
            onClick={onToggle}
            ref={toggleRef}
            aria-label="사이드바 접기"
            aria-expanded="true"
            aria-controls="app-sidebar"
          >
            <Icon name="panel" />
          </Button>
        )}
      </div>
      {!collapsed && (center || seller) && (
        <div className="lb-context">
          {center && (
            <Select
              label="작업 센터"
              value={center.value}
              options={center.options}
              onValueChange={center.onChange}
              disabled={center.disabled}
            />
          )}
          {seller && (
            <Select
              label="작업 셀러"
              value={seller.value}
              options={seller.options}
              onValueChange={seller.onChange}
              disabled={seller.disabled}
            />
          )}
        </div>
      )}
      {executionContext &&
        (collapsed ? (
          <Button
            variant="ghost"
            className="lb-proxy-rail"
            aria-label={`${executionContext.label} 대리접속 중, 사이드바 펼치기`}
            title={`${executionContext.label} 대리접속 중`}
            onClick={onToggle}
          >
            <Icon name="shield" />
            <span aria-hidden="true" />
          </Button>
        ) : (
          <>
            {!mobile && executionContext.seller && (
              <div className="lb-proxy-switcher">
                <Select
                  label="대리접속 셀러 선택"
                  value={executionContext.seller.value}
                  options={executionContext.seller.options}
                  onValueChange={executionContext.seller.onChange}
                  disabled={executionContext.seller.disabled}
                />
              </div>
            )}
            <div className="lb-proxy-context">
              <span role="status" title={`${executionContext.label} 대리접속 중`}>
                <Icon name="shield" size="sm" />
                <b>대리접속</b>
              </span>
              <Button
                variant="ghost"
                className="lb-proxy-return"
                disabled={executionContext.busy}
                aria-busy={executionContext.busy || undefined}
                aria-label="관리자 화면으로 복귀"
                onClick={executionContext.onReturn}
              >
                복귀
              </Button>
            </div>
          </>
        ))}
      <SidebarNav
        navigation={navigation}
        activeMenuId={activeMenuId}
        onNavigate={onNavigate}
        collapsed={collapsed}
        openGroups={openGroups}
        setOpenGroups={setOpenGroups}
        onExpandSidebar={onToggle}
        favorites={favorites}
      />
      <div className="lb-sidebar-footer">
        <UserMenu
          user={user}
          onProfile={onProfile}
          onLogout={onLogout}
          placement="sidebar"
          collapsed={collapsed}
          inline={mobile}
        />
      </div>
    </aside>
  );
}

export function PageHeader({
  title,
  tabs,
  user,
  onLogout,
  onProfile,
  executionContext,
  mobile,
  onOpenSidebar,
  toggleRef,
}: Pick<
  AppShellProps,
  'title' | 'tabs' | 'user' | 'onLogout' | 'onProfile' | 'executionContext'
> & {
  mobile: boolean;
  onOpenSidebar?: () => void;
  toggleRef?: Ref<HTMLButtonElement>;
}) {
  return (
    <header className="lb-page-header">
      {onOpenSidebar && (
        <Button
          variant="ghost"
          className="lb-icon-button"
          onClick={onOpenSidebar}
          // 접힘 상태의 포커스는 화면에 보이는 대표 버튼이 받음. 데스크톱은 레일의 펼치기
          // 버튼이, 레일이 없는 모바일은 이 버튼이 담당함.
          ref={mobile ? toggleRef : undefined}
          // 데스크톱은 레일의 펼치기 버튼과 함께 보이므로 이름을 나눠 서로 구분되게 함.
          aria-label={mobile ? '사이드바 펼치기' : '전체 메뉴 열기'}
          aria-expanded="false"
          aria-controls="app-sidebar"
        >
          <Icon name="menu" />
        </Button>
      )}
      <h1>{title}</h1>
      {tabs && <div className="lb-header-tabs">{tabs}</div>}
      {mobile && executionContext && (
        <Button
          variant="ghost"
          className="lb-mobile-proxy"
          aria-label={`${executionContext.label} 대리접속 중, 메뉴 열기`}
          aria-controls="app-sidebar"
          onClick={onOpenSidebar}
        >
          <Icon name="shield" size="sm" />
          <span aria-hidden="true" />
        </Button>
      )}
      <ShellUtilities title={title} mobile={mobile} />
      {mobile && <UserMenu user={user} onProfile={onProfile} onLogout={onLogout} />}
    </header>
  );
}

export function AppShell({
  children,
  title,
  tabs,
  user,
  onLogout,
  onProfile,
  onHome,
  onRenderFailure,
  contentKey,
  executionContext,
  sidebarTheme = 'light',
  ...sidebar
}: AppShellProps) {
  // Must match responsive.css, where the sidebar becomes an overlay.
  const [mobile, setMobile] = useState(() => window.matchMedia('(max-width: 600px)').matches);
  const [desktopExpanded, setDesktopExpanded] = useState(true);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const toggleRef = useRef<HTMLButtonElement>(null);
  const restoreFocus = useRef(false);
  const [panelRevision, setPanelRevision] = useState(0);
  useEffect(() => {
    const media = window.matchMedia('(max-width: 600px)');
    const update = () => {
      setMobile(media.matches);
      if (media.matches) setDrawerOpen(false);
    };
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, []);
  function toggleSidebar() {
    restoreFocus.current = true;
    if (mobile) setDrawerOpen((current) => !current);
    else setDesktopExpanded((current) => !current);
  }
  useLayoutEffect(() => {
    if (restoreFocus.current) {
      toggleRef.current?.focus();
      restoreFocus.current = false;
    }
  }, [desktopExpanded, drawerOpen]);
  const sidebarVisible = !mobile || drawerOpen;
  const collapsed = !mobile && !desktopExpanded;
  return (
    <div
      className="lb-shell"
      data-sidebar-theme={sidebarTheme}
      onKeyDown={(event) => {
        if (event.key === 'Escape' && mobile && drawerOpen) toggleSidebar();
      }}
    >
      <a href="#main-content" className="lb-skip-link">
        본문 바로가기
      </a>
      {drawerOpen && mobile && (
        <button
          className="lb-sidebar-backdrop"
          tabIndex={-1}
          aria-label="메뉴 닫기"
          onClick={toggleSidebar}
        />
      )}
      {sidebarVisible && (
        <Sidebar
          {...sidebar}
          executionContext={executionContext}
          user={user}
          onLogout={onLogout}
          onProfile={onProfile}
          collapsed={collapsed}
          mobile={mobile}
          onNavigate={(id) => {
            setPanelRevision((current) => current + 1);
            sidebar.onNavigate(id);
            if (mobile) toggleSidebar();
          }}
          toggleRef={toggleRef}
          onToggle={toggleSidebar}
        />
      )}
      <div className="lb-workspace" inert={mobile && drawerOpen}>
        <PageHeader
          title={title}
          tabs={tabs}
          user={user}
          onLogout={onLogout}
          onProfile={onProfile}
          executionContext={executionContext}
          mobile={mobile}
          toggleRef={toggleRef}
          onOpenSidebar={collapsed || (mobile && !drawerOpen) ? toggleSidebar : undefined}
        />
        <main id="main-content" tabIndex={-1} className="lb-main">
          {/* 본문 결함이 사이드바·헤더까지 지우지 않도록 경계를 본문에만 둠. */}
          <ErrorBoundary resetKey={contentKey ?? title} onReset={onHome} onError={onRenderFailure}>
            {/* 업무 화면은 메뉴별로 청크를 나눠 받으므로 본문에 공통 대기 표시를 둠. */}
            <Suspense fallback={<LoadingPopup message="이동 중입니다." />}>
              <PanelResetContext.Provider value={panelRevision}>
                {children}
              </PanelResetContext.Provider>
            </Suspense>
          </ErrorBoundary>
        </main>
      </div>
    </div>
  );
}
