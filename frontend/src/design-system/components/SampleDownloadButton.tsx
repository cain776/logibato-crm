import { Button } from './controls';
import './sample-download-button.css';

/** 파일 등록 화면의 샘플 다운로드 표시와 크기를 통일함. 파일 생성은 호출 화면이 담당함. */
export function SampleDownloadButton({
  onClick,
  busy = false,
  disabled = false,
  title,
}: {
  onClick: () => void;
  busy?: boolean;
  disabled?: boolean;
  title?: string;
}) {
  return (
    <Button
      className="lb-sample-download"
      disabled={disabled || busy}
      aria-busy={busy}
      title={title}
      onClick={onClick}
    >
      {busy ? '다운로드 중…' : '샘플 다운로드'}
    </Button>
  );
}
