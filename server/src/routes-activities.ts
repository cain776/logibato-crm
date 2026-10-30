import { today } from './dates.ts';
import { caseStatuses, type Case } from './domain.ts';
import { activities, cases, companies } from './db.ts';
import { badRequest, date, oneOf, text, type Request, type Router } from './http.ts';
import { HttpError } from '#crm-store';

// 활동·일정 경로임(v0.12 활동 기록, 저장 이름은 예전 안건 cases). 활동 등록·수정·삭제와 다음 할 일 완료·다음 연락일 옮기기,
// 주간 점검 대상 표시를 맡음. 주간 보고에서 가져온 기록(activities)은 routes-weekly.ts가 저장함.

type Body = Record<string, unknown>;

function assertCaseDates(startedAt?: string, nextActionAt?: string) {
  if (startedAt && nextActionAt && nextActionAt < startedAt)
    throw badRequest('종료일은 시작일보다 빠를 수 없습니다.');
}

/**
 * 활동 입력임(v0.12, 예전 안건). 종료하면 종료일(해결일)을 남기고 다시 열면 지움.
 * 등록 때 시작일·종료일(해결일)을 비우면 오늘로 둠. 수정 때 비우면 저장된 값을 지키도록 비워 두고 경로에서 채움.
 * 종료일은 시작일보다 빠를 수 없음. 다음 할 일은 하나이며 완료 여부(nextActionDone)는 할 일이 있을 때만 둠.
 */
function caseInput(
  body: Body,
  mode: 'create' | 'update' = 'create',
): Omit<Case, 'id' | 'createdAt' | 'updatedAt' | 'createdBy'> {
  const status = oneOf(body.status ?? 'open', caseStatuses, '상태', true)!;
  const fallback = mode === 'create' ? today() : undefined;
  const startedAt = date(body.startedAt, '시작일') ?? fallback;
  const nextActionAt = date(body.nextActionAt, '종료일');
  assertCaseDates(startedAt, nextActionAt);
  const nextAction = text(body.nextAction, '다음 할 일', false, 500);
  return {
    business: text(body.business, '사업', false, 50),
    service: text(body.service, '서비스', false, 100),
    companyId: text(body.companyId, '업체', true, 50)!,
    title: text(body.title, '제목', true, 200)!,
    content: text(body.content, '내용', false, 5000),
    type: text(body.type, '유형', false, 20),
    status,
    ownerId: text(body.ownerId, '담당자', true, 50)!,
    nextAction,
    nextContactAt: date(body.nextContactAt, '다음 연락일'),
    nextActionDone: (!!nextAction && body.nextActionDone === true) || undefined,
    startedAt,
    nextActionAt,
    resolvedAt: status === 'resolved' ? (date(body.resolvedAt, '해결일') ?? fallback) : undefined,
    weeklyCheck: body.weeklyCheck === true || undefined,
  };
}

async function assertCompany(id: string) {
  await companies.get(id).catch(() => {
    throw badRequest('선택한 업체를 찾을 수 없습니다.');
  });
}

/**
 * 활동 목록임. 사업·서비스·담당자는 저장된 원본 그대로 돌려줌(2026-10-26).
 * 보정 값을 내려주면 화면에서 저장할 때 원본을 덮어쓰므로, 줄 연결 보정은 화면(caseLine)에서만 함.
 */
async function caseList() {
  const [allCases, allCompanies] = await Promise.all([cases.all(), companies.all()]);
  const names = new Map(allCompanies.map((item) => [item.id, item.name]));
  return allCases.map((item) => ({ ...item, companyName: names.get(item.companyId) ?? '' }));
}

export function registerActivityRoutes(router: Router) {
  router
    .get('/api/cases', async () => ({ items: await caseList() }))
    .post('/api/cases', async (request: Request) => {
      const input = caseInput(await request.json<Body>());
      await assertCompany(input.companyId);
      return cases.transact((draft) => draft.insert(input, request.user));
    })
    .put('/api/cases/:id', async (request: Request) => {
      const body = await request.json<Body>();
      const input = caseInput(body, 'update');
      await assertCompany(input.companyId);
      const expectedUpdatedAt = text(body.updatedAt, '수정 기준', true)!;
      return cases.transact(async (draft) => {
        const current = draft.find(request.params.id, expectedUpdatedAt);
        // 시작일·종료일(해결일)을 보내지 않으면 저장된 날짜를 지킴(오늘로 덮지 않음).
        input.startedAt ??= current.startedAt;
        if (input.status === 'resolved') input.resolvedAt ??= current.resolvedAt ?? today();
        assertCaseDates(input.startedAt, input.nextActionAt);
        // 주간 보고 기록은 업체·활동을 함께 가리키므로, 기록이 붙은 활동은 다른 업체로 옮기지 않음.
        if (
          input.companyId !== current.companyId &&
          (await activities.all()).some((item) => item.caseId === current.id)
        )
          throw new HttpError(
            409,
            'IN_USE',
            '주간 보고에서 가져온 기록이 연결된 활동은 다른 업체로 옮길 수 없습니다.',
          );
        // 할 일이나 다음 연락일이 바뀌면 새 할 일로 보고 완료를 풂.
        if (
          current.nextAction !== input.nextAction ||
          current.nextContactAt !== input.nextContactAt
        )
          input.nextActionDone = undefined;
        return draft.update(current.id, input, expectedUpdatedAt);
      });
    })
    // 주간 보고 줄이 연결되지 않은(잘못 등록한) 활동만 지움. 먼저 변경된 활동은 다시 확인해야 함.
    .delete('/api/cases/:id', async (request: Request) => {
      const body = await request.json<Body>();
      const expectedUpdatedAt = text(body.updatedAt, '수정 기준', true)!;
      return cases.transact(async (draft) => {
        const current = draft.find(request.params.id, expectedUpdatedAt);
        const allActivities = await activities.all();
        if (allActivities.some((item) => item.caseId === current.id))
          throw new HttpError(
            409,
            'IN_USE',
            '주간 보고에서 가져온 기록이 연결된 활동은 삭제할 수 없습니다. 상태를 종료로 바꿔 관리해주세요.',
          );
        return draft.remove(current.id);
      });
    })
    // 다음 할 일 완료만 켜고 끔(대시보드 후속 연락 체크). 할 일이 없으면 400, 먼저 바뀐 활동은 409로 거절함.
    .put('/api/cases/:id/next-action', async (request: Request) => {
      const body = await request.json<Body>();
      const expectedUpdatedAt = text(body.updatedAt, '수정 기준', true)!;
      return cases.transact((draft) => {
        const current = draft.find(request.params.id, expectedUpdatedAt);
        if (!current.nextAction) throw badRequest('다음 할 일이 없는 활동입니다.');
        const patch: Partial<Case> = {};
        if (typeof body.done === 'boolean') patch.nextActionDone = body.done || undefined;
        // 후속 일정 달력에서 카드를 끌면 다음 연락일만 옮김. 완료 여부는 그대로 둠.
        if ('nextContactAt' in body) patch.nextContactAt = date(body.nextContactAt, '다음 연락일');
        if (!Object.keys(patch).length)
          throw badRequest('바꿀 값(완료 또는 다음 연락일)이 없습니다.');
        return draft.update(current.id, patch, expectedUpdatedAt);
      });
    })
    // 주간 점검 대상만 켜고 끔. 다른 값을 함께 보내지 않아도 되며 먼저 바뀐 활동은 409로 거절함.
    .put('/api/cases/:id/weekly-check', async (request: Request) => {
      const body = await request.json<Body>();
      return cases.transact((draft) =>
        draft.update(
          request.params.id,
          { weeklyCheck: body.weeklyCheck === true || undefined },
          text(body.updatedAt, '수정 기준', true),
        ),
      );
    });
}
