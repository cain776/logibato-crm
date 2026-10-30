import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { createServer } from "node:http";
import path from "node:path";
import { authorizeRequest } from "./auth-session.ts";
import { Router, sendJson } from "./http.ts";
import { runMigrations } from "./migrate.ts";
import { registerNewsArticleRoutes } from "./news-article.ts";
import { registerNewsRoutes } from "./news.ts";
import { registerActivityRoutes } from "./routes-activities.ts";
import { registerAdminRoutes } from "./routes-admin.ts";
import { registerCompanyRoutes } from "./routes-companies.ts";
import { registerProspectRoutes } from "./routes-prospects.ts";
import { registerPipelineRoutes } from "./routes-pipelines.ts";
import { registerTargetRoutes } from "./routes-targets.ts";
import { registerWeeklyRoutes } from "./routes-weekly.ts";
import { registerQuoteRoutes } from "./routes-quotes.ts";
import { registerAuthRoutes } from "./routes-auth.ts";
import { dataRoot } from "./store.ts";
import { startDatabaseBackups } from "./storage-backup.ts";

const port = Number(process.env.CRM_API_PORT ?? 5187);
const host = process.env.CRM_API_HOST ?? "127.0.0.1";
const distRoot = path.resolve(
  import.meta.dirname,
  "..",
  "..",
  "frontend",
  "dist",
);
const mimeTypes: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".woff2": "font/woff2",
  ".ttf": "font/ttf",
  ".ico": "image/x-icon",
  ".webp": "image/webp",
};

const router = new Router(authorizeRequest);
registerAuthRoutes(router);
// 메뉴(도메인)별 경로임. 업체 정보 · 파이프라인 · 활동·일정 · 업체 점검 · 견적·계약 · 실적·예측 · 업체 뉴스 · 설정 순서임.
registerCompanyRoutes(router);
registerProspectRoutes(router);
registerPipelineRoutes(router);
registerActivityRoutes(router);
registerWeeklyRoutes(router);
registerQuoteRoutes(router);
registerTargetRoutes(router);
registerNewsRoutes(router);
registerNewsArticleRoutes(router);
registerAdminRoutes(router);

/** 빌드한 프런트가 있으면 같은 포트에서 제공함. 개발 중에는 Vite(5177)가 /api를 이 서버로 넘김. */
async function serveFrontend(
  url: string,
  response: import("node:http").ServerResponse,
) {
  const pathname = decodeURIComponent(
    new URL(url, "http://localhost").pathname,
  );
  let file = path.join(distRoot, pathname);
  if (!file.startsWith(distRoot)) return false;
  const info = await stat(file).catch(() => undefined);
  if (!info?.isFile()) file = path.join(distRoot, "index.html");
  const index = await stat(file).catch(() => undefined);
  if (!index?.isFile()) return false;
  response.writeHead(200, {
    "content-type": mimeTypes[path.extname(file)] ?? "application/octet-stream",
  });
  createReadStream(file).pipe(response);
  return true;
}

const server = createServer(async (request, response) => {
  const url = request.url ?? "/";
  response.setHeader("x-content-type-options", "nosniff");
  if (url.startsWith("/api/")) response.setHeader("cache-control", "no-store");
  if (await router.handle(request, response)) return;
  if (url.startsWith("/api/"))
    return sendJson(response, 404, {
      code: "NOT_FOUND",
      message: "없는 API 경로입니다.",
    });
  if (request.method === "GET" && (await serveFrontend(url, response))) return;
  sendJson(response, 404, {
    code: "NOT_FOUND",
    message: "프런트 빌드가 없습니다. 개발 서버(5177)를 사용해주세요.",
  });
});

// SQLite 초기화·JSON 이관·전체 백업 실패는 기동 전에 알림. 빈 자료로 대신 실행하지 않음.
await startDatabaseBackups();
// 이전 업무 칸의 형식 변경 실패는 로그에 남김.
await runMigrations().catch((failure) =>
  console.error("저장 자료 형식 변환 실패:", failure),
);

server.listen(port, host, () => {
  console.log(`Logibato CRM API http://${host}:${port} (data: ${dataRoot})`);
});
