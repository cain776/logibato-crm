import { readFile } from "node:fs/promises";
import path from "node:path";
import { parseEnv } from "node:util";
import { HttpError } from "#crm-store";
const envFile = path.resolve(
  import.meta.dirname,
  "..",
  "..",
  ".local",
  "naver-news.env",
);
export async function newsCredentials() {
  let file: Record<string, string | undefined> = {};
  try {
    file = parseEnv(await readFile(envFile, "utf8"));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
  }
  const id = process.env.CRM_NAVER_API_KEY_ID ?? file.CRM_NAVER_API_KEY_ID;
  const secret = process.env.CRM_NAVER_API_KEY ?? file.CRM_NAVER_API_KEY;
  if (!id || !secret)
    throw new HttpError(
      503,
      "NEWS_KEY_MISSING",
      "네이버 뉴스 API 키가 설정되지 않았습니다.",
    );
  return { id, secret };
}
