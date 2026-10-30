import { execFileSync } from "node:child_process";
import { resolve } from "node:path";

export const accountId = "d449ebc05cd31085d8ac631e7cd87157";
export const databaseId = "a9cfe6ff-d4aa-4010-8370-d5c7941fcb8f";
export const workerName = "logibato-crm-poc";
export const cli = resolve(
  import.meta.dirname,
  "../node_modules/wrangler/bin/wrangler.js",
);
let token: string | undefined;
export function credentials() {
  if (token) return token;
  try {
    const output = execFileSync(
      process.execPath,
      [cli, "auth", "token", "--json"],
      {
        encoding: "utf8",
        stdio: ["ignore", "pipe", "pipe"],
        windowsHide: true,
        env: { ...process.env, CLOUDFLARE_SEND_METRICS: "false" },
      },
    );
    const result = JSON.parse(output);
    if (typeof result.token !== "string") throw new Error();
    token = result.token;
    return token!;
  } catch {
    throw new Error("Wrangler 로그인 확인 실패. 자격 증명은 출력하지 않음");
  }
}
export async function api(path: string, method = "GET", body?: unknown) {
  if (!path.startsWith(`/accounts/${accountId}/`))
    throw new Error("허용된 Cloudflare 계정 경로가 아님");
  const response = await fetch(`https://api.cloudflare.com/client/v4${path}`, {
    method,
    headers: {
      authorization: `Bearer ${credentials()}`,
      ...(body === undefined ? {} : { "content-type": "application/json" }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
    redirect: "error",
    signal: AbortSignal.timeout(30_000),
  });
  const result = (await response.json()) as any;
  if (!response.ok || !result.success)
    throw new Error(
      `Cloudflare API 실패: ${response.status}, 코드 ${(result.errors ?? []).map((e: any) => e.code).join(",")}`,
    );
  return result.result;
}
export async function query(sql: string, params: unknown[] = []) {
  const result = await api(
    `/accounts/${accountId}/d1/database/${databaseId}/query`,
    "POST",
    { sql, params },
  );
  if (!Array.isArray(result) || !result[0]?.success)
    throw new Error("D1 조회 실패");
  return result[0].results as Record<string, unknown>[];
}
