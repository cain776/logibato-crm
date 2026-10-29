import type { Base } from "./domain.ts";

export const prospectStatuses = [
  "pending",
  "contacting",
  "hold",
  "converted",
] as const;
export type ProspectStatus = (typeof prospectStatuses)[number];
export type ProspectSource = {
  file: string;
  sheet: string;
  row: number;
  values: Record<string, string>;
};
export const prospectTextFields = [
  "legalName",
  "shopName",
  "shopUrl",
  "sellerInfoUrl",
  "category",
  "country",
  "address",
  "email",
  "emailType",
  "phone",
  "contactName",
  "shippingOrigin",
  "carrier",
  "carrierGroup",
  "lastMile",
  "dashCarrier",
  "seaShipping",
  "operatingType",
  "shopGrade",
  "rankingSources",
  "productUrl",
  "insight",
] as const;
export type ProspectDetails = Partial<
  Record<(typeof prospectTextFields)[number], string>
>;
export type ProspectShop = ProspectDetails & {
  name: string;
  aliases: string[];
  followers?: number;
  satisfaction?: number;
  productCount?: number;
  rankingCount?: number;
};
export type Prospect = Base &
  ProspectDetails & {
    name: string;
    aliases: string[];
    importKey: string;
    identityKeys: string[];
    shops: ProspectShop[];
    group: "primary" | "additional";
    priority?: "A" | "B" | "C";
    followers?: number;
    satisfaction?: number;
    productCount?: number;
    rankingCount?: number;
    status: ProspectStatus;
    ownerId?: string;
    memo?: string;
    sources: ProspectSource[];
    companyId?: string;
    contactedAt?: string;
    contactNote?: string;
  };
