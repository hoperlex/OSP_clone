import { forwardRef, memo, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import DocCheckCard from './DocCheckCard'
import DocCheckCardMenu from './DocCheckCardMenu'
import { IconArchive } from '../icons/ActionIcons'
import { Board } from '../../shared/ui/board'
import {
  CANCELLED,
  CLOSED_DOC_CHECK_STATUSES,
  COLUMN_SORTS,
  NO_IV_VISA,
  availableStatuses,
  boardColumns,
  columnSortOf,
  datePlaceBefore,
  extraColumn,
  nextColumnSort,
  normalizeColumnSorts,
  withColumnSort,
} from '../../utils/docCheckHelpers'

// Канбан-доска заявок на проверку ДП/ДС — по образцу доски, на которой отдел
// вёл проверку до сайта: колонки статусов с цветной полосой сверху и счётчиком,
// «+» в каждой, карточки с цветом, метками и исполнителями. «Сводки по ДП» и «Проверки документов (исключение налоговой
// оговорки)» нет (решение пользователя 10.11.2026; статус убран и из базы — миграция 20270202). Заявка со статусом вне
// справочника не прячется: стоит в своей колонке без «+», бросить туда нельзя, вытащить — можно (extraColumn).
//
// Сама доска — общая (shared/ui/board): перенос мышью, «Показать ещё», сворачивание, фокус, положение прокрутки. Здесь —
// колонки, права, порядок и то, что значит бросок.
//
// Порядок в колонке (06.11.2026) — кнопка в шапке: свой (как расставили мышью), новые сверху, старые сверху; выбор у каждой
// колонки свой и хранится в браузере. В колонке, показанной по дате, место решает дата: заглушка стоит там, куда карточка
// встанет, бросок в ту же колонку ничего не меняет, в другую — меняет колонку, а в своём порядке карточка встаёт наверх (как
// перенос из меню). Свой порядок при этом не трогается — вернули «Свой порядок», и он прежний.

const PAGE_SIZE = 20
const SCROLL_KEY = 'docCheckBoardScroll'
const SORT_KEY = 'docCheckColumnSort'
const EMPTY = []
// Сворачиваются только «Отмена заявки» и «Нет визы ИВ». Ключи — прежних кнопок «Скрыть…»: у кого колонка была скрыта, она
// откроется свёрнутой.
const COLLAPSE_KEYS = { [CANCELLED]: 'docCheckHideCancelled', [NO_IV_VISA]: 'docCheckHideNoIvVisa' }

function readCollapsed() {
  return Object.fromEntries(Object.entries(COLLAPSE_KEYS).map(([status, key]) => {
    try { return [status, localStorage.getItem(key) === 'true'] } catch { return [status, false] }
  }))
}

function readSorts() {
  try { return normalizeColumnSorts(JSON.parse(localStorage.getItem(SORT_KEY) || 'null')) } catch { return {} }
}

const getId = (request) => request.id

// addOnly — колонка, куда может добавлять тот, у кого нет права правки, а есть право создания (20270102: только «Новые заявки»).
// Свёрнутые колонки (COLLAPSE_KEYS) помнит браузер; это вид только доски — реестр показывает все заявки. Бросок на свёрнутую
// полосу ставит карточку наверх колонки. ref — обращения общей доски (panFrom: тянуть за шапку страницы).
function DocCheckBoard({
  requests, employees, canEdit, addOnly = null, hasBoardFields,
  onOpen, onMove, onAdd, onToggleDone, onCardAction, onArchiveDone,
}, ref) {
  const [sorts, setSorts] = useState(readSorts)
  const changeSort = useCallback((column) => setSorts(prev => withColumnSort(prev, column, nextColumnSort(prev, column))), [])
  useEffect(() => {
    try { localStorage.setItem(SORT_KEY, JSON.stringify(sorts)) } catch { /* приватный режим */ }
  }, [sorts])

  const [collapsed, setCollapsed] = useState(readCollapsed)
  const changeCollapsed = useCallback((status, on) => {
    setCollapsed(prev => ({ ...prev, [status]: on }))
    try { localStorage.setItem(COLLAPSE_KEYS[status], JSON.stringify(on)) } catch { /* приватный режим */ }
  }, [])

  const statuses = useMemo(() => availableStatuses(hasBoardFields), [hasBoardFields])

  // Раскладка считается заново только при новых заявках.
  const { byColumn, allColumns } = useMemo(() => {
    const columns = boardColumns(hasBoardFields)
    const map = new Map(columns.map(c => [c.value, []]))
    for (const r of requests) {
      // Статус вне справочника (убранная колонка, ручная правка в БД) не должен
      // прятать заявку — заводим для него колонку на лету.
      if (!map.has(r.status)) map.set(r.status, [])
      map.get(r.status).push(r)
    }
    for (const [value, list] of map) list.sort(COLUMN_SORTS[columnSortOf(sorts, value)].compare)
    const extra = [...map.keys()].filter(k => !columns.some(c => c.value === k))
    return {
      byColumn: map,
      allColumns: [...columns, ...extra.map(extraColumn)],
    }
  }, [requests, hasBoardFields, sorts])

  // Всё, что читает карточка, кроме самой заявки (право правки и сотрудники): по новой строке колонка перерисует карточки.
  const seen = useRef({ employees, version: 0 })
  if (seen.current.employees !== employees) seen.current = { employees, version: seen.current.version + 1 }
  const rev = `${canEdit ? 'edit' : 'view'}:${seen.current.version}`

  const columns = useMemo(() => allColumns.map(col => {
    const items = byColumn.get(col.value) || EMPTY
    const mode = columnSortOf(sorts, col.value)
    const { label, short } = COLUMN_SORTS[mode]
    const next = COLUMN_SORTS[nextColumnSort(sorts, col.value)].label.toLowerCase()
    const canAdd = col.kind === 'status' && (canEdit ? statuses.some(s => s.value === col.value) : addOnly === col.value)
    const canArchive = CLOSED_DOC_CHECK_STATUSES.has(col.value) && canEdit && hasBoardFields && items.length > 0
    return {
      key: col.value,
      label: col.label,
      // Цвет — переменная с именем класса статуса (DocCheckRequestsPage.css).
      color: col.className ? `var(--${col.className})` : undefined,
      items,
      rev,
      droppable: col.kind === 'status',
      collapsible: !!COLLAPSE_KEYS[col.value],
      collapsed: collapsed[col.value] === true,
      expandLabel: `Развернуть колонку «${col.label}», заявок: ${items.length}`,
      sort: {
        mode,
        hint: `Порядок: ${label.toLowerCase()}${mode === 'manual' ? ' (как расставили мышью)' : ''}. Нажмите — ${next}`,
        text: short,
      },
      actions: [
        canArchive && {
          key: 'archive', label: 'Отправить завершённые в архив', icon: <IconArchive size={15} />,
          // Все карточки колонки с учётом фильтров, а не только показанные.
          onClick: () => onArchiveDone(items),
        },
        canAdd && { key: 'add', label: `Добавить заявку: ${col.label}`, title: 'Добавить заявку', icon: '+', tone: 'accent', end: true, onClick: onAdd },
      ],
    }
  }), [allColumns, byColumn, sorts, collapsed, rev, canEdit, addOnly, hasBoardFields, statuses, onAdd, onArchiveDone])

  // Из другой колонки карточка придёт с номером «наверх» (больше всех в колонке): при равной дате он и решает место.
  const placeByDate = (column, request) => {
    const list = byColumn.get(column) || EMPTY
    const arriving = request.status === column ? request : { ...request, sort_order: Number.MAX_SAFE_INTEGER }
    const before = datePlaceBefore(list, arriving, COLUMN_SORTS[columnSortOf(sorts, column)].compare)
    return list.find(r => r.id === before) ?? null
  }

  const drop = ({ id, column, place }) => {
    const request = requests.find(r => r.id === id)
    if (!request) return
    // Колонка по дате и свёрнутая полоса: мест не выбрать — в другую колонку наверх, как перенос из меню.
    if (place === 'none') onCardAction(request, 'status', column)
    else onMove(request, column, place === 'end' ? null : place.before)
  }

  const renderCard = (request, { openMenu, titleProps }) => (
    <DocCheckCard
      request={request}
      employees={employees}
      canEdit={canEdit}
      onOpen={onOpen}
      onToggleDone={onToggleDone}
      onMenu={openMenu}
      titleProps={titleProps}
    />
  )

  const renderMenu = ({ item, anchor, onClose, followItem }) => (
    <DocCheckCardMenu
      request={item}
      anchor={anchor}
      statuses={statuses}
      hasBoardFields={hasBoardFields}
      onClose={onClose}
      onAction={(request, type, value) => {
        // Перенос, архив и удаление уводят карточку — фокус идёт за ней.
        if (type !== 'open') followItem()
        onCardAction(request, type, value)
      }}
    />
  )

  return (
    <Board
      ref={ref}
      label="Доска заявок"
      columns={columns}
      getId={getId}
      renderCard={renderCard}
      renderMenu={renderMenu}
      pageSize={PAGE_SIZE}
      canMove={canEdit}
      placeByDate={placeByDate}
      onDrop={drop}
      onSortChange={changeSort}
      onCollapsedChange={changeCollapsed}
      scrollKey={SCROLL_KEY}
      minColumnWidth="19rem"
      fill
    />
  )
}

// memo: окно заявки открывается состоянием страницы — доска при этом не перерисовывается.
export default memo(forwardRef(DocCheckBoard))
