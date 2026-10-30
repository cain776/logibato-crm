import type { AuthUser } from "../../server/src/auth-accounts.ts";
import { Buffer } from "node:buffer";
import type {
  Request as BusinessRequest,
  Router as BusinessRouter,
} from "../../server/src/http.ts";
import { atomic } from "./store.ts";
import { HttpError } from "../../server/src/storage-errors.ts";

type Handler = (
  request: BusinessRequest,
  response: any,
) => unknown | Promise<unknown>;
type Route = {
  method: string;
  source: string;
  pattern: RegExp;
  keys: string[];
  handler: Handler;
};
class ResponseWriter {
  status = 200;
  headers = new Headers();
  body: BodyInit | null = null;
  headersSent = false;
  setHeader(name: string, value: string) {
    this.headers.set(name, value);
  }
  writeHead(status: number, headers: Record<string, string>) {
    this.status = status;
    for (const [name, value] of Object.entries(headers))
      this.headers.set(name, value);
    this.headersSent = true;
  }
  end(body?: BodyInit) {
    this.body = body ?? null;
    this.headersSent = true;
  }
  response() {
    this.headers.set("cache-control", "no-store");
    this.headers.set("x-content-type-options", "nosniff");
    return new Response(this.body, {
      status: this.status,
      headers: this.headers,
    });
  }
}
export class Router {
  private routes: Route[] = [];
  add(method: string, source: string, handler: Handler) {
    const keys: string[] = [];
    const pattern = new RegExp(
      `^${source.replace(/:(\w+)/g, (_all, key: string) => {
        keys.push(key);
        return "([^/]+)";
      })}$`,
    );
    this.routes = this.routes.filter(
      (route) => route.method !== method || route.source !== source,
    );
    this.routes.push({ method, source, keys, pattern, handler });
    return this;
  }
  get = (path: string, handler: Handler) => this.add("GET", path, handler);
  post = (path: string, handler: Handler) => this.add("POST", path, handler);
  put = (path: string, handler: Handler) => this.add("PUT", path, handler);
  delete = (path: string, handler: Handler) =>
    this.add("DELETE", path, handler);
  business() {
    return this as unknown as BusinessRouter;
  }
  async handle(
    raw: Request,
    account: AuthUser,
    csrfToken: string,
  ): Promise<Response> {
    const url = new URL(raw.url);
    const matching = this.routes.filter((route) =>
      route.pattern.test(url.pathname),
    );
    const route = matching.find((route) => route.method === raw.method);
    if (!route)
      throw new HttpError(
        matching.length ? 405 : 404,
        matching.length ? "METHOD_NOT_ALLOWED" : "NOT_FOUND",
        "없는 API 경로 또는 허용되지 않는 요청 방식입니다.",
      );
    const match = route.pattern.exec(url.pathname)!;
    let params: Record<string, string>;
    try {
      params = Object.fromEntries(
        route.keys.map((key, index) => [
          key,
          decodeURIComponent(match[index + 1]),
        ]),
      );
    } catch {
      throw new HttpError(
        400,
        "BAD_PATH",
        "요청 주소 형식이 올바르지 않습니다.",
      );
    }
    let body: Promise<Buffer> | undefined;
    const bytes = async (limit: number) => {
      body ??= (async () => {
        if (Number(raw.headers.get("content-length")) > limit)
          throw new HttpError(
            413,
            "TOO_LARGE",
            "요청 크기가 허용 범위를 넘었습니다.",
          );
        const reader = raw.body?.getReader();
        if (!reader) return Buffer.alloc(0);
        const chunks: Uint8Array[] = [];
        let size = 0;
        try {
          while (true) {
            const { value, done } = await reader.read();
            if (done) break;
            size += value.byteLength;
            if (size > limit) {
              await reader.cancel();
              throw new HttpError(
                413,
                "TOO_LARGE",
                "요청 크기가 허용 범위를 넘었습니다.",
              );
            }
            chunks.push(value);
          }
          return Buffer.concat(chunks);
        } finally {
          reader.releaseLock();
        }
      })();
      const value = await body;
      if (value.length > limit)
        throw new HttpError(
          413,
          "TOO_LARGE",
          "요청 크기가 허용 범위를 넘었습니다.",
        );
      return value;
    };
    const request = {
      method: raw.method,
      path: url.pathname,
      params,
      query: url.searchParams,
      user: account.userId,
      account,
      csrfToken,
      raw: {
        headers: Object.fromEntries(raw.headers),
        url: url.pathname,
        method: raw.method,
        socket: { encrypted: true },
      },
      bytes,
      json: async () => {
        if (
          raw.headers.get("content-type")?.split(";")[0] !==
            "application/json" &&
          raw.method !== "GET" &&
          raw.method !== "DELETE"
        )
          throw new HttpError(
            415,
            "JSON_REQUIRED",
            "JSON 형식으로 요청해주세요.",
          );
        const content = await bytes(2 * 1024 * 1024);
        if (!content.length) return {};
        try {
          return JSON.parse(content.toString("utf8"));
        } catch {
          throw new HttpError(
            400,
            "INVALID_JSON",
            "요청 본문 JSON 형식이 올바르지 않습니다.",
          );
        }
      },
    } as unknown as BusinessRequest;
    const writer = new ResponseWriter();
    const result = await atomic(() =>
      Promise.resolve(route.handler(request, writer)),
    );
    if (!writer.headersSent) {
      writer.writeHead(raw.method === "POST" ? 201 : 200, {
        "content-type": "application/json; charset=utf-8",
      });
      writer.end(JSON.stringify(result ?? {}));
    }
    return writer.response();
  }
}
