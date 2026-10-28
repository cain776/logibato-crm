import type { ContextMenuItem } from '../../design-system';
import {
  activityTypeTone,
  caseStatusLabels,
  caseStatusTone,
  daysSince,
  money,
  ownerName,
  pipelineStageLabel,
  pipelineStageTone,
  probabilityTone,
  businessTone,
  statusLabels,
  userName,
  type CaseView,
  type CompanyView,
  type DocumentView,
  type NewsArticle,
  type Settings,
} from '../../entities/crm/model';
import { column } from '../../entities/crm/table';
import { pipelineForCase } from '../../entities/crm/pipelines';
import { formatBytes, koreanDate } from '../../shared/lib/files';

// 목록 화면(파이프라인·주간 점검·업체 정보·자료실)의 컬럼 정의임.

/** 활동·일정 › 활동 기록 표 컬럼임(기획 11.3). 지난 다음 연락일(끝내지 않은 할 일)은 danger임. */
export function activityColumns(settings: Settings | undefined, now: string) {
  const open = (row: CaseView) => row.status === 'open';
  return [
    column<CaseView>('startedAt', '시작일', 100, (row) => row.startedAt ?? ''),
    column<CaseView>('type', '유형', 72, (row) => row.type ?? '', {
      tone: (row) => activityTypeTone(row.type),
      contentAlign: 'center',
    }),
    column<CaseView>('companyName', '업체', 120, (row) => row.companyName ?? ''),
    column<CaseView>('business', '사업', 110, (row) => row.business ?? ''),
    column<CaseView>('owner', '담당자', 72, (row) => ownerName(settings, row.ownerId)),
    column<CaseView>('title', '제목', 200, (row) => row.title, { grow: 2 }),
    column<CaseView>('status', '상태', 64, (row) => caseStatusLabels[row.status], {
      tone: (row) => caseStatusTone(row.status),
      contentAlign: 'center',
    }),
    column<CaseView>('content', '내용', 300, (row) => row.content ?? '', { grow: 3 }),
    column<CaseView>('nextContactAt', '다음 연락일', 100, (row) => row.nextContactAt ?? '', {
      getLines: (row) => [row.nextContactAt || '-'],
      tone: (row) =>
        open(row) && !row.nextActionDone && row.nextContactAt && row.nextContactAt < now
          ? 'danger'
          : undefined,
    }),
    column<CaseView>(
      'nextAction',
      '다음 할 일',
      160,
      (row) => (row.nextAction ? `${row.nextAction}${row.nextActionDone ? ' (완료)' : ''}` : ''),
      { grow: 1 },
    ),
  ];
}

/**
 * 업체 점검 표 컬럼임(기획 5.5). 미해결 안건을 업체 단계와 함께 봄. 행을 두 번 누르면 파이프라인의 안건 탭에서 고침.
 * 종료일이 지났거나 14일 넘게 고치지 않은 진행 중 안건은 danger로 표시함.
 */
export function weeklyColumns(
  settings: Settings | undefined,
  now: string,
  companyOf: (id: string) => CompanyView | undefined,
  view: 'company' | 'date' = 'company',
) {
  const open = (row: CaseView) => row.status === 'open';
  const pipelineOf = (row: CaseView) => pipelineForCase(companyOf(row.companyId), row);
  const due = column<CaseView>(
    'nextActionAt',
    '종료일',
    100,
    // 빈 종료일은 표시 문구와 분리해 오름차순·내림차순 모두 마지막에 둠.
    (row) => row.nextActionAt ?? '',
    {
      getLines: (row) => [row.nextActionAt || '-'],
      tone: (row) =>
        open(row) && row.nextActionAt && row.nextActionAt < now ? 'danger' : undefined,
    },
  );
  const started = column<CaseView>('startedAt', '시작일', 100, (row) => row.startedAt ?? '');
  // 일자별은 시작일 · 종료일을 맨 앞에 둠(묶음 기준은 종료일).
  // 표가 화면 폭(1920 기준)에 들어오도록 다른 칸은 줄이고 안건명·내용을 넓게 둠.
  return [
    ...(view === 'date' ? [started, due] : []),
    column<CaseView>('companyName', '업체', 112, (row) => row.companyName ?? ''),
    column<CaseView>('business', '사업', 120, (row) => row.business ?? ''),
    column<CaseView>(
      'companyStage',
      '사업 단계',
      130,
      (row) => pipelineStageLabel(pipelineOf(row) ?? {}) || '-',
      {
        tone: (row) => pipelineStageTone(pipelineOf(row) ?? {}),
      },
    ),
    column<CaseView>('title', '제목', 220, (row) => row.title, { grow: 2 }),
    column<CaseView>('type', '유형', 72, (row) => row.type ?? '', { contentAlign: 'center' }),
    column<CaseView>('status', '상태', 64, (row) => caseStatusLabels[row.status], {
      tone: (row) => caseStatusTone(row.status),
      contentAlign: 'center',
    }),
    column<CaseView>(
      'weeklyCheck',
      '주간 점검',
      84,
      (row) => (row.weeklyCheck ? '주간 점검' : '-'),
      {
        tone: (row) => (row.weeklyCheck ? 'info' : undefined),
        contentAlign: 'center',
      },
    ),
    column<CaseView>('owner', '담당자', 72, (row) => ownerName(settings, row.ownerId)),
    ...(view === 'company' ? [started, due] : []),
    column<CaseView>('content', '내용', 310, (row) => row.content ?? '', { grow: 3 }),
    column<CaseView>('nextAction', '다음 할 일', 150, (row) => row.nextAction ?? '', { grow: 1 }),
    column<CaseView>('nextContactAt', '다음 연락일', 100, (row) => row.nextContactAt ?? '', {
      getLines: (row) => [row.nextContactAt || '-'],
      tone: (row) =>
        open(row) && !row.nextActionDone && row.nextContactAt && row.nextContactAt < now
          ? 'danger'
          : undefined,
    }),
    column<CaseView>('updatedAt', '최근 업데이트', 108, (row) => koreanDate(row.updatedAt), {
      tone: (row) =>
        open(row) && (daysSince(koreanDate(row.updatedAt), now) ?? 99) > 14 ? 'danger' : undefined,
    }),
  ];
}

/**
 * 파이프라인 목록 컬럼임(기획 5.3). 한 줄 = 업체 하나이며 앞 15개는 파이프라인 시트와 같은 순서임.
 * 진행 상황·다음 할 일·최근 업데이트는 안건에서 계산한 값임. 지난 종료일·14일 넘게 움직이지 않은 업체는 danger로 표시함.
 */
export function pipelineColumns(settings: Settings | undefined, now: string) {
  const open = (row: CompanyView) => row.stage !== 'closed';
  return [
    column<CompanyView>('quarter', '분기', 80, (row) => row.quarter ?? '', {
      contentAlign: 'center',
    }),
    // 시트 Creation Date(파이프라인 줄 생성일)임. 안건 시작일과 헷갈리지 않게 시트 이름을 그대로 씀.
    column<CompanyView>('openedAt', 'Creation Date', 110, (row) => row.openedAt ?? ''),
    column<CompanyView>('owner', '담당자', 90, (row) => ownerName(settings, row.ownerId)),
    column<CompanyView>('name', '업체명', 160, (row) => row.name),
    column<CompanyView>(
      'probability',
      '확률',
      64,
      (row) => (row.probability === undefined ? '' : `${row.probability}%`),
      {
        contentAlign: 'center',
        tone: (row) => probabilityTone(row.probability),
      },
    ),
    column<CompanyView>('stage', '단계', 140, (row) => pipelineStageLabel(row), {
      tone: (row) => pipelineStageTone(row),
    }),
    column<CompanyView>('services', '사업', 140, (row) => row.services.join(' · '), {
      tone: (row) => businessTone(row.services),
    }),
    column<CompanyView>('routes', '서비스', 140, (row) => (row.routes ?? []).join(' · ')),
    column<CompanyView>('expectedVolume', '예상 물량', 110, (row) => row.expectedVolume ?? ''),
    column<CompanyView>(
      'expectedRevenue',
      '예상 매출',
      130,
      (row) => money(row.expectedRevenue, row.revenueCurrency),
      {
        contentAlign: 'right',
      },
    ),
    column<CompanyView>('expectedStartAt', '개시 예정', 100, (row) => row.expectedStartAt ?? ''),
    column<CompanyView>('lastSummary', '진행 상황', 260, (row) => row.lastSummary ?? '', {
      grow: 1,
    }),
    column<CompanyView>('nextAction', '다음 할 일', 200, (row) => row.nextAction ?? ''),
    column<CompanyView>('lastUpdatedAt', '최근 업데이트', 110, (row) => row.lastUpdatedAt ?? '', {
      tone: (row) =>
        open(row) && (daysSince(row.lastUpdatedAt, now) ?? 0) > 14 ? 'danger' : undefined,
    }),
    column<CompanyView>('remark', '비고', 160, (row) => row.remark ?? ''),
    column<CompanyView>('openCaseCount', '진행 활동', 84, (row) => String(row.openCaseCount), {
      contentAlign: 'right',
    }),
    column<CompanyView>('nextActionAt', '종료일', 104, (row) => row.nextActionAt ?? '', {
      tone: (row) =>
        open(row) && row.nextActionAt && row.nextActionAt < now ? 'danger' : undefined,
    }),
    column<CompanyView>('category', '분류', 96, (row) => row.category),
  ];
}

/** 업체 정보 목록 컬럼임. 기본 정보만 두며 단계·최근 점검 같은 영업 현황은 파이프라인에서 봄. */
export function companyColumns(settings: Settings | undefined) {
  return [
    column<CompanyView>('name', '업체명', 180, (row) => row.name, { grow: 1 }),
    column<CompanyView>('category', '분류', 96, (row) => row.category),
    column<CompanyView>('country', '국가', 64, (row) => row.country ?? '', {
      contentAlign: 'center',
    }),
    column<CompanyView>('services', '사업', 180, (row) => row.services.join(' · ')),
    column<CompanyView>('status', '상태', 84, (row) => statusLabels[row.status]),
    column<CompanyView>('owner', '담당자', 90, (row) => ownerName(settings, row.ownerId)),
    column<CompanyView>('referrer', '소개자', 110, (row) => row.referrer ?? ''),
  ];
}

/** 업체 뉴스 목록 컬럼임(기획 5.9). 한 줄이 기사 한 건이며 요약·링크는 오른쪽 카드에서 봄. */
export function newsColumns() {
  return [
    column<NewsArticle>('publishedAt', '기사일자', 100, (row) => koreanDate(row.publishedAt)),
    column<NewsArticle>('companyName', '업체명', 140, (row) => row.companyName),
    column<NewsArticle>('title', '기사제목', 360, (row) => row.title, { grow: 1 }),
  ];
}

/** 기사 원문을 새 탭으로 엶. */
export function openArticle(row: NewsArticle) {
  window.open(row.link, '_blank', 'noopener,noreferrer');
}

/** 업체 뉴스 행의 오른쪽 클릭 메뉴임. 삭제는 호출부가 확인 창을 띄운 뒤 처리함. */
export function newsMenu(
  row: NewsArticle,
  onDelete: (row: NewsArticle) => void,
): ContextMenuItem[] {
  return [
    { id: 'open', label: '원문 열기', onSelect: () => openArticle(row) },
    { id: 'delete', label: '삭제', tone: 'danger', onSelect: () => onDelete(row) },
  ];
}

/** 파일은 서버에서 내려받고 링크는 새 창으로 엶. */
export function openDocument(row: DocumentView) {
  if (row.storage === 'link' && row.url) window.open(row.url, '_blank', 'noopener');
  else window.open(`/api/documents/${encodeURIComponent(row.id)}/file`, '_blank');
}

export function documentColumns(settings: Settings | undefined, withCompany: boolean) {
  return [
    column<DocumentView>(
      'open',
      '열기',
      72,
      (row) => (row.storage === 'link' ? '링크' : '내려받기'),
      {
        onActivate: openDocument,
        actionDisplay: 'text',
        sortable: false,
        contentAlign: 'center',
      },
    ),
    column<DocumentView>('title', '제목', 220, (row) => row.title, { grow: 1 }),
    column<DocumentView>('type', '유형', 100, (row) => row.type),
    ...(withCompany
      ? [column<DocumentView>('companyName', '업체', 140, (row) => row.companyName || '공용 자료')]
      : []),
    column<DocumentView>('caseTitle', '활동', 170, (row) => row.caseTitle ?? ''),
    column<DocumentView>('version', '버전', 70, (row) => row.version ?? ''),
    column<DocumentView>('sentAt', '전달일', 100, (row) => row.sentAt ?? ''),
    column<DocumentView>('sentTo', '전달 대상', 120, (row) => row.sentTo ?? ''),
    column<DocumentView>('file', '파일·링크', 200, (row) =>
      row.storage === 'link'
        ? (row.url ?? '')
        : `${row.fileName ?? ''} ${formatBytes(row.size)}`.trim(),
    ),
    column<DocumentView>('author', '등록자', 84, (row) => userName(settings, row.createdBy)),
    column<DocumentView>('createdAt', '등록일', 100, (row) => row.createdAt.slice(0, 10)),
  ];
}

export function documentMenu(
  row: DocumentView,
  onEdit: (row: DocumentView) => void,
  onDelete: (row: DocumentView) => void,
): ContextMenuItem[] {
  return [
    {
      id: 'open',
      label: row.storage === 'link' ? '링크 열기' : '내려받기',
      onSelect: () => openDocument(row),
    },
    { id: 'edit', label: '정보 수정', onSelect: () => onEdit(row) },
    { id: 'delete', label: '삭제', tone: 'danger', onSelect: () => onDelete(row) },
  ];
}
