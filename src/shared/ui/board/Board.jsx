import { forwardRef, memo, useCallback, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState } from 'react'
import BoardColumn from './BoardColumn.jsx'
import { focusBoard } from './focus.js'
import { dragCard, panByDrag, pressedScrollbar } from './gestures.js'
import { dropPlace, nextOf, slotPlace } from './place.js'

// Доска: колонки с карточками, перенос мышью, «Показать ещё», сворачивание колонок. Данные, права, подписи и запись — у
// страницы; доска помнит только, сколько карточек показано, и положение прокрутки. Свойства — src/shared/ui/README.md.

// Нажатие сюда — действие этого элемента, а не жест. Ссылка по щелчку открывается, но потянуть карточку за неё можно:
// щелчок от сдвига отличает порог.
const CONTROLS = 'button:not([data-board-title]), input, select, textarea, label, .fdrop, [data-popup], [data-board-nodrag]'
// За внешнюю область (шапку страницы) доску тянут только за свободное место.
const OUTSIDE_CONTROLS = 'button, a, input, select, textarea, label, .fdrop, [role="menu"], [role="listbox"], [role="dialog"], [data-popup], [data-board-nodrag]'

const sameItems = (a, b) => a.length === b.length && a.every((item, i) => item === b[i])
// Окно поверх страницы — такое, в котором доска не лежит: есть ли оно вообще и внутри ли него элемент.
const modalOver = (box) => [...document.querySelectorAll('[aria-modal="true"]')].some((modal) => !modal.contains(box))
const inModalOver = (box, el) => {
  const modal = el?.closest?.('[aria-modal="true"]')
  return !!modal && !modal.contains(box)
}

function Board({
  columns, getId, renderCard, renderMenu, boardKey = '', pageSize, canMove = false, canPlace = true, waiting = false,
  covered = false, placeByDate, seenOf, onDrop, onSortChange, onCollapsedChange, scrollKey, columnWidth = '19rem', fill = false,
  label, emptyText = 'Пусто', className,
}, ref) {
  const [drag, setDrag] = useState(null) // { id, origin: { column, beforeId }, target: { column, beforeId, collapsed? } | null }
  const [menu, setMenu] = useState(null) // { id, anchor }
  const [extra, setExtra] = useState({}) // сколько показано сверх первой порции — по boardKey и колонке
  const boardRef = useRef(null)
  const stopGesture = useRef(null)
  const dragging = useRef(false)
  // Кому вернуть фокус после действия из меню, которое переносит или убирает карточку.
  const followed = useRef(null)
  // Всё, что читают жесты и колонки в момент действия: пока карточку несут, данные могли перечитаться.
  const latest = useRef({})
  latest.current.getId = getId
  latest.current.renderCard = renderCard

  // Колонка с прежним набором карточек получает прежний массив и не перерисовывается.
  const itemsRef = useRef(new Map())
  const list = useMemo(() => {
    const next = new Map()
    const result = columns.map((col) => {
      const old = itemsRef.current.get(col.key)
      const items = old && sameItems(old, col.items) ? old : col.items
      next.set(col.key, items)
      return {
        ...col,
        items,
        ids: items.map((item) => String(latest.current.getId(item))),
        droppable: col.droppable !== false,
        collapsed: !!col.collapsible && !!col.collapsed,
        byDate: !!col.sort && col.sort.mode !== 'manual',
        actions: col.actions?.filter(Boolean) ?? [],
      }
    })
    itemsRef.current = next
    return result
  }, [columns])

  const keyOf = useCallback((column) => `${latest.current.boardKey}\n${column}`, [])
  const limitOf = (column) => (pageSize ? pageSize + (extra[`${boardKey}\n${column}`] || 0) : Infinity)
  const showMore = useCallback((column, count) => setExtra((prev) => {
    const key = keyOf(column)
    return { ...prev, [key]: (prev[key] || 0) + count }
  }), [keyOf])

  const find = (id) => {
    for (const col of latest.current.list) {
      const index = col.ids.indexOf(id)
      if (index >= 0) return { col, index, item: col.items[index] }
    }
    return null
  }
  const movableItem = (item) => !!(typeof canMove === 'function' ? canMove(item) : canMove)
  Object.assign(latest.current, {
    list, boardKey, limitOf, find, movableItem, pageSize, canPlace, waiting, covered, seenOf, onDrop, onSortChange, onCollapsedChange,
  })

  // Неизменные на всю жизнь доски обращения колонок и карточек.
  const api = useMemo(() => {
    const columnOf = (key) => latest.current.list.find((col) => col.key === key)
    return {
      idOf: (item) => String(latest.current.getId(item)),
      renderCard: (item, helpers) => latest.current.renderCard(item, helpers),
      // Та же кнопка той же карточки закрывает своё меню: меню нажатия на якорь щелчком мимо не считает.
      openMenu: (id, anchor) => {
        followed.current = null
        setMenu((prev) => (prev?.id === id && prev.anchor === anchor ? null : { id, anchor }))
      },
      actionsOf: (key) => columnOf(key).actions,
      runAction: (key, action) => columnOf(key).actions.find((a) => a.key === action)?.onClick(key),
      sort: (key) => latest.current.onSortChange?.(key),
      collapse: (key, on) => latest.current.onCollapsedChange?.(key, on),
      more: (key) => showMore(key, latest.current.pageSize),
    }
  }, [showMore])

  const closeMenu = useCallback(() => setMenu(null), [])
  const followItem = useCallback((id) => { followed.current = String(id) }, [])

  const itemOf = useCallback((id) => boardRef.current?.querySelector(
    `:scope > .sh-board__column > .sh-board__body > .sh-board__item[data-item="${CSS.escape(id)}"]`,
  ), [])
  const titleOf = useCallback((id) => itemOf(id)?.querySelector('[data-board-title]'), [itemOf])

  const endGesture = useCallback(() => { stopGesture.current = null }, [])

  const handlePointerDown = useCallback((e) => {
    const box = boardRef.current
    // События меню и окон из порталов всплывают сюда по дереву React — это не нажатие на доску.
    if (e.button !== 0 || e.pointerType !== 'mouse' || stopGesture.current || !box.contains(e.target) || e.target.closest(CONTROLS)) return
    const card = e.target.closest('.sh-board__item[data-movable]')
    if (!card) {
      if (!pressedScrollbar(e)) stopGesture.current = panByDrag(e, box, endGesture)
      return
    }
    const now = latest.current
    const id = card.dataset.item
    const entry = now.find(id)
    if (!entry || now.waiting) return
    // То, что человек видел в начале переноса, — условие записи у страницы.
    const seen = now.seenOf?.(entry.item)
    const origin = { column: entry.col.key, beforeId: nextOf(entry.col.ids, id) }
    const stop = () => { dragging.current = false; setDrag(null) }
    stopGesture.current = dragCard(e, {
      box, card, draggedId: id,
      onStart: () => { dragging.current = true; setDrag({ id, origin, target: null }) },
      onTarget: (target) => setDrag((prev) => (prev ? { ...prev, target } : prev)),
      onDrop: (dropped) => {
        stop()
        const fresh = latest.current
        const at = fresh.find(id)
        const to = dropped && fresh.list.find((col) => col.key === dropped.column)
        if (!at || !to?.droppable || !fresh.movableItem(at.item)) return
        const result = dropPlace({
          dropped, from: at.col.key, fromIds: at.col.ids, targetIds: to.ids, draggedId: id,
          limit: fresh.limitOf(to.key), byDate: to.byDate, canPlace: fresh.canPlace,
        })
        if (!result) return
        if (!result.same) {
          const before = result.beforeId && fresh.find(result.beforeId)
          const place = result.place ?? (before ? { before: fresh.getId(before.item) } : 'end')
          fresh.onDrop?.({ id: fresh.getId(at.item), column: to.key, place, seen })
        }
        if (result.reveal) showMore(to.key, 1)
      },
      onCancel: stop,
      onEnd: endGesture,
    })
  }, [endGesture, showMore])

  // Страницу закрыли или доску переключили посреди жеста.
  useEffect(() => () => {
    stopGesture.current?.()
    dragging.current = false
    followed.current = null
    setDrag(null)
    setMenu(null)
  }, [boardKey])

  useImperativeHandle(ref, () => ({
    // Нажали на область вне доски (шапку страницы): доска едет за указателем.
    panFrom(e) {
      const box = boardRef.current
      if (!box || e.button !== 0 || e.pointerType !== 'mouse' || stopGesture.current || e.target.closest(OUTSIDE_CONTROLS)) return
      if (box.scrollWidth > box.clientWidth) stopGesture.current = panByDrag(e, box, endGesture)
    },
    // Фокус на название карточки, а нет её на экране — на доску. Другую карточку доска больше не догоняет; за этой же
    // (вернулись из её окна, а перенос ещё пишется) следит и дальше: откажет сервер — фокус вернётся с ней.
    focusCard(id) {
      if (followed.current !== String(id)) followed.current = null
      const title = titleOf(String(id))
      if (title?.offsetParent) title.focus({ preventScroll: true })
      else focusBoard(boardRef.current)
    },
    isDragging: () => dragging.current,
  }), [endGesture, titleOf])

  // Фокус следует за карточкой и после переноса, отказа и удаления, пока человек не ушёл сам: щёлкнул или перешёл фокусом
  // в другое место. Окно поверх доски (о нём сказала страница — covered, или у него aria-modal) уходом не считается.
  useEffect(() => {
    const forget = (e) => {
      if (!latest.current.covered && !inModalOver(boardRef.current, e.target)) followed.current = null
    }
    // Фокус на самой доске и внутри карточки — её же. Уходят и с клавиатуры, без единого щелчка.
    const leave = (e) => {
      const id = followed.current
      if (id !== null && e.target !== boardRef.current && !itemOf(id)?.contains(e.target)) forget(e)
    }
    document.addEventListener('pointerdown', forget, true)
    document.addEventListener('focusin', leave, true)
    return () => {
      document.removeEventListener('pointerdown', forget, true)
      document.removeEventListener('focusin', leave, true)
    }
  }, [itemOf])
  // Карточка переехала или скрылась при открытом меню — кнопки «⋮», у которой оно стоит, на странице больше нет.
  useLayoutEffect(() => {
    if (!menu || menu.anchor.isConnected) return
    followed.current = menu.id
    setMenu(null)
  }, [menu, list])
  useLayoutEffect(() => {
    const id = followed.current
    if (id === null || menu || covered) return
    const box = boardRef.current
    const active = document.activeElement
    const title = titleOf(id)
    // Фокус внутри самой карточки (на «⋮») — не уход: переедет она, и фокус вернётся на название. В окне поверх доски —
    // тоже: закроют его, и фокус вернётся к карточке.
    if (itemOf(id)?.contains(active) || inModalOver(box, active)) return
    const target = title?.offsetParent ? title : box
    if (active && active !== document.body && active !== box && active !== target) followed.current = null
    // Поверх страницы открыто окно — фокус его, даже пока он ни на чём не стоит.
    else if (active !== target && !modalOver(box)) {
      if (target === box) focusBoard(box)
      else target.focus({ preventScroll: true })
    }
  })

  // Положение доски переживает уход с неё и обновление страницы.
  useLayoutEffect(() => {
    const box = boardRef.current
    if (!scrollKey) return undefined
    try { box.scrollLeft = Number(sessionStorage.getItem(scrollKey)) || 0 } catch { /* приватный режим */ }
    let left = box.scrollLeft
    let timer = null
    const save = () => {
      clearTimeout(timer)
      timer = null
      try { sessionStorage.setItem(scrollKey, String(Math.round(left))) } catch { /* приватный режим */ }
    }
    const flush = () => { if (timer) save() }
    // Положение запоминается сразу: у доски, снятой со страницы, его уже не прочесть.
    const onScroll = () => {
      left = box.scrollLeft
      if (!timer) timer = setTimeout(save, 150)
    }
    box.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('pagehide', flush)
    return () => {
      box.removeEventListener('scroll', onScroll)
      window.removeEventListener('pagehide', flush)
      flush()
    }
  }, [scrollKey])

  const menuEntry = menu ? find(menu.id) : null
  useEffect(() => { if (menu && !menuEntry) setMenu(null) }, [menu, menuEntry])

  const dragged = drag ? find(drag.id) : null
  const slotIn = (col) => {
    if (!drag || col.collapsed) return undefined
    return slotPlace({
      column: col.key,
      origin: drag.origin,
      target: drag.target,
      shownIds: col.ids.slice(0, limitOf(col.key)).filter((id) => id !== drag.id),
      byDate: col.byDate && dragged ? () => {
        const before = placeByDate?.(col.key, dragged.item)
        return before ? String(getId(before)) : null
      } : null,
      canPlace,
    })
  }

  const shared = typeof columnWidth === 'object'
  const classes = [
    'sh-board', shared ? 'sh-board--shared' : 'sh-board--fixed', fill && 'sh-board--fill', drag && 'is-dragging', waiting && 'is-waiting', className,
  ].filter(Boolean).join(' ')

  return (
    <div
      ref={boardRef} className={classes} role="group" aria-label={label} aria-busy={waiting || undefined}
      style={shared ? { '--sh-board-min-w': columnWidth.min, '--sh-board-max-w': columnWidth.max } : { '--sh-board-col-w': columnWidth }}
      onPointerDown={handlePointerDown} onDragStart={(e) => e.preventDefault()}
    >
      {list.map((col) => {
        const limit = limitOf(col.key)
        const slot = slotIn(col)
        return (
          <BoardColumn
            key={`${boardKey}\n${col.key}`} column={col.key} label={col.label} color={col.color} items={col.items} rev={col.rev}
            droppable={col.droppable} collapsible={!!col.collapsible} collapsed={col.collapsed} expandLabel={col.expandLabel}
            sortMode={col.sort?.mode} sortHint={col.sort?.hint} sortText={col.sort?.text}
            // Кнопки колонки страница собирает заново на каждый вывод: сравниваются их подписи, а не объекты.
            actionsKey={col.actions.map((a) => [a.key, a.label, a.title, a.tone, !!a.disabled, !!a.end].join('\t')).join('\n')}
            limit={limit} pageSize={pageSize}
            isOver={drag?.target?.column === col.key} hasSlot={slot !== undefined} slotBefore={slot ?? null}
            liftedId={drag?.origin.column === col.key ? drag.id : null}
            movable={typeof canMove === 'function' ? col.items.slice(0, limit).map((item) => (canMove(item) ? '1' : '0')).join('') : !!canMove}
            emptyText={emptyText} api={api}
          />
        )
      })}
      {menuEntry && renderMenu?.({
        item: menuEntry.item, anchor: menu.anchor, onClose: closeMenu, followItem: () => followItem(menu.id),
      })}
    </div>
  )
}

// memo: окно страницы открывается её состоянием — доска при этом не перерисовывается.
export default memo(forwardRef(Board))
