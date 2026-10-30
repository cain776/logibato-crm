import {
  activities,
  cases,
  companies,
  prospects,
  quotes,
  readSettings,
  settings,
  targets,
  weeklyReports,
} from "./db.ts";
import type { Router } from "./http.ts";
import { listBackups } from "#crm-store";
import { backupDatabase } from "./storage-backup.ts";
import { readFile } from "node:fs/promises";

// 설정·운영 경로임. 선택값 조회, 백업 목록, 전체 업무 내보내기(관리자), 상태 확인을 맡음. 계정은 routes-auth.ts임.

export function registerAdminRoutes(router: Router) {
  router
    .get("/api/settings", readSettings)
    .get("/api/backups", async () => ({ items: await listBackups() }))
    .get("/api/backup/database", async (_request, response) => {
      const filename = await backupDatabase();
      const body = await readFile(filename);
      response.writeHead(200, {
        "content-type": "application/vnd.sqlite3",
        "content-disposition": `attachment; filename="logibato-crm-${new Date().toISOString().slice(0, 10)}.sqlite"`,
        "cache-control": "no-store",
      });
      response.end(body);
    })
    .get("/api/export", async (_request, response) => {
      const [a, b, c, e, f, g, h, p] = await Promise.all([
        companies.all(),
        cases.all(),
        activities.all(),
        weeklyReports.all(),
        settings.read(),
        quotes.all(),
        targets.all(),
        prospects.all(),
      ]);
      const body = JSON.stringify(
        {
          exportedAt: new Date().toISOString(),
          companies: a,
          cases: b,
          activities: c,
          quotes: g,
          targets: h,
          prospects: p,
          weeklyReports: e,
          settings: f,
        },
        null,
        2,
      );
      response.writeHead(200, {
        "content-type": "application/json; charset=utf-8",
        "content-disposition": `attachment; filename="logibato-crm-${new Date().toISOString().slice(0, 10)}.json"`,
      });
      response.end(body);
    })
    .get("/api/health", () => ({ ok: true }));
}
