import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import {
  api,
  accountId,
  databaseId,
  workerName,
  query,
} from "./cloudflare-api.ts";

const origin = "https://logibato-crm-poc.cain776.workers.dev";
const protection: Record<string, number> = {};
for (const path of [
  "/api/auth/entry",
  "/api/auth/session",
  "/api/companies",
  "/api/backup/database",
]) {
  const response = await fetch(origin + path, {
    redirect: "manual",
    signal: AbortSignal.timeout(15_000),
  });
  assert.equal(response.status, 302, `${path}의 Access 보호를 확인해야 함`);
  assert.equal(
    new URL(response.headers.get("location")!).hostname,
    "cain776.cloudflareaccess.com",
  );
  await response.body?.cancel();
  protection[path] = response.status;
}
for (const path of ["/", "/icons/handshake.svg"]) {
  const response = await fetch(origin + path, {
    redirect: "manual",
    signal: AbortSignal.timeout(15_000),
  });
  if (response.status === 302) {
    assert.equal(
      new URL(response.headers.get("location")!).hostname,
      "cain776.cloudflareaccess.com",
    );
    await response.body?.cancel();
  } else {
    assert.equal(response.status, 200, `${path}의 로그인 화면 파일 제공 오류`);
    const body = await response.text();
    assert.ok(
      path === "/" ? body.includes('id="root"') : body.includes("<svg"),
    );
  }
  protection[path] = response.status;
}
const settings = await api(
  `/accounts/${accountId}/workers/scripts/${workerName}/settings`,
);
const bindings = (settings.bindings ?? []).map((binding: any) => ({
  name: binding.name,
  type: binding.type,
  id: binding.id,
}));
assert.ok(
  bindings.some(
    (binding: any) =>
      binding.name === "DB" &&
      binding.type === "d1" &&
      binding.id === databaseId,
  ),
);
assert.ok(
  bindings.some(
    (binding: any) => binding.name === "ASSETS" && binding.type === "assets",
  ),
);
const secrets = ["CRM_NAVER_API_KEY_ID", "CRM_NAVER_API_KEY"].map((name) => ({
  name,
  configured: bindings.some(
    (binding: any) => binding.name === name && binding.type === "secret_text",
  ),
}));
assert.ok(
  secrets.every((secret) => secret.configured),
  "뉴스 키 연결이 누락됨",
);
const count = await query(
  "SELECT (SELECT count(*) FROM companies) AS companies,(SELECT count(*) FROM prospects) AS prospects,(SELECT count(*) FROM cases) AS cases,(SELECT count(*) FROM quotes) AS quotes,(SELECT sum(json_array_length(body,'$.articles')) FROM company_news) AS articles",
);
const report = {
  loginEntryReady: protection["/"] === 200,
  checkedAt: new Date().toISOString(),
  origin,
  protection,
  bindings,
  secrets,
  counts: count[0],
};
await writeFile(
  resolve(import.meta.dirname, "../../.local/cloudflare-deployment-check.json"),
  JSON.stringify(report, null, 2) + "\n",
);
console.log(JSON.stringify(report, null, 2));
