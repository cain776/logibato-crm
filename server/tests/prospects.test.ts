import assert from "node:assert/strict";
import { spawn, execFileSync, type ChildProcess } from "node:child_process";
import { createServer } from "node:http";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { savedCollection, sql } from "./storage-helpers.ts";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, before, test } from "node:test";
import { hashPassword } from "../src/auth-password.ts";

let server: ChildProcess,
  dataDir: string,
  url: string,
  cookie = "",
  csrf = "";
const stamp = "2026-10-01T00:00:00.000Z";
const source = {
  file: "source.xlsx",
  sheet: "TOP100",
  row: 2,
  values: { 이메일: "cs@example.com", 메모: "원문 보존" },
};
const env = () => ({
  ...process.env,
  CRM_DATA_DIR: dataDir,
  CRM_COOKIE_SECURE: "false",
  CRM_PUBLIC_ORIGIN: "",
});
async function call(
  method: string,
  route: string,
  body?: unknown,
  authenticated = true,
) {
  const response = await fetch(url + route, {
    method,
    headers: {
      "content-type": "application/json",
      ...(authenticated ? { cookie, "x-csrf-token": csrf } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: response.status, body: (await response.json()) as any };
}
async function create(name: string, other: Record<string, unknown> = {}) {
  const result = await call("POST", "/api/prospects", {
    name,
    legalName: name + " Inc.",
    aliases: [],
    group: "primary",
    shopUrl: `https://www.qoo10.jp/shop/${encodeURIComponent(name)}`,
    ...other,
  });
  assert.equal(result.status, 201);
  return result.body;
}
const contact = {
  contactedAt: "2026-10-29",
  contactNote: "담당자 통화 후 운임 견적 요청을 받음",
};

before(async () => {
  dataDir = await mkdtemp(path.join(tmpdir(), "crm-prospects-"));
  await writeFile(
    path.join(dataDir, "settings.json"),
    JSON.stringify({
      updatedAt: stamp,
      users: [{ id: "US-1", name: "담당자", active: true }],
    }),
  );
  await writeFile(
    path.join(dataDir, "auth-accounts.json"),
    JSON.stringify({
      updatedAt: stamp,
      accounts: [
        {
          id: "AU-1",
          username: "test",
          userId: "US-1",
          role: "admin",
          active: true,
          updatedAt: stamp,
          ...(await hashPassword("test1234")),
        },
      ],
    }),
  );
  const input = path.join(dataDir, "import.json");
  await writeFile(
    input,
    JSON.stringify([
      {
        name: "Example Inc.",
        aliases: ["BRAND", "BRAND2"],
        shopUrl: "https://www.qoo10.jp/shop/source",
        sources: [source],
        followers: 0,
        shops: [
          {
            name: "BRAND",
            aliases: [],
            shopUrl: "https://www.qoo10.jp/shop/source",
          },
          {
            name: "BRAND2",
            aliases: [],
            shopUrl: "https://www.qoo10.jp/shop/source2",
          },
        ],
      },
      {
        name: "EXAMPLE Co., Ltd.",
        sellerInfoUrl: "https://www.qoo10.jp/shop-info/SOURCE",
      },
    ]),
  );
  const script = path.join(import.meta.dirname, "../src/import-prospects.ts");
  const first = JSON.parse(
    execFileSync(process.execPath, [script, input], {
      env: env(),
      encoding: "utf8",
    }),
  );
  assert.deepEqual(first, { added: 1, skipped: 1, total: 1 });
  assert.equal(
    JSON.parse(
      execFileSync(process.execPath, [script, input], {
        env: env(),
        encoding: "utf8",
      }),
    ).added,
    0,
  );
  const portServer = createServer();
  await new Promise<void>((resolve) =>
    portServer.listen(0, "127.0.0.1", resolve),
  );
  const address = portServer.address();
  const port = typeof address === "object" && address ? address.port : 0;
  await new Promise<void>((resolve) => portServer.close(() => resolve()));
  url = `http://127.0.0.1:${port}`;
  server = spawn(
    process.execPath,
    [path.join(import.meta.dirname, "../src/main.ts")],
    { env: { ...env(), CRM_API_PORT: String(port) }, stdio: "pipe" },
  );
  let ready = false;
  for (let i = 0; i < 100; i++) {
    try {
      if ((await fetch(url + "/api/health")).ok) {
        ready = true;
        break;
      }
    } catch {}
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  assert.equal(ready, true);
  const response = await fetch(url + "/api/auth/login", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ username: "test", password: "test1234" }),
  });
  assert.equal(response.status, 200);
  cookie = response.headers.get("set-cookie")!.split(";")[0];
  csrf = ((await response.json()) as any).csrfToken;
});
after(async () => {
  server?.kill();
  await new Promise((resolve) => setTimeout(resolve, 150));
  await rm(dataDir, { recursive: true, force: true });
});

test("가져오기는 법인 표기로 중복을 막고 브랜드·샵·원문·실제 0을 보존하며 관리 업체를 만들지 않음", async () => {
  const result = await call("GET", "/api/prospects");
  assert.equal(result.status, 200);
  assert.equal(result.body.items[0].followers, 0);
  assert.deepEqual(result.body.items[0].sources, [source]);
  assert.deepEqual(result.body.items[0].aliases, ["BRAND", "BRAND2"]);
  assert.equal(result.body.items[0].shops.length, 2);
  assert.equal((await call("GET", "/api/companies")).body.items.length, 0);
  assert.equal(
    (await call("GET", "/api/prospects", undefined, false)).status,
    401,
  );
  assert.equal((await call("GET", "/api/export")).body.prospects.length, 1);
});

test("수정 기준이 없거나 오래되면 거절하고 원문 출처를 클라이언트가 바꾸지 못함", async () => {
  const item = (await call("GET", "/api/prospects")).body.items[0];
  assert.equal(
    (
      await call("PUT", `/api/prospects/${item.id}`, {
        ...item,
        updatedAt: undefined,
      })
    ).status,
    400,
  );
  assert.equal(
    (
      await call("PUT", `/api/prospects/${item.id}`, {
        ...item,
        updatedAt: "old",
      })
    ).status,
    409,
  );
  const edited = await call("PUT", `/api/prospects/${item.id}`, {
    ...item,
    status: "contacting",
    memo: "확인 중",
    sources: [],
  });
  assert.equal(edited.status, 200);
  assert.deepEqual(edited.body.sources, [source]);
  assert.equal(
    (
      await call("PUT", `/api/prospects/${item.id}`, {
        ...edited.body,
        status: "converted",
      })
    ).status,
    409,
  );
});

test("실제 컨택 내용으로 새 관리 업체에 한 번만 이관하고 원문과 브랜드·연락처를 이어 보임", async () => {
  const item = await create("신규브랜드", {
    email: "cs@example.com",
    phone: "02-123-4567",
    contactName: "미공개",
  });
  const body = {
    updatedAt: item.updatedAt,
    name: "신규법인",
    aliases: ["신규브랜드"],
    ownerId: "US-1",
    ...contact,
  };
  assert.equal(
    (
      await call("POST", `/api/prospects/${item.id}/convert`, {
        ...body,
        contactNote: "",
      })
    ).status,
    400,
  );
  const results = await Promise.all([
    call("POST", `/api/prospects/${item.id}/convert`, body),
    call("POST", `/api/prospects/${item.id}/convert`, body),
  ]);
  assert.deepEqual(results.map((row) => row.status).sort(), [201, 409]);
  const saved = results.find((row) => row.status === 201)!.body;
  assert.equal(saved.prospect.status, "converted");
  assert.deepEqual(saved.company.prospectIds, [item.id]);
  assert.deepEqual(saved.company.businessPipelines, []);
  assert.equal(saved.company.contacts[0].name, "대표 연락처");
  assert.equal(saved.company.contacts[0].email, "cs@example.com");
  const detail = (await call("GET", `/api/companies/${saved.company.id}`)).body;
  assert.equal(detail.prospects[0].contactNote, contact.contactNote);
  assert.equal(
    (
      await call("DELETE", `/api/prospects/${item.id}`, {
        updatedAt: saved.prospect.updatedAt,
      })
    ).status,
    409,
  );
  assert.equal(
    (
      await call("DELETE", `/api/companies/${saved.company.id}`, {
        updatedAt: saved.company.updatedAt,
      })
    ).status,
    409,
  );
});

test("중복 법인은 새로 만들지 않고 기존 정보를 유지해 브랜드·출처를 추가하며 먼저 변경도 막음", async () => {
  const existing = (await call("GET", "/api/companies")).body.items[0];
  const item = await create("추가법인", { aliases: ["추가브랜드"] });
  assert.equal(
    (
      await call("POST", `/api/prospects/${item.id}/convert`, {
        updatedAt: item.updatedAt,
        name: existing.name,
        aliases: [],
        ownerId: "US-1",
        ...contact,
      })
    ).status,
    409,
  );
  assert.equal(
    (
      await call("POST", `/api/prospects/${item.id}/convert`, {
        updatedAt: item.updatedAt,
        companyId: existing.id,
        companyUpdatedAt: "old",
        ...contact,
      })
    ).status,
    409,
  );
  const result = await call("POST", `/api/prospects/${item.id}/convert`, {
    updatedAt: item.updatedAt,
    companyId: existing.id,
    companyUpdatedAt: existing.updatedAt,
    ...contact,
  });
  assert.equal(result.status, 201);
  assert.equal((await call("GET", "/api/companies")).body.items.length, 1);
  assert.deepEqual(result.body.company.contacts, existing.contacts);
  assert.deepEqual(result.body.company.aliases, [
    ...existing.aliases,
    "추가브랜드",
  ]);
  assert.equal(result.body.company.prospectIds.length, 2);
});

test("위험한 링크와 잘못된 수치·담당자를 거절함", async () => {
  for (const other of [
    { shopUrl: "javascript:alert(1)" },
    { followers: -1 },
    { satisfaction: 1.2 },
    { ownerId: "missing" },
  ]) {
    const result = await call("POST", "/api/prospects", {
      name: "잘못된입력",
      ...other,
    });
    assert.equal(result.status, 400);
  }
});

test("업체 저장 뒤 타겟 저장이 중단된 이관도 재시도하면 기존 출처 ID로 복구함", async () => {
  // 실제 업무와 분리한 임시 data에 파일 쓰기 사이 중단 상태를 준비함.
  const item = await create("복구브랜드");
  const data = savedCollection(dataDir, "companies");
  data.items[0].prospectIds.push(item.id);
  sql(dataDir, db => {
    db.prepare('UPDATE companies SET body=? WHERE id=?').run(JSON.stringify(data.items[0]), data.items[0].id);
    db.exec("UPDATE store_state SET revision=revision+1 WHERE name='companies'");
  });
  const result = await call("POST", `/api/prospects/${item.id}/convert`, {
    updatedAt: item.updatedAt,
    ...contact,
  });
  assert.equal(result.status, 201);
  assert.equal(result.body.company.id, data.items[0].id);
  assert.equal((await call("GET", "/api/companies")).body.items.length, 1);
});
