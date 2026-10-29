import type { ReactNode } from 'react';
import { Button, Card, CardHeader, EmptyState, TextInput } from '../../design-system';
import { TextArea } from '../form/TextArea';
import './side-panel.css';

// 목록·상세 분할 화면(기획 5.2)의 오른쪽 카드와 표 툴바임. 파이프라인·업체 정보가 함께 씀.

/** 표 툴바 내용임. 여백·높이·건수 색은 공통 workspace-toolbar가 정함. */
export function ListToolbar({
  title,
  count,
  children,
}: {
  title: string;
  count: number;
  children?: ReactNode;
}) {
  return (
    <div className="workspace-toolbar crm-list-toolbar">
      <strong>
        {title} <span>{count.toLocaleString('ko-KR')}건</span>
      </strong>
      <div className="crm-inline-actions">{children}</div>
    </div>
  );
}

/** 선택 전·조회 중·조회 실패처럼 내용을 그릴 수 없을 때의 오른쪽 카드임. */
export function SidePanelState({
  label,
  message,
  description,
  onRetry,
  actions,
}: {
  label: string;
  message: string;
  description?: string;
  onRetry?: () => void;
  actions?: ReactNode;
}) {
  return (
    <Card as="aside" className="crm-side" aria-label={label}>
      <CardHeader title={label}>
        {actions && <div className="crm-inline-actions">{actions}</div>}
      </CardHeader>
      <EmptyState
        title={message}
        description={description}
        action={onRetry && <Button onClick={onRetry}>다시 시도</Button>}
      />
    </Card>
  );
}

/** 오른쪽 카드 틀임. 기능 버튼은 왼쪽 표 툴바처럼 제목줄 오른쪽에 둠. 배지는 쓰는 화면만 넘김. */
export function SidePanel({
  label,
  title,
  heading,
  actions,
  badges,
  tabs,
  bodyId,
  children,
}: {
  label: string;
  title: string;
  /** 이름 줄 아래의 탭임. 본문(bodyId)이 탭 패널이 됨. */
  tabs?: ReactNode;
  bodyId?: string;
  /** 제목줄에 담기 긴 이름(안건명 등)은 제목줄 아래 첫 줄에 둠. */
  heading?: string;
  actions: ReactNode;
  badges?: ReactNode;
  children: ReactNode;
}) {
  return (
    <Card as="aside" className="crm-side" aria-label={label}>
      <CardHeader title={title}>
        <div className="crm-inline-actions">{actions}</div>
      </CardHeader>
      {(heading || badges) && (
        <div className="crm-side-top">
          <div className="crm-side-title-row">
            {heading && <strong className="crm-side-heading">{heading}</strong>}
            {badges && <div className="crm-side-badges">{badges}</div>}
          </div>
        </div>
      )}
      {tabs && <div className="crm-side-tabs">{tabs}</div>}
      <div id={bodyId} className="crm-side-body" role={tabs ? 'tabpanel' : undefined}>
        {children}
      </div>
    </Card>
  );
}

/** 오른쪽 카드 안의 구역임(업체 정보의 기업 정보·영업 정보 등). */
export function PanelSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="crm-side-section">
      <h3>{title}</h3>
      {children}
    </section>
  );
}

/**
 * 관리자 회원 상세와 같은 읽기 전용 항목임. 왼쪽 항목명, 오른쪽 읽기 전용 입력칸이며 빈 값은 '-'로 보여줌.
 * multiline 항목(비고 등)은 여러 줄 칸으로 보여줌. columns=3은 좁은 카드용으로 항목명을 칸 위에 두는 3열 배치임.
 */
export function ProfileFields({
  items,
  columns = 1,
  multilineRows = 3,
}: {
  columns?: 1 | 2 | 3;
  /** multiline 항목의 줄 수임. 파이프라인 비고는 6줄로 넓게 봄. */
  multilineRows?: number;
  items: readonly (
    | readonly [string, string | undefined]
    | readonly [string, string | undefined, 'multiline' | 'wide']
  )[];
}) {
  return (
    <div
      className={`crm-profile-fields${columns === 2 ? ' crm-profile-fields--two-columns' : columns === 3 ? ' crm-profile-fields--three-columns' : ''}`}
    >
      {items.map(([label, value, kind]) => {
        const text = value?.trim() ? value : '-';
        return (
          <div key={label} className={`crm-profile-field${kind ? ' crm-profile-field--wide' : ''}`}>
            <span>{label}</span>
            {kind === 'multiline' ? (
              <TextArea
                label={label}
                showLabel={false}
                readOnly
                rows={multilineRows}
                value={text}
              />
            ) : (
              <TextInput label={label} readOnly value={text} title={text} />
            )}
          </div>
        );
      })}
    </div>
  );
}
