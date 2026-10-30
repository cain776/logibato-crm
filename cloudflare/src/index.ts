import { registerCompanyRoutes } from "../../server/src/routes-companies.ts";
import { registerProspectRoutes } from "../../server/src/routes-prospects.ts";
import { registerPipelineRoutes } from "../../server/src/routes-pipelines.ts";
import { registerActivityRoutes } from "../../server/src/routes-activities.ts";
import { registerWeeklyRoutes } from "../../server/src/routes-weekly.ts";
import { registerQuoteRoutes } from "../../server/src/routes-quotes.ts";
import { registerTargetRoutes } from "../../server/src/routes-targets.ts";
import { registerNewsRoutes } from "../../server/src/news.ts";
import { registerNewsArticleRoutes } from "../../server/src/news-article.ts";
import { HttpError } from "../../server/src/storage-errors.ts";
import { withRuntime, type Env } from "./runtime.ts";
import { atomic } from "./store.ts";
import { authorize } from "./access.ts";
import { adminPath, registerAdminRoutes, csrfToken } from "./admin.ts";
import { Router } from "./router.ts";
import { registerNewsJobs } from "./news-jobs.ts";
import { registerArticlePreview } from "./article-preview.ts";
import { registerProspectList } from "./prospect-list.ts";

const router = new Router();
const business = router.business();
registerCompanyRoutes(business);
registerProspectRoutes(business);
registerPipelineRoutes(business);
registerActivityRoutes(business);
registerWeeklyRoutes(business);
registerQuoteRoutes(business);
registerTargetRoutes(business);
registerNewsRoutes(business);
registerNewsArticleRoutes(business);
registerAdminRoutes(router);
registerNewsJobs(router);
registerArticlePreview(router);
registerProspectList(router);
export default {
  async fetch(
    request: Request,
    env: Env,
    context: ExecutionContext,
  ): Promise<Response> {
    if (!new URL(request.url).pathname.startsWith("/api/"))
      return env.ASSETS.fetch(request);
    if (new URL(request.url).pathname === "/api/health")
      return Response.json({
        ok: true,
        storage: "d1",
        authentication: "cloudflare-access",
      });
    return withRuntime(env, async () => {
      try {
        return await atomic(async () => {
          const account = await authorize(request, context);
          if (
            adminPath(new URL(request.url).pathname) &&
            account.role !== "admin"
          )
            throw new HttpError(
              403,
              "FORBIDDEN",
              "관리자만 사용할 수 있습니다.",
            );
          return router.handle(request, account, csrfToken());
        });
      } catch (error) {
        const known = error instanceof HttpError;
        if (!known)
          console.error(
            "CRM 요청 실패:",
            new URL(request.url).pathname,
            (error as Error).message,
          );
        return Response.json(
          {
            code: known ? error.code : "INTERNAL",
            message: known
              ? error.message
              : "서버 처리 중 오류가 발생했습니다.",
          },
          {
            status: known ? error.status : 500,
            headers: {
              "cache-control": "no-store",
              "x-content-type-options": "nosniff",
            },
          },
        );
      }
    });
  },
};
