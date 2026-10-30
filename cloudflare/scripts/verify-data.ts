import { readFile, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { query } from "./cloudflare-api.ts";

const directory = resolve(process.argv[2] ?? "");
const expected = JSON.parse(
  await readFile(join(directory, "expected.json"), "utf8"),
) as Record<string, Record<string, unknown>[]>;
const counts: Record<string, number> = {};
for (const [table, rows] of Object.entries(expected)) {
  if (!/^[a-z_]+$/.test(table))
    throw new Error("검증 테이블 이름이 올바르지 않음");
  const columns = rows.length
    ? Object.keys(rows[0]).join(",")
    : table === "documents"
      ? "name,body"
      : table === "store_state"
        ? "name,kind,revision,next_seq,updated_at"
        : table === "change_backups"
          ? "id,name,stamp,body"
          : "id,body,position";
  const order = ["documents", "store_state"].includes(table)
    ? "name"
    : table === "change_backups"
      ? "id"
      : "position";
  const actual = await query(
    `SELECT ${columns} FROM ${table} ORDER BY ${order}`,
  );
  // JSON 본문은 의미 단위로 비교하고 D1의 열 순서는 무시함. 개인 자료를 오류 출력에 포함하지 않음.
  const normalize = (list: Record<string, unknown>[]) =>
    list.map((row) =>
      Object.fromEntries(
        Object.entries(row).map(([key, value]) => [
          key,
          key === "body" ? JSON.parse(String(value)) : value,
        ]),
      ),
    );
  if (!isDeepStrictEqual(normalize(actual), normalize(rows)))
    throw new Error(`D1 이관 불일치: ${table}`);
  counts[table] = actual.length;
}
const report = {
  verifiedAt: new Date().toISOString(),
  result: "모든 원문·ID·순서·수정일·다음 번호 일치",
  counts,
};
await writeFile(
  join(directory, "verification.json"),
  JSON.stringify(report, null, 2) + "\n",
);
console.log(JSON.stringify(report, null, 2));
