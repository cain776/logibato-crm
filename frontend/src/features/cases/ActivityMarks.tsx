import { activityTypeTone, ownerName, type Settings } from '../../entities/crm/model';
import './activity-marks.css';

// 활동을 보여 주는 작은 표시 부품임. 활동·일정·대시보드·파이프라인 활동 목록이 함께 씀.

/** 유형 알약(18px)임. 카드 안에서 공통 배지보다 작게 씀. */
export function TypePill({ type }: { type: string }) {
  return (
    <span className="crm-type-pill" data-tone={activityTypeTone(type) ?? 'neutral'}>
      {type}
    </span>
  );
}

/** 담당자 이름 첫 글자 동그라미임. 이름은 title로 보여줌. */
export function OwnerInitial({ settings, ownerId }: { settings?: Settings; ownerId: string }) {
  const name = ownerName(settings, ownerId) || '-';
  return (
    <span className="crm-owner-initial" title={name} aria-label={`담당 ${name}`}>
      {Array.from(name)[0]}
    </span>
  );
}
