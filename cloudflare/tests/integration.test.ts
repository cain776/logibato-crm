import { test } from "node:test";
import assert from "node:assert/strict";
import { buildSync } from "esbuild";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { createHash, generateKeyPairSync, sign } from "node:crypto";
import { D1Shim } from "./d1-shim.ts";
import { mergeNews, dropSimilar, capMonthly } from "../../server/src/news.ts";
import type { NewsArticle } from "../../server/src/domain.ts";

const root = resolve(import.meta.dirname, "..");
const bundle = resolve(root, ".wrangler/tests/worker.mjs");
buildSync({
  entryPoints: [resolve(root, "tests/worker-entry.ts")],
  outfile: bundle,
  bundle: true,
  platform: "node",
  format: "esm",
  target: "node24",
  alias: {
    "#crm-store": resolve(root, "src/store.ts"),
    "#crm-news-config": resolve(root, "src/news-config.ts"),
    "#crm-public-host": resolve(root, "src/public-host.ts"),
  },
});
const worker = await import(pathToFileURL(bundle).href);
const email = "owner@example.com",
  aud = "test-audience",
  issuer = "https://test.cloudflareaccess.com";
const csrf = createHash("sha256").update(`${aud}:${email}`).digest("base64url");
const context = { access: { aud, getIdentity: async () => ({ email }) } };
const stamp = "2026-01-01T00:00:00.000Z";
function fixture() {
  const DB = new D1Shim();
  const env = {
    DB,
    ACCESS_AUD: aud,
    ACCESS_ISSUER: issuer,
    CRM_NAVER_API_KEY_ID: "test",
    CRM_NAVER_API_KEY: "test",
    ASSETS: { fetch: async () => new Response("SPA") },
  };
  const seed = (name: string, value: unknown, kind = "document") => {
    DB.sqlite
      .prepare("INSERT INTO store_state VALUES(?,?,1,?,?)")
      .run(name, kind, kind === "collection" ? 100 : null, stamp);
    if (kind === "document")
      DB.sqlite
        .prepare("INSERT INTO documents VALUES(?,?)")
        .run(name, JSON.stringify(value));
    else
      (value as { id: string }[]).forEach((item, index) =>
        DB.sqlite
          .prepare(
            `INSERT INTO ${name.replaceAll("-", "_")} (id,body,position) VALUES(?,?,?)`,
          )
          .run(item.id, JSON.stringify(item), index),
      );
  };
  seed("settings", {
    updatedAt: stamp,
    users: [
      { id: "US-04", name: "Admin", active: true },
      { id: "US-01", name: "Member", active: true },
    ],
  });
  seed("auth-accounts", {
    updatedAt: stamp,
    accounts: [
      {
        id: "AU-admin",
        username: "s-admin",
        userId: "US-04",
        role: "admin",
        active: true,
        email,
        updatedAt: stamp,
      },
      {
        id: "AU-member",
        username: "member",
        userId: "US-01",
        role: "member",
        active: true,
        email: "member@example.com",
        updatedAt: stamp,
      },
    ],
  });
  const call = async (
    method: string,
    path: string,
    body?: unknown,
    options: { context?: unknown; headers?: Record<string, string> } = {},
  ) => {
    DB.queries = 0;
    const response = await worker.default.fetch(
      new Request(`https://crm.example.com/api${path}`, {
        method,
        headers: {
          "content-type": "application/json",
          origin: "https://crm.example.com",
          "x-csrf-token": csrf,
          ...options.headers,
        },
        body: body === undefined ? undefined : JSON.stringify(body),
      }),
      env,
      options.context ?? context,
    );
    return { status: response.status, body: await response.json() };
  };
  return { DB, env, seed, call };
}
const company = (id: string, name = id) => ({
  id,
  name,
  aliases: [],
  category: "화주",
  ownerId: "US-04",
  status: "active",
  services: [],
  contacts: [],
  businessPipelines: [],
  createdBy: "US-04",
  createdAt: stamp,
  updatedAt: stamp,
});

test("Access identity mapping, forged headers, CSRF and member administration boundaries", async () => {
  const { call, env } = fixture();
  const session = await call("GET", "/auth/session");
  assert.equal(session.body.user.userId, "US-04");
  assert.equal(session.body.authMode, "cloudflare-access");
  const entry = await worker.default.fetch(
    new Request(
      "https://crm.example.com/api/auth/entry?next=https://evil.example",
    ),
    env,
    context,
  );
  assert.equal(entry.status, 302);
  assert.equal(entry.headers.get("location"), "/");
  const anonymousEntry = await worker.default.fetch(
    new Request("https://crm.example.com/api/auth/entry"),
    env,
    {},
  );
  assert.equal(anonymousEntry.status, 401);
  assert.equal(
    (
      await call("GET", "/companies", undefined, {
        context: {},
        headers: { "cf-access-authenticated-user-email": email },
      })
    ).status,
    401,
  );
  assert.equal(
    (
      await call(
        "POST",
        "/companies",
        {},
        { headers: { "x-csrf-token": "wrong" } },
      )
    ).status,
    403,
  );
  assert.equal(
    (
      await call(
        "POST",
        "/companies",
        {},
        { headers: { origin: "https://evil.example" } },
      )
    ).status,
    403,
  );
  const member = {
    access: { aud, getIdentity: async () => ({ email: "member@example.com" }) },
  };
  assert.equal(
    (await call("GET", "/auth/accounts", undefined, { context: member }))
      .status,
    403,
  );
  assert.equal(
    (await call("GET", "/companies", undefined, { context: member })).status,
    200,
  );
  assert.equal(
    (
      await call("GET", "/auth/session", undefined, {
        context: {
          access: {
            aud,
            getIdentity: async () => ({ email: "unknown@example.com" }),
          },
        },
      })
    ).status,
    403,
  );
});

test("큰 타겟 목록은 원문·순서·수정일을 그대로 반환하고 저장소 오류를 빈 목록으로 바꾸지 않음", async () => {
  const { call, seed, DB } = fixture();
  const items = [
    {
      id: "PR-0003",
      name: '한글 "브랜드"',
      raw: { text: "원문\\\n".repeat(10_000), zero: 0 },
      updatedAt: stamp,
    },
    { id: "PR-0001", name: "두 번째", updatedAt: stamp },
  ];
  seed("prospects", items, "collection");
  const response = await call("GET", "/prospects");
  assert.equal(response.status, 200);
  assert.deepEqual(response.body.items, items);
  DB.sqlite.prepare("DELETE FROM store_state WHERE name='prospects'").run();
  assert.equal((await call("GET", "/prospects")).status, 500);
});

test("company CRUD preserves IDs, rejects stale changes, and deletes associated news atomically", async () => {
  const { call, DB, seed } = fixture();
  const input = { name: "테스트 화주", category: "화주", ownerId: "US-04" };
  const created = await call("POST", "/companies", input);
  assert.equal(created.status, 201);
  assert.equal(created.body.id, "CO-0001");
  assert.equal(created.body.createdBy, "US-04");
  const saved = await call("PUT", `/companies/${created.body.id}`, {
    ...input,
    memo: "수정",
    updatedAt: created.body.updatedAt,
  });
  assert.equal(saved.status, 200);
  assert.equal(
    (
      await call("PUT", `/companies/${created.body.id}`, {
        ...input,
        updatedAt: created.body.updatedAt,
      })
    ).status,
    409,
  );
  seed(
    "company-news",
    [
      {
        id: created.body.id,
        articles: [],
        collectedAt: stamp,
        createdBy: "US-04",
        createdAt: stamp,
        updatedAt: stamp,
      },
    ],
    "collection",
  );
  assert.equal(
    (
      await call("DELETE", `/companies/${created.body.id}`, {
        updatedAt: saved.body.updatedAt,
      })
    ).status,
    200,
  );
  assert.equal(
    DB.sqlite.prepare("SELECT count(*) AS n FROM company_news").get()!.n,
    0,
  );
  assert.equal(
    (await call("GET", `/companies/${created.body.id}`)).status,
    404,
  );
  assert.equal(
    DB.sqlite
      .prepare(
        "SELECT count(*) AS n FROM change_backups WHERE name='companies'",
      )
      .get()!.n,
    2,
  );
});

test("multi-collection errors and SQL checkpoint conflicts roll back records, sequence and backups", async () => {
  const { env, DB } = fixture();
  const items = new worker.Collection("companies", "CP");
  await worker.withRuntime(env, () =>
    items.transact((d: any) => d.insert({ name: "first" }, "US-04")),
  );
  const before = DB.sqlite.prepare("SELECT * FROM store_state").all();
  await assert.rejects(
    worker.withRuntime(env, () =>
      worker.atomic(async () => {
        await items.transact((d: any) => d.insert({ name: "lost" }, "US-04"));
        worker.stageSQL(DB.prepare("INSERT INTO commit_checks(ok) VALUES(0)"));
      }),
    ),
    (e: any) => e.status === 409,
  );
  assert.deepEqual(
    DB.sqlite.prepare("SELECT * FROM store_state").all(),
    before,
  );
  assert.equal(
    DB.sqlite.prepare("SELECT count(*) AS n FROM companies").get()!.n,
    1,
  );
  assert.equal(
    DB.sqlite.prepare("SELECT count(*) AS n FROM change_backups").get()!.n,
    0,
  );
});

test("independent concurrent requests produce one success and one 409 without lost updates", async () => {
  const { env, DB } = fixture();
  const collection = new worker.Collection("companies", "CP");
  let release!: () => void,
    entered = 0;
  const gate = new Promise<void>((r) => (release = r));
  const update = (name: string) =>
    worker.withRuntime(env, () =>
      worker.atomic(async () => {
        await collection.all();
        if (++entered === 2) release();
        await gate;
        return collection.transact((d: any) => d.insert({ name }, "US-04"));
      }),
    );
  const result = await Promise.allSettled([update("one"), update("two")]);
  assert.equal(result.filter((r) => r.status === "fulfilled").length, 1);
  assert.equal(
    (result.find((r) => r.status === "rejected") as PromiseRejectedResult)
      .reason.status,
    409,
  );
  assert.equal(
    DB.sqlite.prepare("SELECT count(*) AS n FROM companies").get()!.n,
    1,
  );
});

test("read dependencies block a write when a concurrent request disables its account", async () => {
  const { env, DB } = fixture();
  const collection = new worker.Collection("companies", "CP");
  const accounts = new worker.StoredDocument("auth-accounts", () => ({
    updatedAt: "",
    accounts: [],
  }));
  await assert.rejects(
    worker.withRuntime(env, () =>
      worker.atomic(async () => {
        await accounts.read();
        DB.sqlite
          .prepare(
            "UPDATE store_state SET revision=revision+1 WHERE name='auth-accounts'",
          )
          .run();
        await collection.transact((d: any) =>
          d.insert({ name: "blocked" }, "US-04"),
        );
      }),
    ),
    (e: any) => e.status === 409,
  );
  assert.equal(
    DB.sqlite.prepare("SELECT count(*) AS n FROM companies").get()!.n,
    0,
  );
});

test("admin account updates preserve linked user IDs and reject self-demotion/stale settings", async () => {
  const { call } = fixture();
  const accounts = (await call("GET", "/auth/accounts")).body.items;
  const member = accounts.find((a: any) => a.username === "member");
  const saved = await call("PUT", "/auth/accounts/AU-member", {
    ...member,
    name: "Changed",
    email: "changed@example.com",
  });
  assert.equal(saved.status, 200);
  assert.equal(saved.body.userId, "US-01");
  assert.equal(
    (await call("PUT", "/auth/accounts/AU-member", member)).status,
    409,
  );
  const admin = (await call("GET", "/auth/accounts")).body.items.find(
    (a: any) => a.username === "s-admin",
  );
  assert.equal(
    (await call("PUT", "/auth/accounts/AU-admin", { ...admin, role: "member" }))
      .status,
    400,
  );
  assert.equal(
    (await call("GET", "/backup/database")).body.documents["auth-accounts"]
      .accounts.length,
    2,
  );
});

test("기사 미리보기는 64KB 메타 정보를 읽고 큰 본문과 로컬 주소 접근을 중단함", async () => {
  const { call } = fixture();
  const original = globalThis.fetch;
  let cancelled = false,
    calls = 0;
  globalThis.fetch = async () => {
    calls++;
    return new Response(
      new ReadableStream({
        start(controller) {
          controller.enqueue(
            new TextEncoder().encode(
              '<meta property="og:title" content="기사 제목"><meta name="description" content="요약">' +
                "x".repeat(200_000),
            ),
          );
        },
        cancel() {
          cancelled = true;
        },
      }),
      { headers: { "content-type": "text/html;charset=utf-8" } },
    );
  };
  try {
    const response = await call("POST", "/news/preview", {
      link: "https://1.1.1.1/story",
    });
    assert.equal(response.status, 201);
    assert.equal(response.body.title, "기사 제목");
    assert.equal(response.body.summary, "요약");
    assert.equal(cancelled, true);
    assert.equal(
      (
        await call("POST", "/news/preview", {
          link: "http://127.0.0.1/private",
        })
      ).status,
      400,
    );
    assert.equal(calls, 1);
  } finally {
    globalThis.fetch = original;
  }
});

test("RSA Access token requires correct signature, issuer, audience and expiry", async () => {
  const { publicKey, privateKey } = generateKeyPairSync("rsa", {
    modulusLength: 2048,
  });
  const jwk = { ...publicKey.export({ format: "jwk" }), kid: "unit-key" };
  const original = globalThis.fetch;
  globalThis.fetch = async (_url, options) => {
    assert.equal(
      options?.redirect,
      "manual",
      "Workers에서 지원하는 리디렉션 방식이어야 함",
    );
    return Response.json({ keys: [jwk] });
  };
  const jwt = (changes = {}) => {
    const header = Buffer.from(
      JSON.stringify({ alg: "RS256", kid: "unit-key" }),
    ).toString("base64url");
    const payload = Buffer.from(
      JSON.stringify({
        iss: issuer,
        aud: [aud],
        email,
        exp: Date.now() / 1000 + 600,
        ...changes,
      }),
    ).toString("base64url");
    const body = `${header}.${payload}`;
    return `${body}.${sign("RSA-SHA256", Buffer.from(body), privateKey).toString("base64url")}`;
  };
  try {
    assert.equal(await worker.verifyAccessToken(jwt(), issuer, aud), email);
    for (const changes of [
      { iss: "https://evil.example" },
      { aud: ["other"] },
      { exp: 0 },
    ])
      await assert.rejects(
        worker.verifyAccessToken(jwt(changes), issuer, aud),
        (e: any) => e.status === 401,
      );
    const parts = jwt().split(".");
    parts[1] = Buffer.from(
      JSON.stringify({
        iss: issuer,
        aud: [aud],
        email: "attacker@example.com",
        exp: Date.now() / 1000 + 600,
      }),
    ).toString("base64url");
    await assert.rejects(
      worker.verifyAccessToken(parts.join("."), issuer, aud),
      (e: any) => e.status === 401,
    );
  } finally {
    globalThis.fetch = original;
  }
});

function article(id: number, title: string, important = false): NewsArticle {
  return {
    id: `a${id}`,
    title,
    link: `https://news.example.com/${id}`,
    summary: "내용",
    source: "news.example.com",
    publishedAt: `2026-10-${String(1 + (id % 28)).padStart(2, "0")}T00:00:00.000Z`,
    ...(important ? { important: true } : {}),
  };
}
test("checkpointed news SQL matches the existing merge/similarity/monthly algorithms and preserves deleted/important flags", async () => {
  const { call, seed, DB } = fixture();
  const ids = ["CP-0001", "CP-0002", "CP-0003"];
  seed(
    "companies",
    ids.map((id) => company(id)),
    "collection",
  );
  const previous = [
    [
      article(1, "중요 보관 뉴스", true),
      article(2, "이미 삭제한 기사"),
      article(3, "물류 플랫폼 새로운 배송 정책"),
    ],
    [article(4, "물류 플랫폼 새로운 배송 정책 발표"), article(5, "A")],
    [article(6, "B"), article(7, "경제 새로운 소식")],
  ];
  const fresh = [
    [
      article(1, "중요 보관 뉴스"),
      ...Array.from({ length: 80 }, (_, i) =>
        article(
          100 + i,
          [
            "물류 산업 확대",
            "신제품 출시 동향",
            "플랫폼 기업 주가",
            "해외 진출 발표",
            "배송 운영 개선",
            "국제 무역 전망",
          ][i % 6] + i,
        ),
      ),
    ],
    [
      article(2, "이미 삭제한 기사"),
      article(120, "물류 플랫폼 새로운 배송 정책"),
      article(121, "A"),
    ],
    [article(122, "B"), article(123, "경제 새로운 소식 공개")],
  ];
  const excluded = [
    [
      {
        title: "이미 삭제한 기사",
        link: "https://news.example.com/2",
        publishedAt: stamp,
      },
    ],
    [],
    [],
  ];
  seed(
    "company-news",
    ids.map((id, i) => ({
      id,
      articles: previous[i],
      excluded: excluded[i],
      collectedAt: stamp,
      createdBy: "US-04",
      createdAt: stamp,
      updatedAt: stamp,
    })),
    "collection",
  );
  const expected = dropSimilar(
    ids.map((id, i) => ({
      id,
      articles: mergeNews(previous[i], fresh[i], excluded[i]),
    })),
  ).map((g) => ({ ...g, articles: capMonthly(g.articles) }));
  const original = globalThis.fetch;
  globalThis.fetch = async (input) => {
    const name = new URL(String(input)).searchParams
      .get("query")!
      .replaceAll('"', "");
    const index = ids.indexOf(name);
    return Response.json({
      items: fresh[index].map((a) => ({
        title: a.title,
        originallink: a.link,
        description: a.summary,
        pubDate: new Date(a.publishedAt).toUTCString(),
      })),
    });
  };
  try {
    let current = await call("POST", "/news/collect", {
      from: "2026-10-01",
      to: "2026-10-30",
    });
    assert.equal(current.status, 201);
    let steps = 0;
    const countedPhases = new Set<string>();
    while (current.body.job.status === "running" && steps++ < 100) {
      current = await call(
        "POST",
        `/news/collect/${current.body.job.id}/step`,
        {},
      );
      assert.equal(current.status, 201, JSON.stringify(current.body));
      const progress = current.body.job.progress;
      if (progress) {
        const phase = current.body.job.phase;
        const column = phase === "within" ? "within_keep" : "kept";
        const actual = DB.sqlite
          .prepare(
            `SELECT count(*) AS total,sum(${column} IS NOT NULL) AS completed FROM news_candidates WHERE job_id=? ${phase === "similar" ? "AND within_keep=1" : ""}`,
          )
          .get(current.body.job.id)!;
        assert.equal(progress.total, actual.total);
        assert.equal(progress.completed, actual.completed);
        countedPhases.add(phase);
      }
    }
    assert.equal(current.body.job.status, "done");
    assert.deepEqual([...countedPhases], ["within", "similar"]);
    for (const group of expected) {
      const actual = JSON.parse(
        DB.sqlite
          .prepare("SELECT body FROM company_news WHERE id=?")
          .get(group.id)!.body as string,
      );
      assert.deepEqual(
        actual.articles.map((a: NewsArticle) => [
          a.link,
          a.title,
          !!a.important,
        ]),
        group.articles.map((a) => [a.link, a.title, !!a.important]),
      );
      assert.deepEqual(actual.excluded, excluded[ids.indexOf(group.id)]);
    }
    assert.equal(
      DB.sqlite.prepare("SELECT count(*) AS n FROM commit_checks").get()!.n,
      0,
    );
  } finally {
    globalThis.fetch = original;
  }
});

test("news edits during collection restart preparation and prevent deleted article resurrection", async () => {
  const { call, seed, DB } = fixture();
  seed("companies", [company("CP-0001")], "collection");
  const old = article(1, "다시 수집될 기사");
  seed(
    "company-news",
    [
      {
        id: "CP-0001",
        articles: [old],
        collectedAt: stamp,
        createdBy: "US-04",
        createdAt: stamp,
        updatedAt: stamp,
      },
    ],
    "collection",
  );
  const original = globalThis.fetch;
  globalThis.fetch = async () =>
    Response.json({
      items: [
        {
          title: old.title,
          originallink: old.link,
          pubDate: new Date(old.publishedAt).toUTCString(),
        },
      ],
    });
  try {
    let current = await call("POST", "/news/collect", {
      from: "2026-10-01",
      to: "2026-10-30",
    });
    let deleted = false;
    for (let i = 0; i < 100 && current.body.job.status === "running"; i++) {
      if (current.body.job.phase === "finalize" && !deleted) {
        assert.equal(
          (await call("DELETE", "/news/CP-0001/articles/a1")).status,
          200,
        );
        deleted = true;
      }
      current = await call(
        "POST",
        `/news/collect/${current.body.job.id}/step`,
        {},
      );
      assert.equal(current.status, 201, JSON.stringify(current.body));
    }
    assert.ok(deleted);
    assert.equal(current.body.job.status, "done");
    assert.equal(
      JSON.parse(
        DB.sqlite.prepare("SELECT body FROM company_news").get()!
          .body as string,
      ).articles.length,
      0,
    );
  } finally {
    globalThis.fetch = original;
  }
});
