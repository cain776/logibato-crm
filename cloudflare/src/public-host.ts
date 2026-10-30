import { isIP } from "node:net";
import { privateAddress } from "../../server/src/public-host.ts";
import { badRequest } from "../../server/src/http.ts";
export async function assertPublic(url: URL) {
  const host = url.hostname.replace(/^\[|\]$/g, "");
  if (
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host.endsWith(".local") ||
    url.username ||
    url.password
  )
    throw badRequest("내부망·로컬 주소는 불러올 수 없습니다.");
  let addresses: string[];
  if (isIP(host)) addresses = [host];
  else {
    const responses = await Promise.all(
      ["A", "AAAA"].map(async (type) => {
        const response = await fetch(
          `https://cloudflare-dns.com/dns-query?${new URLSearchParams({ name: host, type })}`,
          {
            headers: { accept: "application/dns-json" },
            redirect: "manual",
            signal: AbortSignal.timeout(5000),
          },
        );
        if (!response.ok)
          throw badRequest("원문 사이트의 주소를 확인하지 못했습니다.");
        const body = (await response.json()) as {
          Answer?: { type: number; data: string }[];
        };
        return (body.Answer ?? [])
          .filter((item) => item.type === 1 || item.type === 28)
          .map((item) => item.data);
      }),
    );
    addresses = responses.flat();
  }
  if (!addresses.length || addresses.some(privateAddress))
    throw badRequest("내부망·로컬 주소는 불러올 수 없습니다.");
}
