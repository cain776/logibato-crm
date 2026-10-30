import { readFile } from "node:fs/promises";
import { parseEnv } from "node:util";
import { execFileSync } from "node:child_process";
import { resolve } from "node:path";
import { cli } from "./cloudflare-api.ts";

const file = process.argv[2];
if (!file) throw new Error("네이버 키 파일 경로가 필요함");
const parsed = parseEnv(await readFile(resolve(file), "utf8"));
const names = ["CRM_NAVER_API_KEY_ID", "CRM_NAVER_API_KEY"];
if (names.some((name) => !parsed[name]))
  throw new Error("네이버 키 파일의 필수 항목이 없음");
const input = JSON.stringify(
  Object.fromEntries(names.map((name) => [name, parsed[name]])),
);
try {
  execFileSync(process.execPath, [cli, "secret", "bulk"], {
    cwd: resolve(import.meta.dirname, ".."),
    input,
    encoding: "utf8",
    windowsHide: true,
    stdio: ["pipe", "pipe", "pipe"],
    env: { ...process.env, CLOUDFLARE_SEND_METRICS: "false" },
  });
} catch {
  throw new Error("뉴스 키 업로드 실패. 비밀 값은 출력하지 않음");
}
console.log(
  "네이버 키 2개를 Worker Secrets로 저장함. 키 값은 출력·파일 저장하지 않음",
);
