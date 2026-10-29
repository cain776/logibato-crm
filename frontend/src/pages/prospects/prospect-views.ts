import { ownerName, type Settings } from '../../entities/crm/model';
import { prospectStatusLabels, type Prospect } from '../../entities/crm/prospects';
import { column, matchesKeyword } from '../../entities/crm/table';

// 영업 타겟팅 업체의 보기 단위임. 업체별은 법인 1행, 브랜드별은 샵 1행이며 상태·담당자·이관은 법인 값을 씀.

export type ProspectView = 'company' | 'brand';
export const prospectViewOptions = [
  { value: 'company', label: '업체별' },
  { value: 'brand', label: '브랜드별' },
] as const;

export type ProspectShop = NonNullable<Prospect['shops']>[number];
/** shop이 없으면 샵 원문 없이 직접 등록한 타겟이며 법인 값으로 한 행을 만듦. */
export type BrandRow = { key: string; prospect: Prospect; shop?: ProspectShop; index?: number };

export function companyKeywordMatches(keyword: string, row: Prospect) {
  return matchesKeyword(keyword, [
    row.name,
    ...row.aliases,
    row.legalName,
    row.shopName,
    row.email,
    row.phone,
    row.carrier,
    row.carrierGroup,
    row.memo,
    ...(row.shops ?? []).flatMap((shop) => [
      shop.name,
      shop.shopName,
      shop.email,
      shop.phone,
      shop.carrier,
    ]),
  ]);
}

/** 브랜드별 검색어는 그 샵의 값과 소속 법인명으로만 맞춰 다른 브랜드 때문에 걸리지 않게 함. */
export function brandRows(prospects: readonly Prospect[], keyword: string): BrandRow[] {
  return prospects.flatMap((prospect) => {
    const shops = prospect.shops ?? [];
    const rows: BrandRow[] = shops.length
      ? shops.map((shop, index) => ({ key: `${prospect.id}:${index}`, prospect, shop, index }))
      : [{ key: prospect.id, prospect }];
    return rows.filter(({ shop }) =>
      shop
        ? matchesKeyword(keyword, [
            prospect.name,
            prospect.legalName,
            prospect.memo,
            shop.name,
            ...shop.aliases,
            shop.shopName,
            shop.legalName,
            shop.email,
            shop.phone,
            shop.carrier,
            shop.carrierGroup,
          ])
        : companyKeywordMatches(keyword, prospect),
    );
  });
}

export const brandName = (row: BrandRow) =>
  row.shop?.name || row.prospect.aliases[0] || row.prospect.name;

export const companyColumns = (settings?: Settings) => [
  column<Prospect>('name', '법인·업체명', 200, (row) => row.name, { grow: 1 }),
  column<Prospect>('brands', '브랜드', 220, (row) => row.aliases.join(' · '), { grow: 1 }),
  column<Prospect>('priority', '우선', 64, (row) => row.priority ?? ''),
  column<Prospect>('status', '컨택 상태', 88, (row) => prospectStatusLabels[row.status]),
  column<Prospect>('category', '카테고리', 110, (row) => row.category ?? ''),
  column<Prospect>('carrier', '배송사', 110, (row) => row.carrierGroup || row.carrier || ''),
  column<Prospect>(
    'followers',
    '샵 팔로워 합계',
    100,
    (row) => row.followers?.toLocaleString('ko-KR') ?? '',
    { contentAlign: 'right' },
  ),
  column<Prospect>('owner', '담당자', 88, (row) => ownerName(settings, row.ownerId)),
];

export const brandColumns = (settings?: Settings) => {
  const source = (row: BrandRow) => row.shop ?? row.prospect;
  return [
    column<BrandRow>('brand', '브랜드', 170, brandName, { grow: 1 }),
    column<BrandRow>('company', '소속 법인', 170, (row) => row.prospect.name, { grow: 1 }),
    column<BrandRow>('priority', '우선', 64, (row) => row.prospect.priority ?? ''),
    column<BrandRow>('status', '컨택 상태', 88, (row) => prospectStatusLabels[row.prospect.status]),
    column<BrandRow>(
      'carrier',
      '배송사',
      110,
      (row) => source(row).carrierGroup || source(row).carrier || '',
    ),
    column<BrandRow>(
      'followers',
      '샵 팔로워',
      90,
      (row) => source(row).followers?.toLocaleString('ko-KR') ?? '',
      { contentAlign: 'right' },
    ),
    column<BrandRow>('email', '이메일', 180, (row) => source(row).email ?? '', { grow: 1 }),
    column<BrandRow>('owner', '담당자', 88, (row) => ownerName(settings, row.prospect.ownerId)),
  ];
};
