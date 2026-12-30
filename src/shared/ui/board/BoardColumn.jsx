import { Fragment, memo, useLayoutEffect, useMemo, useRef } from 'react'
import { IconColumnCollapse, IconColumnExpand, IconSortManual, IconSortNewest, IconSortOldest } from '../../../components/icons/ActionIcons'
import { focusBoard } from './focus.js'

const SORT_ICON = { manual: IconSortManual, newest: IconSortNewest, oldest: IconSortOldest }
// Название карточки помечает страница: на него встаёт фокус, и за него, хоть это и кнопка, карточку можно тащить.
const TITLE_PROPS = Object.freeze({ 'data-board-title': '' })

// Содержимое карточки. Перерисовывается, только когда сменилась сама карточка или строка rev колонки: пока карточку несут,
// доска двигает заглушку и обёртки, а до содержимого дело не доходит.
const BoardCardBody = memo(function BoardCardBody({ item, id, api }) {
  const helpers = useMemo(() => ({ openMenu: (anchor) => api.openMenu(id, anchor), titleProps: TITLE_PROPS }), [api, id])
  return api.renderCard(item, helpers)
})

function ActionButtons({ column, actions, api }) {
  return actions.map((action) => (
    <button
      key={action.key} type="button" className={`sh-board__btn${action.tone === 'accent' ? ' sh-board__btn--accent' : ''}`}
      aria-label={action.label} title={action.title ?? action.label} disabled={action.disabled}
      onClick={() => api.runAction(column, action.key)}
    >{action.icon}</button>
  ))
}

// Колонка доски. memo: перетаскивание меняет заглушку в одной-двух колонках, остальные не перерисовываются.
// items — все карточки колонки, limit — сколько показать. hasSlot и slotBefore — заглушка места (slotBefore = null — в конце
// показанных), liftedId — карточка, которую несут: её место занимает заглушка. movable: true, false или строка из «1» и «0» по
// показанным карточкам. Свёрнутая колонка — узкая полоса той же высоты: вся она кнопка «Развернуть».
// actionsKey и rev в разметке не участвуют: по ним memo видит, что кнопки или подписи карточек стали другими.
function BoardColumn({
  column, label, color, items, rev, droppable, collapsible, collapsed, expandLabel, sortMode, sortHint, sortText, limit, pageSize,
  isOver, hasSlot, slotBefore, liftedId, movable, emptyText, api,
}) {
  // Нажатая кнопка пропадает вместе с прежним видом колонки — фокус переходит на парную. Человек успел уйти — не мешаем.
  const toggleRef = useRef(null)
  const rootRef = useRef(null)
  const refocus = useRef(false)
  useLayoutEffect(() => {
    if (!refocus.current) return
    refocus.current = false
    const active = document.activeElement
    if (!active || active === document.body || rootRef.current.contains(active)) toggleRef.current?.focus()
  }, [collapsed])
  const toggle = () => {
    refocus.current = true
    api.collapse(column, !collapsed)
  }
  // Последнее «Показать ещё» пропадает вместе с фокусом — он переходит на первую из открытых им карточек.
  const bodyRef = useRef(null)
  const revealedFrom = useRef(null)
  useLayoutEffect(() => {
    const index = revealedFrom.current
    if (index === null) return
    revealedFrom.current = null
    const active = document.activeElement
    if (active && active !== document.body) return
    const title = bodyRef.current?.querySelectorAll(':scope > .sh-board__item')[index]?.querySelector('[data-board-title]')
    if (title) title.focus()
    else focusBoard(rootRef.current.closest('.sh-board'))
  }, [limit])

  const count = items.length
  const classes = ['sh-board__column', collapsed && 'is-collapsed', isOver && 'is-over'].filter(Boolean).join(' ')
  const shared = {
    ref: rootRef,
    className: classes,
    style: color ? { '--sh-board-color': color } : undefined,
    'aria-label': `${label}: ${count}`,
    'data-column': column,
    'data-droppable': droppable ? 'true' : 'false',
  }

  if (collapsed) {
    return (
      <section {...shared} data-collapsed="true">
        <button
          ref={toggleRef} type="button" className="sh-board__expand" title={`Развернуть «${label}»`}
          aria-label={expandLabel ?? `Развернуть колонку «${label}», всего: ${count}`} onClick={toggle}
        >
          <span className="sh-board__expand-icon"><IconColumnExpand size={15} /></span>
          <span className="sh-board__count">{count}</span>
          <span className="sh-board__vtitle">{label}</span>
        </button>
      </section>
    )
  }

  const shown = items.slice(0, limit)
  const rest = count - shown.length
  const actions = api.actionsOf(column)
  const SortIcon = sortMode && SORT_ICON[sortMode]
  const slot = <div className="sh-board__slot" aria-hidden="true" />
  const showMore = (e) => {
    if (rest <= pageSize && document.activeElement === e.currentTarget) revealedFrom.current = shown.length
    api.more(column)
  }
  let empty = !hasSlot
  const cards = shown.map((item, index) => {
    const id = api.idOf(item)
    const lifted = id === liftedId
    if (!lifted) empty = false
    const canDrag = typeof movable === 'string' ? movable[index] === '1' : movable
    return (
      <Fragment key={id}>
        {hasSlot && slotBefore === id && slot}
        <div className="sh-board__item" data-item={id} data-movable={canDrag ? 'true' : undefined} hidden={lifted}>
          <BoardCardBody item={item} id={id} rev={rev} api={api} />
        </div>
      </Fragment>
    )
  })

  return (
    <section {...shared}>
      <header className="sh-board__head">
        <h3 className="sh-board__title" title={label}>{label}</h3>
        {SortIcon && (
          <button
            type="button" className={`sh-board__btn sh-board__sort${sortMode === 'manual' ? '' : ' is-by-date'}`}
            aria-label={sortHint} title={sortHint} data-sort={sortMode} onClick={() => api.sort(column)}
          >
            <SortIcon size={14} />
            {sortText && <span className="sh-board__sort-text">{sortText}</span>}
          </button>
        )}
        <span className="sh-board__count sh-board__count--head">{count}</span>
        <ActionButtons column={column} actions={actions.filter((a) => !a.end)} api={api} />
        {collapsible && (
          <button
            ref={toggleRef} type="button" className="sh-board__btn sh-board__collapse" title="Свернуть"
            aria-label={`Свернуть колонку «${label}»`} onClick={toggle}
          ><IconColumnCollapse size={15} /></button>
        )}
        <ActionButtons column={column} actions={actions.filter((a) => a.end)} api={api} />
      </header>
      <div ref={bodyRef} className="sh-board__body">
        {cards}
        {hasSlot && slotBefore === null && slot}
        {empty && <p className="sh-board__empty">{emptyText}</p>}
        {rest > 0 && (
          <button type="button" className="sh-board__more" onClick={showMore}>
            Показать ещё {Math.min(pageSize, rest)} · осталось {rest}
          </button>
        )}
      </div>
    </section>
  )
}

export default memo(BoardColumn)
