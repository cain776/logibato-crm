import { AsyncLocalStorage } from "node:async_hooks";

export type Env = {
  DB: D1Database;
  ASSETS: Fetcher;
  ACCESS_ISSUER: string;
  ACCESS_AUD: string;
  CRM_NAVER_API_KEY_ID?: string;
  CRM_NAVER_API_KEY?: string;
};
type Runtime = {
  env: Env;
  identity?: { email: string; csrfToken: string };
  queues: Map<string, Promise<unknown>>;
};
const runtime = new AsyncLocalStorage<Runtime>();
export const withRuntime = <T>(env: Env, work: () => Promise<T>) =>
  runtime.run({ env, queues: new Map() }, work);
export function currentRuntime() {
  const value = runtime.getStore();
  if (!value) throw new Error("Cloudflare 요청 컨텍스트가 없음");
  return value;
}
