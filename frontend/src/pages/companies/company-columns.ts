import { ownerName, statusLabels, type CompanyView, type Settings } from '../../entities/crm/model';
import { column } from '../../entities/crm/table';
import { koreanDate } from '../../shared/lib/files';

/** 업체 정보 목록 컬럼임. 기본 정보만 두며 단계·최근 점검 같은 영업 현황은 파이프라인에서 봄. 맨 오른쪽은 등록일(한국 날짜)임. */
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
    column<CompanyView>('createdAt', '등록일', 100, (row) => koreanDate(row.createdAt), {
      contentAlign: 'center',
    }),
  ];
}
