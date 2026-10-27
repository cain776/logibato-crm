import { useSyncExternalStore } from 'react';

/** CRM API(`/api`) 호출임. 실패는 ApiError로 던지며 조회 실패를 빈 목록으로 바꾸지 않음. */

export class ApiError extends Error {
  status: number;
  code: string;
  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

const USER_KEY = 'logibato-crm-user';
let currentUser = '';
try {
  currentUser = localStorage.getItem(USER_KEY) ?? '';
} catch {
  currentUser = '';
}

/** 작성자 기록용 담당자 ID임. 인증이 아니며 1단계는 화면에서 선택함. */
export function getCurrentUserId(): string {
  return currentUser;
}

const listeners = new Set<() => void>();

export function setCurrentUserId(id: string) {
  currentUser = id;
  try {
    localStorage.setItem(USER_KEY, id);
  } catch {
    // 저장소를 쓸 수 없으면 이번 화면에서만 유지함.
  }
  listeners.forEach((listener) => listener());
}

/** 작성자 변경을 화면에 반영함. */
export function useCurrentUserId(): string {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => currentUser,
  );
}

async function parse<T>(response: Response): Promise<T> {
  const body = await response.json().catch(() => undefined);
  if (!response.ok)
    throw new ApiError(
      response.status,
      body?.code ?? 'HTTP',
      body?.message ?? `요청을 처리하지 못했습니다. (${response.status})`,
    );
  return body as T;
}

export async function api<T>(method: string, path: string, body?: unknown): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`/api${path}`, {
      method,
      headers: {
        ...(body === undefined ? {} : { 'content-type': 'application/json' }),
        'x-crm-user': encodeURIComponent(currentUser),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError(0, 'NETWORK', 'CRM 서버에 연결하지 못했습니다. 서버 실행 상태를 확인해주세요.');
  }
  return parse<T>(response);
}

/** 파일 본문을 그대로 보내고 자료 정보는 query로 전달함. */
export async function uploadFile<T>(path: string, file: File, meta: object): Promise<T> {
  const query = encodeURIComponent(JSON.stringify({ ...meta, fileName: file.name }));
  let response: Response;
  try {
    response = await fetch(`/api${path}?meta=${query}`, {
      method: 'POST',
      headers: {
        'content-type': file.type || 'application/octet-stream',
        'x-crm-user': encodeURIComponent(currentUser),
      },
      body: file,
    });
  } catch {
    throw new ApiError(0, 'NETWORK', 'CRM 서버에 연결하지 못했습니다. 서버 실행 상태를 확인해주세요.');
  }
  return parse<T>(response);
}

export const errorMessage = (error: unknown) =>
  error instanceof Error ? error.message : '알 수 없는 오류가 발생했습니다.';
