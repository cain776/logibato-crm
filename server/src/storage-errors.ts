export class HttpError extends Error {
  status: number;
  code: string;
  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export const storageConflict = () =>
  new HttpError(409, 'CONFLICT', '다른 사용자가 먼저 변경했습니다. 최신 내용을 다시 확인해주세요.');
