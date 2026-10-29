import { companies, prospects, settings } from "./db.ts";
import { badRequest, oneOf, text, type Router } from "./http.ts";
import { prospectStatuses } from "./prospect-model.ts";
import { convertProspect, prospectInput } from "./prospects.ts";
import { HttpError } from "./store.ts";

export function registerProspectRoutes(router: Router) {
  router
    .get("/api/prospects", async () => ({ items: await prospects.all() }))
    .post("/api/prospects", async (request) => {
      const input = prospectInput(
        await request.json<Record<string, unknown>>(),
      );
      if (
        input.ownerId &&
        !(await settings.read()).users.some(
          (row) => row.id === input.ownerId && row.active,
        )
      )
        throw badRequest("사용 중인 담당자를 선택해주세요.");
      return prospects.transact((draft) => {
        if (
          draft.items.some((row) =>
            row.identityKeys.some((key) => input.identityKeys.includes(key)),
          )
        )
          throw new HttpError(
            409,
            "DUPLICATE",
            "같은 법인의 타겟 업체가 이미 있습니다. 브랜드를 기존 업체에 추가해주세요.",
          );
        return draft.insert(input, request.user);
      });
    })
    .put("/api/prospects/:id", async (request) => {
      const body = await request.json<Record<string, unknown>>();
      const updatedAt = text(body.updatedAt, "수정 기준", true)!;
      const input = prospectInput(body);
      const status = oneOf(body.status, prospectStatuses, "컨택 상태", true)!;
      if (
        input.ownerId &&
        !(await settings.read()).users.some(
          (row) => row.id === input.ownerId && row.active,
        )
      )
        throw badRequest("사용 중인 담당자를 선택해주세요.");
      return prospects.transact((draft) => {
        const current = draft.find(request.params.id, updatedAt);
        if (current.status === "converted" || status === "converted")
          throw new HttpError(
            409,
            "CONVERTED",
            "이관 완료 상태는 관리 업체 이관 버튼으로만 변경할 수 있습니다.",
          );
        if (
          draft.items.some(
            (row) =>
              row.id !== current.id &&
              row.identityKeys.some((key) => input.identityKeys.includes(key)),
          )
        )
          throw new HttpError(
            409,
            "DUPLICATE",
            "같은 법인의 타겟 업체가 이미 있습니다.",
          );
        return draft.update(
          current.id,
          {
            ...input,
            status,
            sources: current.sources,
            shops: current.shops,
            identityKeys: [
              ...new Set([...current.identityKeys, ...input.identityKeys]),
            ],
          },
          updatedAt,
        );
      });
    })
    .delete("/api/prospects/:id", async (request) => {
      const body = await request.json<Record<string, unknown>>();
      return prospects.transact(async (draft) => {
        const current = draft.find(
          request.params.id,
          text(body.updatedAt, "수정 기준", true)!,
        );
        if (
          current.status === "converted" ||
          (await companies.all()).some((row) =>
            row.prospectIds?.includes(current.id),
          )
        )
          throw new HttpError(
            409,
            "CONVERTED",
            "이관 기록이 있는 타겟 업체는 삭제할 수 없습니다.",
          );
        return draft.remove(current.id, current.updatedAt);
      });
    })
    .post("/api/prospects/:id/convert", async (request) =>
      convertProspect(
        request.params.id,
        await request.json<Record<string, unknown>>(),
        request.user,
      ),
    );
}
