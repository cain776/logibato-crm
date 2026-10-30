import { backup, DatabaseSync } from "node:sqlite";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { resolve, join } from "node:path";
import { createHash } from "node:crypto";
import assert from "node:assert/strict";

const [source, output, ownerEmail, username = "s-admin"] =
  process.argv.slice(2);
if (!source || !output || !ownerEmail)
  throw new Error(
    "사용법: prepare-data.ts 원본.sqlite 출력폴더 관리자이메일 [기존계정]",
  );
const directory = resolve(output);
// 원본 DB는 읽기 전용으로 열고 SQLite 온라인 백업으로 WAL까지 일치하는 스냅샷을 만듦.
await mkdir(directory, { recursive: true });
const snapshot = join(directory, "source.sqlite");
const live = new DatabaseSync(resolve(source), { readOnly: true });
try {
  await backup(live, snapshot);
} finally {
  live.close();
}
const db = new DatabaseSync(snapshot, { readOnly: true });
const tables = [
  "store_state",
  "documents",
  "companies",
  "prospects",
  "cases",
  "activities",
  "weekly_reports",
  "quotes",
  "targets",
  "company_news",
  "change_backups",
];
const state: Record<string, Record<string, unknown>[]> = {};
function sanitize(value: any) {
  const accounts = value.accounts.map((a: any) => ({
    id: a.id,
    username: a.username,
    userId: a.userId,
    role: a.role,
    active: a.active,
    updatedAt: a.updatedAt,
    ...(a.username === username ? { email: ownerEmail.toLowerCase() } : {}),
  }));
  return { ...value, accounts };
}
try {
  assert.deepEqual(Object.values(db.prepare("PRAGMA integrity_check").get()!), [
    "ok",
  ]);
  assert.equal(db.prepare("PRAGMA foreign_key_check").all().length, 0);
  for (const table of tables) {
    const columns =
      table === "store_state"
        ? "name,kind,revision,next_seq,updated_at"
        : table === "documents"
          ? "name,body"
          : table === "change_backups"
            ? "id,name,stamp,body"
            : "id,body,position";
    const order =
      table === "store_state" || table === "documents"
        ? "name"
        : table === "change_backups"
          ? "id"
          : "position";
    state[table] = db
      .prepare(`SELECT ${columns} FROM ${table} ORDER BY ${order}`)
      .all();
  }
  const file = state.documents.find((row) => row.name === "auth-accounts");
  assert.ok(file, "기존 계정 문서가 없음");
  const accounts = JSON.parse(String(file.body));
  const owner = accounts.accounts.find((a: any) => a.username === username);
  assert.ok(
    owner?.active && owner.role === "admin",
    "연결할 사용 중인 관리자 계정이 없음",
  );
  file.body = JSON.stringify(sanitize(accounts));
  for (const row of state.change_backups)
    if (row.name === "auth-accounts")
      row.body = JSON.stringify(sanitize(JSON.parse(String(row.body))));
} finally {
  db.close();
}
const literal = (v: unknown) =>
  v === null
    ? "NULL"
    : typeof v === "number"
      ? String(v)
      : `'${String(v).replaceAll("'", "''")}'`;
const statements = [
  "INSERT INTO commit_checks(ok) SELECT count(*)=0 FROM store_state;",
  "DELETE FROM commit_checks;",
];
for (const table of tables)
  for (const row of state[table])
    statements.push(
      `INSERT INTO ${table}(${Object.keys(row).join(",")}) VALUES(${Object.values(row).map(literal).join(",")});`,
    );
const sql = statements.join("\n") + "\n";
if (statements.some((statement) => Buffer.byteLength(statement) > 95_000))
  throw new Error("D1 단일 문장 제한에 가까운 자료가 있음. 분할 이관이 필요함");
const counts = Object.fromEntries(
  tables.map((table) => [table, state[table].length]),
);
const manifest = {
  createdAt: new Date().toISOString(),
  sourceSnapshot: snapshot,
  sourceSha256: createHash("sha256")
    .update(await readFile(snapshot))
    .digest("hex"),
  counts,
  articles: state.company_news.reduce(
    (sum, row) => sum + JSON.parse(String(row.body)).articles.length,
    0,
  ),
  administrator: username,
  credentialTransform: "비밀번호 salt/hash 제거, 승인된 관리자 이메일 연결",
  sqlBytes: Buffer.byteLength(sql),
};
await writeFile(join(directory, "import.sql"), sql, { mode: 0o600 });
await writeFile(join(directory, "expected.json"), JSON.stringify(state), {
  mode: 0o600,
});
await writeFile(
  join(directory, "manifest.json"),
  JSON.stringify(manifest, null, 2) + "\n",
);
console.log(JSON.stringify(manifest, null, 2));
