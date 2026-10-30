import { database } from "./d1.ts";
import { Router } from "./router.ts";

/** 원문이 큰 타겟 목록은 JSON 본문을 다시 파싱·복사·직렬화하지 않고 그대로 전달함. */
export function registerProspectList(router: Router) {
  router.get("/api/prospects", async (_request, response) => {
    const db = database();
    const [state, rows] = await db.batch<Record<string, unknown>>([
      db.prepare("SELECT kind FROM store_state WHERE name='prospects'"),
      db.prepare("SELECT body FROM prospects ORDER BY position"),
    ]);
    const meta = state.results[0];
    if ((!meta && rows.results.length) || (meta && meta.kind !== "collection"))
      throw new Error("prospects: 저장소 버전 또는 자료 종류가 올바르지 않음");
    const bodies = rows.results.map((row) => {
      if (typeof row.body !== "string")
        throw new Error("prospects: JSON 본문이 유실됨");
      return row.body;
    });
    response.writeHead(200, {
      "content-type": "application/json; charset=utf-8",
    });
    response.end(`{"items":[${bodies.join(",")}]}`);
  });
}
