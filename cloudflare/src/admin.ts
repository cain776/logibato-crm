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
} from "../../server/src/db.ts";
import { currentRuntime } from "./runtime.ts";
import { listAccounts, saveAccount } from "./accounts.ts";
import { listBackups } from "./store.ts";
import { readStored, tables } from "./d1.ts";
import { Router } from "./router.ts";

export function registerAdminRoutes(router: Router) {
  router
    .get("/api/settings", readSettings)
    .get("/api/auth/entry", (_request, response) => {
      // 외부 입력을 이동 주소로 사용하지 않음. 인증을 통과한 계정만 CRM으로 돌아감.
      response.writeHead(302, { location: "/" });
      response.end();
    })
    .get("/api/auth/reauth", (_request, response) => {
      response.writeHead(200, { "content-type": "text/html; charset=utf-8" });
      response.end(
        '<!doctype html><meta charset="utf-8"><title>로그인 완료</title><p>로그인을 갱신했습니다. 원래 CRM 창으로 돌아가주세요.</p><script>window.opener?.postMessage("crm-access-refreshed",location.origin);window.close();</script>',
      );
    })
    .get("/api/auth/session", (request) => ({
      user: request.account,
      csrfToken: request.csrfToken,
      setupRequired: false,
      authMode: "cloudflare-access",
    }))
    .post("/api/auth/logout", () => ({
      ok: true,
      redirectTo: "/cdn-cgi/access/logout",
    }))
    .get("/api/auth/accounts", async () => ({ items: await listAccounts() }))
    .post("/api/auth/accounts", async (request) =>
      saveAccount(undefined, await request.json(), request.account!),
    )
    .put("/api/auth/accounts/:id", async (request) =>
      saveAccount(request.params.id, await request.json(), request.account!),
    )
    .get("/api/backups", async () => ({ items: await listBackups() }))
    .get("/api/export", async (_request, response) => {
      const [a, b, c, d, e, f, g, h] = await Promise.all([
        companies.all(),
        cases.all(),
        activities.all(),
        weeklyReports.all(),
        settings.read(),
        quotes.all(),
        targets.all(),
        prospects.all(),
      ]);
      response.writeHead(200, {
        "content-type": "application/json; charset=utf-8",
        "content-disposition": `attachment; filename="logibato-crm-${new Date().toISOString().slice(0, 10)}.json"`,
      });
      response.end(
        JSON.stringify(
          {
            exportedAt: new Date().toISOString(),
            companies: a,
            cases: b,
            activities: c,
            weeklyReports: d,
            settings: e,
            quotes: f,
            targets: g,
            prospects: h,
          },
          null,
          2,
        ),
      );
    })
    .get("/api/backup/database", async (_request, response) => {
      const names = [...Object.keys(tables), "settings", "auth-accounts"];
      const values = await Promise.all(
        names.map(async (name) => [
          name,
          (
            await readStored(
              name,
              Object.hasOwn(tables, name) ? "collection" : "document",
            )
          ).value,
        ]),
      );
      response.writeHead(200, {
        "content-type": "application/json; charset=utf-8",
        "content-disposition": `attachment; filename="logibato-crm-full-${new Date().toISOString().slice(0, 10)}.json"`,
      });
      response.end(
        JSON.stringify(
          {
            format: "logibato-crm-d1",
            version: 1,
            exportedAt: new Date().toISOString(),
            documents: Object.fromEntries(values),
          },
          null,
          2,
        ),
      );
    });
}
export function adminPath(path: string) {
  return (
    path === "/api/auth/accounts" ||
    path.startsWith("/api/auth/accounts/") ||
    path === "/api/export" ||
    path === "/api/backups" ||
    path === "/api/backup/database"
  );
}
export const csrfToken = () => currentRuntime().identity!.csrfToken;
