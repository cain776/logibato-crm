import type { IncomingMessage, ServerResponse } from 'node:http';
import { Buffer } from 'node:buffer';
import type { AuthUser } from './auth-accounts.ts';
import { HttpError } from '#crm-store';

export type Request = {
  method: string;
  path: string;
  params: Record<string, string>;
  query: URLSearchParams;
  user: string;
  account?: AuthUser;
  csrfToken?: string;
  sessionId?: string;
  raw: IncomingMessage;
  json: <T>() => Promise<T>;
  bytes: (limit: number) => Promise<Buffer>;
};
type Handler = (request: Request, response: ServerResponse) => Promise<unknown> | unknown;
type Route = { method: string; pattern: RegExp; keys: string[]; handler: Handler };
type Authorize = (
  request: IncomingMessage,
  response: ServerResponse,
  path: string,
  method: string,
) => Promise<Pick<Request, 'user' | 'account' | 'csrfToken' | 'sessionId'>>;

const JSON_LIMIT = 2 * 1024 * 1024;

async function readBody(raw: IncomingMessage, limit: number): Promise<Buffer> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of raw) {
    size += (chunk as Buffer).length;
    if (size > limit) throw new HttpError(413, 'TOO_LARGE', '요청 크기가 허용 범위를 넘었습니다.');
    chunks.push(chunk as Buffer);
  }
  return Buffer.concat(chunks);
}

export function sendJson(response: ServerResponse, status: number, body: unknown) {
  response.writeHead(status, { 'content-type': 'application/json; charset=utf-8' });
  response.end(JSON.stringify(body));
}

/** 경로 조각의 %인코딩을 풂. 깨진 인코딩은 서버 오류(500)가 아니라 잘못된 요청(400)으로 거절함. */
function decodePart(value: string) {
  try {
    return decodeURIComponent(value);
  } catch {
    throw new HttpError(400, 'BAD_PATH', '요청 주소 형식이 올바르지 않습니다.');
  }
}

/** `/api/companies/:id` 형태의 경로만 지원하는 작은 라우터임. */
export class Router {
  private routes: Route[] = [];
  private authorize?: Authorize;

  constructor(authorize?: Authorize) {
    this.authorize = authorize;
  }

  add(method: string, path: string, handler: Handler) {
    const keys: string[] = [];
    const pattern = new RegExp(
      `^${path.replace(/:(\w+)/g, (_, key: string) => {
        keys.push(key);
        return '([^/]+)';
      })}$`,
    );
    this.routes.push({ method, pattern, keys, handler });
    return this;
  }

  get = (path: string, handler: Handler) => this.add('GET', path, handler);
  post = (path: string, handler: Handler) => this.add('POST', path, handler);
  put = (path: string, handler: Handler) => this.add('PUT', path, handler);
  delete = (path: string, handler: Handler) => this.add('DELETE', path, handler);

  /** 처리한 경로면 true임. 핸들러가 값을 돌려주면 JSON으로 응답함. */
  async handle(raw: IncomingMessage, response: ServerResponse): Promise<boolean> {
    const url = new URL(raw.url ?? '/', 'http://localhost');
    const method = raw.method ?? 'GET';
    const matched = this.routes
      .map((route) => ({ route, match: route.pattern.exec(url.pathname) }))
      .filter((entry) => entry.match);
    if (!matched.length) return false;
    const found = matched.find((entry) => entry.route.method === method);
    try {
      if (!found) throw new HttpError(405, 'METHOD_NOT_ALLOWED', '허용되지 않는 요청 방식입니다.');
      const identity = this.authorize
        ? await this.authorize(raw, response, url.pathname, method)
        : { user: 'system' };
      const params = Object.fromEntries(
        found.route.keys.map((key, index) => [key, decodePart(found.match![index + 1])]),
      );
      const request: Request = {
        method,
        path: url.pathname,
        params,
        query: url.searchParams,
        ...identity,
        raw,
        json: async <T>() => {
          const body = await readBody(raw, JSON_LIMIT);
          if (!body.length) return {} as T;
          try {
            return JSON.parse(body.toString('utf8')) as T;
          } catch {
            throw new HttpError(400, 'INVALID_JSON', '요청 본문 JSON 형식이 올바르지 않습니다.');
          }
        },
        bytes: (limit) => readBody(raw, limit),
      };
      const result = await found.route.handler(request, response);
      if (!response.headersSent) sendJson(response, method === 'POST' ? 201 : 200, result ?? {});
    } catch (error) {
      if (error instanceof HttpError)
        sendJson(response, error.status, { code: error.code, message: error.message });
      else {
        console.error(error);
        sendJson(response, 500, { code: 'INTERNAL', message: '서버 처리 중 오류가 발생했습니다.' });
      }
    }
    return true;
  }
}

// ── 입력 검증 ─────────────────────────────────────────────

export const badRequest = (message: string) => new HttpError(400, 'VALIDATION', message);

export function text(
  value: unknown,
  field: string,
  required = false,
  max = 2000,
): string | undefined {
  if (value === undefined || value === null || value === '') {
    if (required) throw badRequest(`${field}을(를) 입력해주세요.`);
    return undefined;
  }
  if (typeof value !== 'string') throw badRequest(`${field} 형식이 올바르지 않습니다.`);
  const trimmed = value.trim();
  if (required && !trimmed) throw badRequest(`${field}을(를) 입력해주세요.`);
  if (trimmed.length > max) throw badRequest(`${field}은(는) ${max}자 이하로 입력해주세요.`);
  return trimmed || undefined;
}

/** YYYY-MM-DD 형식이면서 달력에 있는 날짜만 받음(2026-02-30·2026-13-01은 거절). */
export function date(value: unknown, field: string, required = false): string | undefined {
  const result = text(value, field, required, 10);
  if (!result) return result;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(result))
    throw badRequest(`${field}은(는) YYYY-MM-DD 형식이어야 합니다.`);
  const parsed = new Date(`${result}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== result)
    throw badRequest(`${field}은(는) 없는 날짜입니다.`);
  return result;
}

export function oneOf<T extends string>(
  value: unknown,
  options: readonly T[],
  field: string,
  required = false,
): T | undefined {
  if (value === undefined || value === null || value === '') {
    if (required) throw badRequest(`${field}을(를) 선택해주세요.`);
    return undefined;
  }
  if (!options.includes(value as T)) throw badRequest(`${field} 값이 올바르지 않습니다.`);
  return value as T;
}

export function list(value: unknown, field: string): string[] {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value) || value.some((item) => typeof item !== 'string'))
    throw badRequest(`${field} 형식이 올바르지 않습니다.`);
  return [...new Set(value.map((item: string) => item.trim()).filter(Boolean))];
}

/** 숫자나 숫자 글자만 받음. 참·거짓·공백 같은 값을 1·0으로 바꿔 받지 않음. */
export function amount(value: unknown, field: string): number | undefined {
  if (value === undefined || value === null) return undefined;
  if (typeof value === 'string' && !value.trim()) return undefined;
  if (typeof value !== 'number' && typeof value !== 'string')
    throw badRequest(`${field}은(는) 0 이상 숫자여야 합니다.`);
  const number = typeof value === 'number' ? value : Number(value.trim());
  if (!Number.isFinite(number) || number < 0)
    throw badRequest(`${field}은(는) 0 이상 숫자여야 합니다.`);
  return number;
}
