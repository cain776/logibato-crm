import { targets } from './db.ts';
import { badRequest, text, type Request, type Router } from './http.ts';
import { HttpError } from './store.ts';

// 실적·예측 경로임(기획 13장). 분기 수주 건수 목표만 저장하며 실적·예측 집계는 화면이 파이프라인·견적·활동으로 계산함.

type Body = Record<string, unknown>;

export function registerTargetRoutes(router: Router) {
  router
    .get('/api/targets', async () => ({ items: await targets.all() }))
    // 처음 저장은 만들고, 이후 수정은 수정 기준이 같아야 함.
    .put('/api/targets/:quarter', async (request: Request) => {
      const quarter = request.params.quarter;
      if (!/^\d{4}-Q[1-4]$/.test(quarter))
        throw badRequest('분기 형식이 올바르지 않습니다. 예: 2026-Q4');
      const body = await request.json<Body>();
      const wonCount = body.wonCount;
      if (
        typeof wonCount !== 'number' ||
        !Number.isInteger(wonCount) ||
        wonCount < 0 ||
        wonCount > 9999
      )
        throw badRequest('수주 건수 목표는 0 이상 9999 이하의 정수로 입력해주세요.');
      const expectedUpdatedAt = text(body.updatedAt, '수정 기준', false);
      return targets.transact((draft) => {
        const current = draft.items.find((item) => item.quarter === quarter);
        if (current) return draft.update(current.id, { wonCount }, expectedUpdatedAt ?? '-');
        if (expectedUpdatedAt)
          throw new HttpError(
            409,
            'CONFLICT',
            '다른 사용자가 먼저 변경했습니다. 최신 내용을 다시 확인해주세요.',
          );
        return draft.insert({ quarter, wonCount }, request.user);
      });
    });
}
