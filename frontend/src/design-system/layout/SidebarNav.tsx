import { useId, useState, type Dispatch, type SetStateAction } from 'react';
import { Icon, type IconName } from '../components/Icon';

export type NavigationItem = {
  id: string;
  label: string;
  labelTone?: 'strong' | 'danger';
  disabledReason?: string;
};
export type NavigationGroup = {
  id: string;
  label: string;
  icon: IconName;
  items: readonly NavigationItem[];
};
/** 즐겨찾기 저장소 계약임. features의 useMenuFavorites 반환값을 그대로 전달함. */
export type FavoriteMenus = {
  ids: readonly string[];
  limit: number;
  toggle: (id: string) => void;
  moveTo: (id: string, index: number) => void;
};

// 실제 메뉴 id와 겹치지 않도록 예약한 그룹 id임.
export const favoritesGroupId = '__favorites';

type SidebarNavProps = {
  navigation: readonly NavigationGroup[];
  activeMenuId: string;
  onNavigate: (id: string) => void;
  collapsed: boolean;
  openGroups: Record<string, boolean>;
  setOpenGroups: Dispatch<SetStateAction<Record<string, boolean>>>;
  onExpandSidebar: () => void;
  favorites?: FavoriteMenus;
};

export function SidebarNav({
  navigation,
  activeMenuId,
  onNavigate,
  collapsed,
  openGroups,
  setOpenGroups,
  onExpandSidebar,
  favorites,
}: SidebarNavProps) {
  const prefix = useId();
  const [dragId, setDragId] = useState<string>();
  const [dropId, setDropId] = useState<string>();
  const [moveNotice, setMoveNotice] = useState('');

  // 저장된 즐겨찾기 중 현재 권한·서비스에서 보이는 메뉴만 그림.
  // 숨겨진 id는 저장소에 그대로 두어 관리자 복귀 시 되살아나게 함.
  const menusById = new Map(
    navigation.flatMap((group) => group.items.map((item) => [item.id, item] as const)),
  );
  const favoriteItems = favorites
    ? favorites.ids.flatMap((id) => menusById.get(id) ?? [])
    : undefined;
  const favoriteIds = favoriteItems?.map((item) => item.id) ?? [];
  const groups: readonly NavigationGroup[] = favoriteItems
    ? [
        { id: favoritesGroupId, label: '즐겨찾기', icon: 'star', items: favoriteItems },
        ...navigation,
      ]
    : navigation;

  function moveFavorite(item: NavigationItem, index: number) {
    // 목록 밖으로 나가거나 제자리에 놓으면 알리지 않음.
    if (index < 0 || index >= favoriteIds.length || favoriteIds.indexOf(item.id) === index) return;
    // 저장 목록에는 지금 권한에서 안 보이는 즐겨찾기도 남아 있음. 보이는 순서의 자리를 저장 목록의 자리로 바꿔 옮김.
    if (favorites) favorites.moveTo(item.id, favorites.ids.indexOf(favoriteIds[index]));
    setMoveNotice(`${item.label}을(를) 즐겨찾기 ${index + 1}번째로 옮겼습니다.`);
  }

  function renderItem(group: NavigationGroup, item: NavigationItem) {
    const inFavorites = group.id === favoritesGroupId;
    const isFavorite = favoriteIds.includes(item.id);
    const order = inFavorites ? favoriteIds.indexOf(item.id) : -1;
    // 상한에 도달하면 이미 담긴 메뉴만 해제할 수 있음.
    const limitReached = !!favorites && !isFavorite && favorites.ids.length >= favorites.limit;
    // 쓸 수 없는 메뉴는 새로 담지 않음. 이미 담긴 메뉴는 해제할 수 있도록 별표를 남김.
    const showStar = !!favorites && (!item.disabledReason || isFavorite);
    return (
      <div
        key={item.id}
        className="lb-nav-item"
        data-favorite={inFavorites || undefined}
        data-drop={inFavorites && dropId === item.id && dragId !== item.id ? 'true' : undefined}
        draggable={inFavorites || undefined}
        onDragStart={
          inFavorites
            ? (event) => {
                setDragId(item.id);
                event.dataTransfer.effectAllowed = 'move';
                // Firefox는 데이터가 있어야 드래그를 시작함.
                event.dataTransfer.setData('text/plain', item.id);
              }
            : undefined
        }
        onDragOver={
          inFavorites && dragId
            ? (event) => {
                event.preventDefault();
                event.dataTransfer.dropEffect = 'move';
                setDropId(item.id);
              }
            : undefined
        }
        onDrop={
          inFavorites && dragId
            ? (event) => {
                event.preventDefault();
                const dragged = menusById.get(dragId);
                if (dragged) moveFavorite(dragged, order);
                setDragId(undefined);
                setDropId(undefined);
              }
            : undefined
        }
        onDragEnd={
          inFavorites
            ? () => {
                setDragId(undefined);
                setDropId(undefined);
              }
            : undefined
        }
        onKeyDown={
          inFavorites
            ? (event) => {
                if (!event.altKey || !['ArrowUp', 'ArrowDown'].includes(event.key)) return;
                event.preventDefault();
                moveFavorite(item, order + (event.key === 'ArrowUp' ? -1 : 1));
              }
            : undefined
        }
      >
        <button
          type="button"
          className="lb-nav-link"
          data-label-tone={item.labelTone}
          aria-current={item.id === activeMenuId ? 'page' : undefined}
          aria-keyshortcuts={inFavorites ? 'Alt+ArrowUp Alt+ArrowDown' : undefined}
          disabled={!!item.disabledReason}
          title={item.disabledReason}
          onClick={() => {
            setOpenGroups({});
            onNavigate(item.id);
          }}
        >
          {item.label}
        </button>
        <span className="lb-nav-actions">
          {showStar && favorites && (
            <button
              type="button"
              className="lb-nav-action lb-nav-star"
              aria-label={`${item.label} 즐겨찾기`}
              aria-pressed={isFavorite}
              disabled={limitReached}
              title={
                limitReached
                  ? `즐겨찾기는 최대 ${favorites.limit}개까지 등록할 수 있습니다.`
                  : isFavorite
                    ? '즐겨찾기 해제'
                    : '즐겨찾기 추가'
              }
              onClick={() => favorites.toggle(item.id)}
            >
              <Icon name="star" size="sm" fill={isFavorite ? 'currentColor' : 'none'} />
            </button>
          )}
        </span>
      </div>
    );
  }

  return (
    <nav className="lb-nav" aria-label="업무 메뉴">
      {/* role="status"를 쓰면 화면마다 있는 상태 표시와 역할이 겹치므로 live 속성만 지정함. */}
      <p aria-live="polite" aria-atomic="true" className="sr-only">
        {moveNotice}
      </p>
      {groups.map((group) => {
        const isActive = group.items.some((item) => item.id === activeMenuId);
        // 즐겨찾기는 안내와 등록 메뉴가 바로 보이도록 기본으로 펼침.
        const open = openGroups[group.id] ?? (group.id === favoritesGroupId || isActive);
        const listId = `${prefix}-${group.id}`;
        return (
          <div key={group.id} className="lb-nav-group">
            <button
              type="button"
              className={`lb-nav-heading ${isActive ? 'is-active' : ''}`}
              aria-expanded={collapsed ? undefined : open}
              aria-controls={listId}
              title={collapsed ? group.label : undefined}
              onClick={() => {
                if (collapsed) {
                  setOpenGroups((current) => ({ ...current, [group.id]: true }));
                  onExpandSidebar();
                } else {
                  setOpenGroups((current) => ({ ...current, [group.id]: !open }));
                }
              }}
            >
              <Icon name={group.icon} />
              <span>{group.label}</span>
              <Icon name="chevron" className={open ? '' : '-rotate-90'} size="sm" />
            </button>
            <div id={listId} className="lb-nav-items" hidden={collapsed || !open}>
              {group.id === favoritesGroupId && group.items.length === 0 ? (
                <p className="lb-nav-empty">메뉴 옆의 별표를 눌러 추가</p>
              ) : (
                group.items.map((item) => renderItem(group, item))
              )}
            </div>
          </div>
        );
      })}
    </nav>
  );
}
