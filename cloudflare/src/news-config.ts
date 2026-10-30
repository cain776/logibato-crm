import { currentRuntime } from "./runtime.ts";
import { HttpError } from "../../server/src/storage-errors.ts";
export async function newsCredentials() {
  const env = currentRuntime().env;
  const id = env.CRM_NAVER_API_KEY_ID;
  const secret = env.CRM_NAVER_API_KEY;
  if (!id || !secret)
    throw new HttpError(
      503,
      "NEWS_KEY_MISSING",
      "네이버 뉴스 API 키가 설정되지 않았습니다.",
    );
  return { id, secret };
}
