import { currentRuntime } from "./runtime.ts";
import { storageConflict } from "../../server/src/storage-errors.ts";
import type { FileShape } from "../../server/src/store-draft.ts";

export const tables: Record<string, string> = {
  companies: "companies",
  prospects: "prospects",
  cases: "cases",
  activities: "activities",
  "weekly-reports": "weekly_reports",
  quotes: "quotes",
  targets: "targets",
  "company-news": "company_news",
};
const documents = new Set(["settings", "auth-accounts"]);
export type Stored = {
  name: string;
  kind: "collection" | "document";
  revision: number;
  value: unknown;
};
export type Pending = { before: Stored; changed: boolean; value?: unknown };
export function database() {
  return currentRuntime().env.DB;
}
export function table(name: string) {
  if (!Object.hasOwn(tables, name))
    throw new Error(`알 수 없는 컬렉션: ${name}`);
  return tables[name];
}
export async function readStored(
  name: string,
  kind: Stored["kind"],
): Promise<Stored> {
  if (kind === "document" && !documents.has(name))
    throw new Error(`알 수 없는 문서: ${name}`);
  const db = database();
  const [stateResult, bodyResult] = await db.batch<Record<string, unknown>>([
    db.prepare("SELECT * FROM store_state WHERE name=?").bind(name),
    kind === "document"
      ? db.prepare("SELECT body FROM documents WHERE name=?").bind(name)
      : db.prepare(`SELECT body FROM ${table(name)} ORDER BY position`),
  ]);
  const state = stateResult.results[0];
  if (!state) {
    if (bodyResult.results.length)
      throw new Error(`${name}: 저장소 버전이 유실됨`);
    return { name, kind, revision: 0, value: undefined };
  }
  if (state.kind !== kind) throw new Error(`${name}: 저장 자료 종류가 다름`);
  if (kind === "document") {
    if (bodyResult.results.length !== 1)
      throw new Error(`${name}: 문서가 유실됨`);
    return {
      name,
      kind,
      revision: Number(state.revision),
      value: JSON.parse(String(bodyResult.results[0].body)),
    };
  }
  return {
    name,
    kind,
    revision: Number(state.revision),
    value: {
      collection: name,
      version: 1,
      nextSeq: Number(state.next_seq),
      updatedAt: String(state.updated_at),
      items: bodyResult.results.map((row) => JSON.parse(String(row.body))),
    },
  };
}

/** D1 batch의 단일 트랜잭션 안에서 읽은 버전 전부를 먼저 검사함. 충돌 시 변경·백업 모두 롤백함. */
export async function commitStored(
  pending: Pending[],
  extra: D1PreparedStatement[] = [],
  checks: D1PreparedStatement[] = [],
) {
  if (!pending.some((entry) => entry.changed) && !extra.length) return;
  const db = database();
  const statements: D1PreparedStatement[] = [];
  statements.push(...checks);
  if (pending.length)
    statements.push(
      db
        .prepare(
          `INSERT INTO commit_checks(ok) VALUES ${pending.map(() => "(COALESCE((SELECT revision FROM store_state WHERE name=?),0)=?)").join(",")}`,
        )
        .bind(
          ...pending.flatMap(({ before }) => [before.name, before.revision]),
        ),
    );
  statements.push(db.prepare("DELETE FROM commit_checks"));
  for (const { before, value, changed } of pending) {
    if (!changed) continue;
    const next = value as FileShape<{ id: string }>;
    if (before.revision) {
      statements.push(
        db
          .prepare("INSERT INTO change_backups(name,stamp,body) VALUES(?,?,?)")
          .bind(
            before.name,
            new Date()
              .toISOString()
              .replace(/[-:]/g, "")
              .replace("T", "-")
              .slice(0, 15),
            JSON.stringify(before.value),
          ),
      );
      statements.push(
        db
          .prepare(
            "DELETE FROM change_backups WHERE name=? AND id NOT IN (SELECT id FROM change_backups WHERE name=? ORDER BY id DESC LIMIT 50)",
          )
          .bind(before.name, before.name),
      );
    }
    statements.push(
      db
        .prepare(
          "INSERT INTO store_state(name,kind,revision,next_seq,updated_at) VALUES(?,?,?,?,?) ON CONFLICT(name) DO UPDATE SET revision=excluded.revision,next_seq=excluded.next_seq,updated_at=excluded.updated_at",
        )
        .bind(
          before.name,
          before.kind,
          before.revision + 1,
          before.kind === "collection" ? next.nextSeq : null,
          next.updatedAt,
        ),
    );
    if (before.kind === "document") {
      statements.push(
        db
          .prepare(
            "INSERT INTO documents(name,body) VALUES(?,?) ON CONFLICT(name) DO UPDATE SET body=excluded.body",
          )
          .bind(before.name, JSON.stringify(value)),
      );
      continue;
    }
    const name = table(before.name);
    const previous = new Map(
      (
        (before.value as FileShape<{ id: string }> | undefined)?.items ?? []
      ).map((item, position) => [
        item.id,
        { body: JSON.stringify(item), position },
      ]),
    );
    const ids = new Set<string>();
    const upserts: (string | number)[][] = [];
    for (const [position, item] of next.items.entries()) {
      if (ids.has(item.id))
        throw new Error(`${before.name}: 중복 ID ${item.id}`);
      ids.add(item.id);
      const body = JSON.stringify(item);
      const old = previous.get(item.id);
      if (!old || old.body !== body || old.position !== position)
        upserts.push([item.id, body, position]);
    }
    // 무료 D1의 요청당 쿼리 수와 문장당 바인딩 수를 함께 지킴.
    for (let offset = 0; offset < upserts.length; offset += 30) {
      const rows = upserts.slice(offset, offset + 30);
      statements.push(
        db
          .prepare(
            `INSERT INTO ${name}(id,body,position) VALUES ${rows.map(() => "(?,?,?)").join(",")} ON CONFLICT(id) DO UPDATE SET body=excluded.body,position=excluded.position`,
          )
          .bind(...rows.flat()),
      );
    }
    const removed = [...previous.keys()].filter((id) => !ids.has(id));
    for (let offset = 0; offset < removed.length; offset += 90) {
      const rows = removed.slice(offset, offset + 90);
      statements.push(
        db
          .prepare(
            `DELETE FROM ${name} WHERE id IN (${rows.map(() => "?").join(",")})`,
          )
          .bind(...rows),
      );
    }
  }
  statements.push(...extra);
  try {
    await db.batch(statements);
  } catch (error) {
    const message =
      String((error as Error).message) +
      " " +
      String((error as Error).cause ?? "");
    if (message.includes("crm_revision_conflict")) throw storageConflict();
    if (message.includes("news_jobs.status")) throw storageConflict();
    throw error;
  }
}
