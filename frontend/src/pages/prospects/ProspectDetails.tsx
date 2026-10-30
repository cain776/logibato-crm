import { ownerName, type Settings } from '../../entities/crm/model';
import {
  prospectFields,
  prospectGroupLabels,
  prospectStatusLabels,
  type Prospect,
} from '../../entities/crm/prospects';
import { PanelSection, ProfileFields } from '../../shared/panel/SidePanel';
import type { ProspectShop } from './prospect-views';

function ShopFields({ shop }: { shop: ProspectShop }) {
  return (
    <>
      <ProfileFields
        columns={2}
        items={[
          ['브랜드', shop.name],
          ['다른 브랜드 표기', shop.aliases.join(' · ')],
          ['샵명', shop.shopName],
          ['판매사 원문', shop.legalName],
          ['이메일', shop.email, 'multiline'],
          ['이메일 유형', shop.emailType],
          ['연락처', shop.phone],
          ['담당자명', shop.contactName],
          ['주소', shop.address, 'multiline'],
          ['국제배송사', shop.carrier],
          ['배송사 그룹', shop.carrierGroup],
          ['발송국', shop.shippingOrigin],
          ['일본 라스트마일', shop.lastMile],
          ['韓ダッシュ 배송사', shop.dashCarrier],
          ['해상', shop.seaShipping],
          ['팔로워', shop.followers?.toLocaleString('ko-KR')],
          ['등록 상품', shop.productCount?.toLocaleString('ko-KR')],
          [
            '만족도',
            shop.satisfaction === undefined ? '' : `${Math.round(shop.satisfaction * 100)}%`,
          ],
          ['영업 인사이트', shop.insight, 'multiline'],
        ]}
      />
      {shop.shopUrl && (
        <a href={shop.shopUrl} target="_blank" rel="noopener noreferrer">
          샵 열기 ↗
        </a>
      )}
    </>
  );
}

/** shopIndex는 브랜드별 보기에서 고른 샵이며 법인 상세 맨 위에 먼저 보임. */
export function ProspectDetails({
  item,
  settings,
  shopIndex,
}: {
  item: Prospect;
  settings?: Settings;
  shopIndex?: number;
}) {
  const focus = shopIndex === undefined ? undefined : item.shops?.[shopIndex];
  const fields = (keys: readonly string[]) =>
    prospectFields
      .filter(([key]) => keys.includes(key))
      .map(([key, label]) => [label, item[key]] as const);
  return (
    <>
      {focus && (
        <PanelSection title={`선택한 브랜드 · ${focus.name}`}>
          <div className="crm-prospect-focus">
            <ShopFields shop={focus} />
          </div>
        </PanelSection>
      )}
      <PanelSection title="타겟 정보">
        <ProfileFields
          columns={2}
          items={[
            ['법인·업체명', item.name, 'wide'],
            ['브랜드', item.aliases.join(' · '), 'multiline'],
            ['대상 구분', prospectGroupLabels[item.group]],
            ['우선순위', item.priority],
            ['컨택 상태', prospectStatusLabels[item.status]],
            ['내부 담당자', ownerName(settings, item.ownerId)],
            ...fields([
              'legalName',
              'shopName',
              'category',
              'country',
              'operatingType',
              'shopGrade',
            ]),
            ['샵 팔로워 합계', item.followers?.toLocaleString('ko-KR')],
            ['등록 상품 합계', item.productCount?.toLocaleString('ko-KR')],
            [
              '만족도',
              item.satisfaction === undefined ? '' : `${Math.round(item.satisfaction * 100)}%`,
            ],
            ['랭킹 상품', item.rankingCount?.toLocaleString('ko-KR')],
          ]}
        />
      </PanelSection>
      {!!item.shops?.length && (
        <PanelSection title="브랜드·샵별 정보">
          <div className="crm-prospect-sources">
            {item.shops.map((shop, index) => (
              <details
                key={`${shop.shopUrl}/${index}`}
                data-current={index === shopIndex || undefined}
              >
                <summary>
                  {shop.name} · {shop.shopName}
                </summary>
                <ShopFields shop={shop} />
              </details>
            ))}
          </div>
        </PanelSection>
      )}
      <PanelSection title="연락처">
        <ProfileFields
          columns={2}
          items={[
            ...fields(['contactName', 'emailType']),
            ['이메일', item.email, 'multiline'],
            ['연락처', item.phone],
            ['주소', item.address, 'multiline'],
          ]}
        />
      </PanelSection>
      <PanelSection title="물류·영업 정보">
        <ProfileFields
          columns={2}
          items={[
            ...fields([
              'shippingOrigin',
              'carrier',
              'carrierGroup',
              'lastMile',
              'dashCarrier',
              'seaShipping',
              'rankingSources',
            ]),
            ['원문 영업 인사이트', item.insight, 'multiline'],
            ['영업 메모', item.memo, 'multiline'],
          ]}
        />
      </PanelSection>
      {item.status === 'converted' && (
        <PanelSection title="관리 업체 이관 기록">
          <ProfileFields
            items={[
              ['관리 업체 ID', item.companyId],
              ['컨택일', item.contactedAt],
              ['컨택 내용', item.contactNote, 'multiline'],
            ]}
          />
        </PanelSection>
      )}
      <PanelSection title="샵·원문 링크">
        <div className="crm-prospect-links">
          {fields(['shopUrl', 'sellerInfoUrl', 'productUrl'])
            .filter(([, url]) => url)
            .map(([label, url]) => (
              <a key={label} href={url} target="_blank" rel="noopener noreferrer">
                {label} ↗
              </a>
            ))}
          {!item.shopUrl && !item.sellerInfoUrl && !item.productUrl && (
            <span>등록된 링크가 없습니다.</span>
          )}
        </div>
      </PanelSection>
      {item.sources.length > 0 && (
        <PanelSection title="엑셀 원문">
          <div className="crm-prospect-sources">
            {item.sources.map((source) => (
              <details key={`${source.file}/${source.sheet}/${source.row}`}>
                <summary>
                  {source.file} · {source.sheet} · {source.row}행
                </summary>
                <dl>
                  {Object.entries(source.values).map(([label, value]) => (
                    <div key={label}>
                      <dt>{label}</dt>
                      <dd>{value}</dd>
                    </div>
                  ))}
                </dl>
              </details>
            ))}
          </div>
        </PanelSection>
      )}
    </>
  );
}
