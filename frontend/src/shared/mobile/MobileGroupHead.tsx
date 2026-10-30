/**
 * 휴대폰 목록의 묶음 머리임(분기·날짜 + 건수). 첫 묶음에는 조회 결과 건수를 앞에 붙여
 * '조회 결과 44건 │ 2026-Q4 31건'처럼 한 줄로 두고, 아래 묶음은 이름·건수만 보임. 파이프라인·뉴스·활동 기록이 같이 씀.
 */
export function MobileGroupHead({
  label,
  count,
  total,
  trailing,
}: {
  label: string;
  count: number;
  /** 첫 묶음에만 넘김. 조건에 맞는 전체 건수임. */
  total?: number;
  /** 오른쪽 끝의 보조 문구(뉴스의 최근 수집 시각). 폭이 모자라면 다음 줄 오른쪽으로 내려감. */
  trailing?: string;
}) {
  return (
    <h2 className="crm-m-group-head">
      {total !== undefined && (
        <strong className="crm-m-group-total">
          조회 결과 <span>{total.toLocaleString('ko-KR')}건</span>
        </strong>
      )}
      {label}
      <span>{count.toLocaleString('ko-KR')}건</span>
      {trailing && <small className="crm-m-group-trailing">{trailing}</small>}
    </h2>
  );
}
