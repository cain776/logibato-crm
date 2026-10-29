import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { importProspects } from "./prospects.ts";

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const filename = process.argv[2];
  if (!filename)
    throw new Error(
      "가져올 JSON 파일 경로가 필요함. 서버를 멈춘 뒤 실행해야 함.",
    );
  const rows: unknown = JSON.parse(await readFile(filename, "utf8"));
  console.log(
    JSON.stringify(await importProspects(rows, "migration"), null, 2),
  );
}
