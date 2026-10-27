import { Component, type ErrorInfo, type ReactNode } from 'react';
import { Button, EmptyState } from './controls';

/** 화면 렌더가 실패한 사실과 담당자가 원인을 찾는 데 필요한 최소 정보임. */
export type RenderFailure = {
  /** 사용자가 담당자에게 읽어 줄 짧은 코드임. 콘솔 기록과 같은 값을 씀. */
  reference: string;
  message: string;
  componentStack: string;
  at: string;
  path: string;
};

type Props = {
  children: ReactNode;
  /** 값이 바뀌면 오류 상태를 지움. 화면을 이동해도 오류 화면이 남지 않게 함. */
  resetKey?: unknown;
  /** 오류 화면에서 되돌아갈 수단. 없으면 다시 시도만 제공함. */
  onReset?: () => void;
  /** 수집 대상으로 보낼 곳임. 어디로 보낼지는 app 계층이 정함. */
  onError?: (failure: RenderFailure) => void;
};
type State = { error: Error | null; reference: string };

// 사용자가 전화로 읽어 줄 수 있는 길이여야 하므로 날짜와 짧은 무작위 값만 씀.
function newReference(at: Date) {
  const stamp = at.toISOString().replace(/[-:T]/g, '').slice(2, 12);
  return `${stamp}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
}

// 배포로 이전 빌드 파일이 사라지면 화면 코드 조각을 받지 못함. React.lazy는 실패한 import를 기억하므로
// 다시 그려도 같은 오류가 나고, 새 빌드를 받으려면 페이지를 새로 읽어야 함.
const CHUNK_LOAD_ERROR =
  /Failed to fetch dynamically imported module|Importing a module script failed|error loading dynamically imported module|Unable to preload CSS/i;

/**
 * 렌더 중 예외로 화면 전체가 비는 것을 막음.
 *
 * 조회 실패는 각 화면이 `queryGate`로 처리하므로 여기까지 오지 않음. 이 경계는 예상하지
 * 못한 데이터 형태나 컴포넌트 결함처럼 복구 경로가 없는 예외를 담당함. 업무 화면은 하루
 * 종일 열어 두므로 백지 대신 다시 시도할 수단을 남겨야 함.
 *
 * 오류 수집 서비스는 아직 없음. 참조 코드를 화면과 콘솔에 함께 남겨 사용자가 담당자에게
 * 전달할 수 있게 하고, 수집기를 붙일 자리는 `onError`로 열어 둠.
 */
export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null, reference: '' };

  static getDerivedStateFromError(error: Error): Partial<State> {
    return { error };
  }

  componentDidUpdate(previous: Props) {
    if (this.state.error && previous.resetKey !== this.props.resetKey) this.clear();
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    const at = new Date();
    const failure: RenderFailure = {
      reference: newReference(at),
      message: error.message,
      componentStack: info.componentStack ?? '',
      at: at.toISOString(),
      path: window.location.pathname + window.location.search,
    };
    this.setState({ reference: failure.reference });
    console.error(
      `화면을 그리지 못했습니다. [${failure.reference}]`,
      error,
      failure.componentStack,
    );
    this.props.onError?.(failure);
  }

  clear() {
    if (this.state.error && CHUNK_LOAD_ERROR.test(this.state.error.message)) {
      window.location.reload();
      return;
    }
    this.setState({ error: null, reference: '' });
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <EmptyState
        title="화면을 표시하지 못했습니다."
        description={
          this.state.reference
            ? `잠시 후 다시 시도해 주세요. 계속 반복되면 오류 코드 ${this.state.reference}를 담당자에게 알려 주세요.`
            : '잠시 후 다시 시도해 주세요. 계속 반복되면 담당자에게 알려 주세요.'
        }
        action={
          <>
            <Button variant="primary" onClick={() => this.clear()}>
              다시 시도
            </Button>
            {this.props.onReset && <Button onClick={this.props.onReset}>대시보드로 이동</Button>}
          </>
        }
      />
    );
  }
}
