import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import { badRequest } from "./http.ts";
/** 내부망·로컬·Tailscale(100.64.0.0/10) 주소임. 서버가 사내 주소를 대신 불러오지 않게 함. */
export function privateAddress(address: string): boolean {
  const value = address.toLowerCase();
  if (value.startsWith("::ffff:")) return privateAddress(value.slice(7));
  if (value.includes(":"))
    return (
      value === "::" ||
      value === "::1" ||
      value.startsWith("fc") ||
      value.startsWith("fd") ||
      value.startsWith("fe80")
    );
  const [a, b] = value.split(".").map(Number);
  return (
    a === 0 ||
    a === 10 ||
    a === 127 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168)
  );
}

export async function assertPublic(url: URL) {
  const host = url.hostname.replace(/^\[|\]$/g, "");
  const addresses = isIP(host)
    ? [host]
    : (
        await lookup(host, { all: true }).catch(() => {
          throw badRequest(
            "원문 주소의 사이트를 찾지 못했습니다. 주소를 확인해주세요.",
          );
        })
      ).map((entry) => entry.address);
  if (!addresses.length || addresses.some(privateAddress))
    throw badRequest("내부망·로컬 주소는 불러올 수 없습니다.");
}
