import { assertPublic } from "./public-host.ts";
import { readArticle } from "../../server/src/news-article.ts";
import { httpLink } from "../../server/src/news.ts";
import { badRequest, text } from "../../server/src/http.ts";
import { HttpError } from "../../server/src/storage-errors.ts";
import { Router } from "./router.ts";

/** 무료 Worker에서 큰 기사 본문 전체를 정리하지 않고 앞부분 메타 정보만 읽음. */
async function preview(value: unknown) {
  const original = httpLink(text(value, "원문 주소", true, 1000));
  if (!original)
    throw badRequest("원문 주소는 http(s)로 시작하는 주소여야 합니다.");
  let url = original;
  for (let hop = 0; hop < 4; hop++) {
    await assertPublic(url);
    const response = await fetch(url, {
      redirect: "manual",
      headers: {
        accept: "text/html",
        "user-agent": "Mozilla/5.0 (Logibato CRM)",
      },
      signal: AbortSignal.timeout(10_000),
    });
    const location = response.headers.get("location");
    if (response.status >= 300 && response.status < 400 && location) {
      await response.body?.cancel();
      const next = httpLink(new URL(location, url).href);
      if (!next) throw badRequest("원문이 http(s)가 아닌 주소로 이동합니다.");
      url = next;
      continue;
    }
    if (!response.ok)
      throw new HttpError(
        502,
        "ARTICLE_UNAVAILABLE",
        "원문을 불러오지 못했습니다. 제목·요약을 직접 입력해주세요.",
      );
    const reader = response.body?.getReader();
    const buffer = new Uint8Array(65_536);
    let length = 0;
    if (reader)
      try {
        while (length < buffer.length) {
          const { done, value } = await reader.read();
          if (done) break;
          const chunk = value.subarray(0, buffer.length - length);
          buffer.set(chunk, length);
          length += chunk.length;
        }
      } finally {
        await reader.cancel();
        reader.releaseLock();
      }
    const bytes = buffer.subarray(0, length);
    const head = new TextDecoder("latin1").decode(bytes.subarray(0, 4096));
    const charset =
      /charset=["']?([\w-]+)/i.exec(
        response.headers.get("content-type") ?? "",
      )?.[1] ??
      /<meta[^>]+charset=["']?([\w-]+)/i.exec(head)?.[1] ??
      "utf-8";
    let html: string;
    try {
      html = new TextDecoder(charset).decode(bytes);
    } catch {
      html = new TextDecoder().decode(bytes);
    }
    return {
      link: original.href,
      source: original.hostname.replace(/^www\./, ""),
      ...readArticle(html),
    };
  }
  throw new HttpError(
    502,
    "ARTICLE_UNAVAILABLE",
    "원문 주소가 너무 여러 번 이동합니다. 제목·요약을 직접 입력해주세요.",
  );
}
export function registerArticlePreview(router: Router) {
  router.post("/api/news/preview", async (request) =>
    preview((await request.json<{ link?: unknown }>()).link),
  );
}
