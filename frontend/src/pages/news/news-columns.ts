import type { ContextMenuItem } from '../../design-system';
import type { NewsArticle } from '../../entities/crm/model';
import { column } from '../../entities/crm/table';
import { koreanDate } from '../../shared/lib/files';

/** 업체 뉴스 목록 컬럼임(기획 5.9). 한 줄이 기사 한 건이며 요약·링크는 오른쪽 카드에서 봄. */
export function newsColumns() {
  return [
    column<NewsArticle>('publishedAt', '기사일자', 100, (row) => koreanDate(row.publishedAt)),
    column<NewsArticle>('companyName', '업체명', 140, (row) => row.companyName || '업계 동향'),
    // 주요 기사는 초록 배지 안의 별 세 개로 보임. 정렬하면 주요 기사가 모임.
    column<NewsArticle>('important', '주요', 72, (row) => (row.important ? '★★★' : ''), {
      contentAlign: 'center',
      tone: (row) => (row.important ? 'success' : undefined),
    }),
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
