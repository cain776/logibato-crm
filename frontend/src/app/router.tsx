import { createRootRoute, createRoute, createRouter, Navigate } from '@tanstack/react-router';
import { EmptyState, ErrorBoundary } from '../design-system';
import { ActivitiesPage } from '../pages/activities/ActivitiesPage';
import { DashboardPage } from '../pages/dashboard/DashboardPage';
import { CompaniesPage } from '../pages/companies/CompaniesPage';
import { ProspectsPage } from '../pages/prospects/ProspectsPage';
import { NewsPage } from '../pages/news/NewsPage';
import { PipelinePage } from '../pages/pipeline/PipelinePage';
import { QuotesPage } from '../pages/quotes/QuotesPage';
import { ReportsPage } from '../pages/reports/ReportsPage';
import { SettingsPage } from '../pages/settings/SettingsPage';
import { WeeklyPage } from '../pages/weekly/WeeklyPage';
import { CrmApp } from './CrmApp';
import { AuthGate } from './AuthGate';
import { legacySettingsMenu, readSearch, type CrmSearch } from './search';
import { useSession } from '../shared/api/client';
import { wantsViewTransition } from '../shared/lib/media';

const rootRoute = createRootRoute({
  component: () => (
    <ErrorBoundary>
      <AuthGate>
        <CrmApp />
      </AuthGate>
    </ErrorBoundary>
  ),
  notFoundComponent: () => (
    <EmptyState title="페이지를 찾을 수 없습니다." description="왼쪽 메뉴에서 이동해주세요." />
  ),
});
const homeRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/',
  component: () => <Navigate to="/crm/$menuId" params={{ menuId: 'dashboard' }} replace />,
});
export const crmRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/crm/$menuId',
  validateSearch: readSearch,
  component: CrmRoute,
});

function CrmRoute() {
  const { menuId } = crmRoute.useParams();
  const search = crmRoute.useSearch();
  const navigate = crmRoute.useNavigate();
  const user = useSession()?.user;
  const go = (menu: string, next: CrmSearch, replace = false) =>
    void navigate({ to: '/crm/$menuId', params: { menuId: menu }, search: next, replace });
  // 업체별 ↔ 일자별처럼 화면이 통째로 바뀌는 보기 전환은 휴대폰에서 크로스페이드로 넘김.
  const switchView = (menu: string, next: CrmSearch) =>
    void navigate({
      to: '/crm/$menuId',
      params: { menuId: menu },
      search: next,
      viewTransition: wantsViewTransition(),
    });
  // 파이프라인은 업체(company)와 그 업체의 안건(case)을 함께 고름.
  const openPipeline = (
    company?: string,
    caseId?: string,
    replace = false,
    business?: string,
    service?: string,
  ) =>
    go(
      'pipeline',
      {
        ...(company ? { company } : {}),
        ...(company && caseId ? { case: caseId } : {}),
        ...(company && business !== undefined ? { business } : {}),
        ...(company && business !== undefined && service ? { service } : {}),
      },
      replace,
    );
  const openCompany = (id: string) => go('companies', { company: id });
  // 같은 화면에서 행만 바꾸면 방문 기록을 쌓지 않음. id가 없으면 선택을 비움.
  const select = (id?: string) => go(menuId, id ? { company: id } : {}, true);

  if (menuId === 'prospects') return <ProspectsPage onOpenCompany={openCompany} />;

  if (menuId === 'pipeline')
    return (
      <PipelinePage
        selectedId={search.company}
        business={search.business}
        service={search.service}
        caseId={search.case}
        onSelect={(company, caseId, business, service) =>
          openPipeline(company, caseId, true, business, service)
        }
        onOpenCompany={openCompany}
      />
    );
  if (menuId === 'companies')
    return (
      <CompaniesPage
        selectedId={search.company}
        onSelect={select}
        onOpenPipeline={(id) => openPipeline(id)}
      />
    );
  if (menuId === 'news')
    return (
      <NewsPage
        articleId={search.article}
        onSelect={(article) => go('news', article ? { article } : {}, true)}
      />
    );
  if (menuId === 'dashboard')
    return (
      <DashboardPage
        onOpenCase={(company, caseId) => openPipeline(company, caseId)}
        onOpenLine={(company, business, service) =>
          openPipeline(company, undefined, false, business, service || undefined)
        }
        onOpenActivities={(activityTab) => go('activities', { activityTab })}
        onOpenQuotes={() => go('quotes', {})}
      />
    );
  if (menuId === 'quotes')
    return (
      <QuotesPage
        onOpenLine={(company, business, service) =>
          openPipeline(company, undefined, false, business, service || undefined)
        }
      />
    );
  if (menuId === 'reports')
    return (
      <ReportsPage
        onOpenLine={(company, business, service) =>
          openPipeline(company, undefined, false, business, service || undefined)
        }
      />
    );
  if (menuId === 'activities')
    return (
      <ActivitiesPage
        tab={search.activityTab ?? 'log'}
        onOpenCase={(company, caseId) => openPipeline(company, caseId)}
      />
    );
  if (menuId === 'weekly')
    return (
      <WeeklyPage
        tab={search.weeklyTab ?? 'today'}
        checkView={search.checkView ?? 'company'}
        onCheckViewChange={(checkView) => switchView('weekly', { ...search, checkView })}
        week={search.week}
        onWeekChange={(week) => go('weekly', { ...search, week })}
        onOpenCase={(company, caseId) => openPipeline(company, caseId)}
      />
    );
  if (menuId === 'settings' || menuId === 'codes')
    return (
      <Navigate
        to="/crm/$menuId"
        params={{
          menuId: legacySettingsMenu(
            menuId === 'settings' ? search.settingsTab : undefined,
            user?.role,
          ),
        }}
        replace
      />
    );
  if (menuId === 'accounts' || menuId === 'profile' || menuId === 'backup') {
    if (user?.role !== 'admin' && menuId !== 'profile')
      return <Navigate to="/crm/$menuId" params={{ menuId: 'profile' }} replace />;
    return <SettingsPage section={menuId} />;
  }
  return <EmptyState title="등록되지 않은 메뉴입니다." description="왼쪽 메뉴에서 이동해주세요." />;
}

export const router = createRouter({ routeTree: rootRoute.addChildren([homeRoute, crmRoute]) });
declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router;
  }
}
