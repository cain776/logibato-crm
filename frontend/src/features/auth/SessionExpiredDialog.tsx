import { Button, Modal } from '../../design-system';
import type { AuthUser, Session } from '../../shared/api/client';
import { LoginForm } from './LoginForm';

/**
 * 로그인이 끊겼을 때(30분 동안 요청 없음·12시간 경과·다른 탭 로그아웃) 업무 화면 위에 띄우는 다시 로그인 창임.
 * 업무 화면은 그대로 두므로 입력 중인 내용이 남고, 같은 계정으로 로그인하면 멈춘 요청(저장 포함)을 다시 보냄.
 * 닫으면 입력을 버리고 로그인 화면으로 감.
 */
export function SessionExpiredDialog({
  user,
  onAuthenticated,
  onGiveUp,
}: {
  user: AuthUser;
  onAuthenticated: (session: Session) => void;
  onGiveUp: () => void;
}) {
  const giveUp = () => {
    if (
      window.confirm('다시 로그인하지 않으면 입력 중인 내용이 사라집니다. 로그인 화면으로 갈까요?')
    )
      onGiveUp();
  };
  return (
    <Modal
      title="다시 로그인"
      size="sm"
      onClose={giveUp}
      footer={<Button onClick={giveUp}>로그인 화면으로</Button>}
    >
      <LoginForm
        initialUsername={user.username}
        notice="로그인이 끊겼습니다. 다시 로그인하면 입력 중인 내용을 그대로 이어서 저장합니다."
        onAuthenticated={onAuthenticated}
      />
    </Modal>
  );
}
