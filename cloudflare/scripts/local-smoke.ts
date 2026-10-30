import { readFile, writeFile, mkdir } from "node:fs/promises";
import { spawn } from "node:child_process";
import { resolve } from "node:path";
import assert from "node:assert/strict";

const root = resolve(import.meta.dirname, "..");
const base = JSON.parse(
  (await readFile(resolve(root, "wrangler.jsonc"), "utf8")).replace(
    /,\s*([}\]])/g,
    "$1",
  ),
);
base.main = resolve(root, base.main);
base.assets.directory = resolve(root, base.assets.directory);
for (const [key, value] of Object.entries(base.alias))
  base.alias[key] = resolve(root, String(value));
base.d1_databases[0].migrations_dir = resolve(root, "migrations");
base.access = {
  dev: {
    aud: base.vars.ACCESS_AUD,
    identity: { email: process.argv[2] ?? "cain776@gmail.com" },
  },
};
await mkdir(resolve(root, ".wrangler"), { recursive: true });
const config = resolve(root, ".wrangler/local-smoke.jsonc");
await writeFile(config, JSON.stringify(base, null, 2));
let log = "";
const child = spawn(
  process.execPath,
  [
    resolve(root, "node_modules/wrangler/bin/wrangler.js"),
    "dev",
    "--config",
    config,
    "--port",
    "5847",
    "--persist-to",
    resolve(root, ".wrangler/state"),
    "--show-interactive-dev-session=false",
  ],
  {
    cwd: root,
    windowsHide: true,
    stdio: ["ignore", "pipe", "pipe"],
    env: { ...process.env, CLOUDFLARE_SEND_METRICS: "false" },
  },
);
child.stdout.on("data", (chunk) => (log += String(chunk)));
child.stderr.on("data", (chunk) => (log += String(chunk)));
const origin = "http://127.0.0.1:5847";
try {
  let ready = false;
  for (let i = 0; i < 100; i++) {
    if (child.exitCode !== null) throw new Error("로컬 Worker 시작 실패");
    try {
      if ((await fetch(`${origin}/api/health`)).ok) {
        ready = true;
        break;
      }
    } catch {}
    await new Promise((r) => setTimeout(r, 200));
  }
  assert.ok(ready, "로컬 Worker 준비 시간 초과");
  const session = (await fetch(`${origin}/api/auth/session`).then((r) =>
    r.json(),
  )) as any;
  assert.equal(
    session.user?.userId,
    "US-04",
    `Access 로컬 시뮬레이션 실패: ${session.code}`,
  );
  const checked: Record<string, number> = {};
  for (const path of [
    "/companies",
    "/prospects",
    "/cases",
    "/weekly/reports",
    "/quotes",
    "/targets",
    "/news",
    "/settings",
    "/auth/accounts",
    "/backup/database",
  ]) {
    const response = await fetch(`${origin}/api${path}`);
    assert.equal(response.status, 200, `${path} 조회 실패`);
    const body = (await response.json()) as any;
    checked[path] = body.items?.length ?? 1;
  }
  async function send(method: string, path: string, body: unknown) {
    const response = await fetch(`${origin}/api${path}`, {
      method,
      headers: {
        "content-type": "application/json",
        "x-csrf-token": session.csrfToken,
        origin,
      },
      body: JSON.stringify(body),
    });
    return { status: response.status, body: (await response.json()) as any };
  }
  const input = {
    name: `Cloudflare 로컬 검증 ${Date.now()}`,
    category: "화주",
    ownerId: "US-04",
  };
  const created = await send("POST", "/companies", input);
  assert.equal(created.status, 201);
  const updated = await send("PUT", `/companies/${created.body.id}`, {
    ...input,
    memo: "로컬 workerd 수정",
    updatedAt: created.body.updatedAt,
  });
  assert.equal(updated.status, 200);
  const stale = await send("PUT", `/companies/${created.body.id}`, {
    ...input,
    updatedAt: created.body.updatedAt,
  });
  assert.equal(stale.status, 409);
  assert.equal(
    (
      await send("DELETE", `/companies/${created.body.id}`, {
        updatedAt: updated.body.updatedAt,
      })
    ).status,
    200,
  );
  const html = await fetch(`${origin}/`).then((r) => r.text());
  assert.ok(html.includes('id="root"'));
  console.log(
    JSON.stringify(
      {
        result: "실제 workerd + D1 + 정적 화면 조회·등록·수정·409·삭제 통과",
        checked,
      },
      null,
      2,
    ),
  );
} catch (error) {
  await writeFile(resolve(root, ".wrangler/local-smoke.log"), log);
  throw error;
} finally {
  child.kill();
}
