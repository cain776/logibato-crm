import {
  Fragment,
  type ComponentPropsWithRef,
  type CSSProperties,
  type FormEventHandler,
  type ReactNode,
} from 'react';
import { Button } from './controls';
import { CardHeader } from './CardHeader';
import { Card } from './Card';
import { FilePicker } from './FilePicker';
import { Icon } from './Icon';
import type { InfoTipContent } from './InfoTip';
import './bulk-upload.css';

export type BulkUploadCardProps = {
  title: string;
  /** 카드 제목 줄의 인포 아이콘으로 표시할 안내임. */
  titleHelp?: InfoTipContent;
  /** 카드 영역 이름. 화면 테스트와 보조기기가 카드를 찾는 기준임. */
  label: string;
  legend: string;
  /** 파일 선택 앞에 두는 셀러·양식 선택과 샘플 다운로드 같은 컨트롤. 개수만큼 열을 나눔. */
  fields: readonly ReactNode[];
  /** 보통 BulkUploadFile. 폼 라이브러리 연결은 호출 화면이 담당함. */
  file: ReactNode;
  /** 파일 선택과 안내 문구 사이에 두는 컨트롤. 칸을 붙여 배치하는 align="start"에서 씀. */
  afterFile?: readonly ReactNode[];
  /** 파일 옆 안내 문구. 한 줄씩 표시함. */
  guidance: readonly string[];
  submit: { label?: string; disabled?: boolean; title?: string };
  /** stretch는 칸을 줄 폭에 나눠 채우고, start는 빈틈 없이 왼쪽부터 붙이며 등록 버튼만 오른쪽 끝에 둔다. */
  align?: 'stretch' | 'start';
  /** 데스크톱에서만 왼쪽부터 붙여 배치함. 기존 모바일 배치는 유지함. */
  desktopAlign?: 'start';
  busy?: boolean;
  error?: string;
  /** 등록 결과처럼 오류가 아닌 안내. 오류가 있으면 오류만 보여준다. */
  notice?: string;
  onSubmit: FormEventHandler<HTMLFormElement>;
};

/**
 * 일괄·수기 파일 등록 카드. 상품·결합상품 일괄등록과 주문 수기등록이 같은 배치를 쓴다.
 * 파일 파싱·검증·등록 명령은 호출 화면의 책임이며 카드는 배치와 제출·오류 표시만 맡는다.
 */
export function BulkUploadCard({
  title,
  titleHelp,
  label,
  legend,
  fields,
  file,
  afterFile = [],
  guidance,
  submit,
  align = 'stretch',
  desktopAlign,
  busy = false,
  error,
  notice,
  onSubmit,
}: BulkUploadCardProps) {
  return (
    <Card aria-label={label}>
      <CardHeader title={title} titleHelp={titleHelp} />
      <form onSubmit={onSubmit} aria-busy={busy}>
        <fieldset
          className={`lb-upload-fields lb-bulk-fields${align === 'start' ? ' lb-bulk-fields-start' : ''}`}
          data-desktop-align={desktopAlign}
          disabled={busy}
          style={{ '--lb-bulk-leading': fields.length } as CSSProperties}
        >
          <legend className="sr-only">{legend}</legend>
          {fields.map((field, index) => (
            <Fragment key={index}>{field}</Fragment>
          ))}
          {file}
          {afterFile.map((field, index) => (
            <Fragment key={index}>{field}</Fragment>
          ))}
          <div className="lb-bulk-guidance">
            {guidance.map((line) => (
              <span key={line}>{line}</span>
            ))}
          </div>
          <Button
            type="submit"
            variant="primary"
            className="lb-bulk-submit"
            disabled={submit.disabled}
            title={submit.title}
          >
            {submit.label ?? '등록'}
          </Button>
        </fieldset>
        {error ? (
          <p role="alert" className="lb-inline-error">
            {error}
          </p>
        ) : (
          notice && (
            <p role="status" className="lb-help-text">
              {notice}
            </p>
          )
        )}
      </form>
    </Card>
  );
}

/** 일괄 등록 카드의 파일 선택칸. 파일을 고르면 오른쪽에 선택 파일 삭제 버튼을 둔다. */
export function BulkUploadFile({
  onClear,
  ...props
}: Omit<ComponentPropsWithRef<'input'>, 'type' | 'value'> & {
  label: string;
  fileName?: string;
  emptyText?: string;
  onClear?: () => void;
}) {
  return (
    <div className="lb-bulk-file">
      <FilePicker {...props} />
      {props.fileName && onClear && (
        <Button
          variant="ghost"
          className="lb-icon-button lb-bulk-file-clear"
          aria-label="선택한 파일 삭제"
          title="선택한 파일 삭제"
          onClick={onClear}
        >
          <Icon name="close" size="sm" />
        </Button>
      )}
    </div>
  );
}
