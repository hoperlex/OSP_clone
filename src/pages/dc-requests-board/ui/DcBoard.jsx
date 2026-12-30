import { forwardRef, memo, useCallback, useEffect, useMemo, useState } from 'react'
import DcBoardCard from './DcBoardCard'
import DcBoardMenu from './DcBoardMenu'
import { Board } from '../../../shared/ui/board'
import { COLUMN_SORTS, KEYS, PAGE_SIZE, nextSort, readStored, sortKey, sortOf, writeStored } from '../model/board'
import '../../../components/requests/requestWindow.css'
import '../../DocCheckRequestsPage.css'
import './dcBoard.css'

// Доска «Заявок на ДС» — общая доска (shared/ui/board) с карточками, меню и порядком этого раздела. Порядок колонки — кнопкой в её
// шапке: свой (как расставили мышью), новые, старые; выбор хранится в браузере. В колонке, показанной по дате, место решает дата:
// бросок в неё меняет только колонку; так же — на свёрнутой полосе и без права расставлять (canPlace). Пока перенос пишется (waiting),
// новый не начинается. Свёрнутые колонки (collapsed по ключу «набор:колонка») держит страница: переход по ссылке раскрывает их на
// одно открытие. covered — открыто окно страницы без aria-modal: фокус доска не берёт.

// Наименьшая ширина колонки меньше, чем у ДП/ДС (19rem): пяти колонкам «Статуса ОКС» хватает доски шириной 1328px (окно примерно
// от 1390px при свёрнутом меню портала); уже — доска листается вбок.
const MIN_COLUMN_WIDTH = '16rem'
const EMPTY = []
const getId = req => req.id

function DcBoard({
  set, requests, canMove, canPlace, covered, waiting, tracks, blockedReason, canEdit, titleOf, responsibleOf, filesOf, talkOf,
  collapsed, onCollapse, onMove, onOpen, onAdd, onAction,
}, ref) {
  const [sorts, setSorts] = useState(() => readStored(KEYS.sorts, {}))
  useEffect(() => { writeStored(KEYS.sorts, sorts) }, [sorts])
  const changeSort = useCallback(column => setSorts(prev => {
    const key = sortKey(set, column)
    return { ...prev, [key]: nextSort(sortOf(prev, key)) }
  }), [set])
  const changeCollapsed = useCallback((column, on) => onCollapse(sortKey(set, column), on), [set, onCollapse])

  const byColumn = useMemo(() => {
    const map = new Map(set.columns.map(c => [c.value, []]))
    for (const r of requests) map.get(set.valueOf(r))?.push(r)
    for (const [value, list] of map) list.sort(COLUMN_SORTS[sortOf(sorts, sortKey(set, value))].compare(set))
    return map
  }, [requests, set, sorts])
  // Подписи карточек зависят от всех заявок (одноимённые контрагенты, ответственные): строкой подписей колонка узнаёт, что её карточки
  // пора перерисовать, хотя сами заявки прежние.
  const labels = useMemo(() => new Map([...byColumn].map(([value, list]) => [value, list.map((r) => {
    const person = responsibleOf(r)
    const talk = talkOf(r)
    return [titleOf(r), person.key, person.name, filesOf(r), talk.messages, talk.unread].join('\u0001')
  }).join('\u0002')])), [byColumn, titleOf, responsibleOf, filesOf, talkOf])

  const columns = useMemo(() => set.columns.map((col) => {
    const items = byColumn.get(col.value) || EMPTY
    const mode = sortOf(sorts, sortKey(set, col.value))
    const { label, short } = COLUMN_SORTS[mode]
    const hint = `Порядок: ${label.toLowerCase()}${mode === 'manual' && canPlace ? ' (как расставили мышью)' : ''}. Нажмите — ${COLUMN_SORTS[nextSort(mode)].label.toLowerCase()}`
    return {
      key: col.value,
      label: col.label,
      color: col.color,
      items,
      rev: [canMove, tracks.join(), labels.get(col.value)].join('\u0003'),
      collapsible: col.closed,
      collapsed: collapsed[sortKey(set, col.value)] === true,
      expandLabel: `Развернуть колонку «${col.label}», заявок: ${items.length}`,
      sort: { mode, hint, text: short },
      actions: [canEdit && set.key === 'stage' && col.value === 'contract_check' && {
        key: 'add', label: `Добавить заявку: ${col.label}`, title: 'Добавить заявку', icon: '+', tone: 'accent', end: true, onClick: () => onAdd(),
      }],
    }
  }), [set, byColumn, sorts, labels, collapsed, canMove, canPlace, canEdit, tracks, onAdd])

  // По дате карточка встаёт сама — перед первой, что должна идти после неё.
  const placeByDate = (column, req) => {
    const compare = COLUMN_SORTS[sortOf(sorts, sortKey(set, column))].compare(set)
    return (byColumn.get(column) || EMPTY).find(r => r.id !== req.id && compare(req, r) < 0) ?? null
  }
  // Статус, который человек видел в начале переноса, — условие записи.
  const seenOf = req => req[set.field] ?? null
  const drop = ({ id, column, place, seen }) => {
    const req = requests.find(r => r.id === id)
    if (!req) return
    // undefined — без места (колонка по дате, свёрнутая, без права расставлять): наверх поставит база; null — в конец.
    onMove(req, column, place === 'none' ? undefined : place === 'end' ? null : place.before, seen)
  }

  const renderCard = (req, { openMenu, titleProps }) => {
    const person = responsibleOf(req)
    const talk = talkOf(req)
    return (
      <DcBoardCard
        req={req} setKey={set.key} title={titleOf(req)} respKey={person.key} respName={person.name} filesCount={filesOf(req)}
        messages={talk.messages} unread={talk.unread} canMove={canMove} tracks={tracks} onOpen={onOpen} onMenu={openMenu} titleProps={titleProps}
      />
    )
  }
  const renderMenu = ({ item, anchor, onClose, followItem }) => (
    <DcBoardMenu
      req={item} anchor={anchor} set={set} canMove={canMove} canEdit={canEdit} blocked={blockedReason(item)} waiting={waiting} onClose={onClose}
      onAction={(req, type, value) => {
        // Перенос и удаление уводят карточку — фокус идёт за ней, а при отказе возвращается вместе с ней.
        if (type === 'move' || type === 'delete') followItem()
        onAction(req, type, value)
      }}
    />
  )

  return (
    <Board
      ref={ref} className="dcb-board" label={`Доска заявок: ${set.label.toLowerCase()}`} columns={columns} getId={getId}
      renderCard={renderCard} renderMenu={renderMenu} boardKey={set.key} pageSize={PAGE_SIZE} canMove={canMove} canPlace={canPlace}
      waiting={waiting} covered={covered} placeByDate={placeByDate} seenOf={seenOf} onDrop={drop} onSortChange={changeSort}
      onCollapsedChange={changeCollapsed} scrollKey={`${KEYS.scroll}:${set.key}`} minColumnWidth={MIN_COLUMN_WIDTH} fill
    />
  )
}

export default memo(forwardRef(DcBoard))
