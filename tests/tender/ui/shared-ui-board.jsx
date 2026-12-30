// Блок доски src/shared/ui/board на стенде /__shared-ui (tests/tender/shared-board.test.mjs). Данные выдуманные. Блок ведёт
// себя как страница-хозяин: хранит колонки, порядок и свёрнутые, переносит карточки по значению onDrop и показывает это
// значение в журнале. Переключатели над доской — права, ожидание записи, ширина и прочие свойства.
// Тестам: window.__boardDemo — доступ к доске и данным; window.__drops и window.__opened — журналы.
import { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Board } from '../../../src/shared/ui/board'

const LANES = [
  { key: 'queue', label: 'Очередь', color: '#2563eb', sorted: true },
  { key: 'date', label: 'По дате', color: '#7c3aed', sorted: true },
  { key: 'folded', label: 'Свёрнутая', color: '#64748b', collapsible: true },
  { key: 'locked', label: 'Не принимает', color: '#dc2626', droppable: false },
  { key: 'empty', label: 'Пустая', color: '#d97706', sorted: true },
  { key: 'work', label: 'Колонка с очень длинным названием, которое не помещается в одну строку', color: '#16a34a', collapsible: true, sorted: true },
]
// Номера — числами: доска обязана возвращать их такими же. date — для колонки по дате: больше значит новее.
const make = (from, count, date) => Array.from({ length: count }, (_, i) => ({ id: from + i, title: `Карточка ${from + i}`, date: date(i), mark: 'первая' }))
const initialLanes = () => ({
  // Карточка 2 по дате встаёт между 103 и 104, остальные из очереди — ниже всех.
  queue: make(1, 45, (i) => (i === 1 ? 996.5 : 10 - i / 100)),
  date: make(101, 25, (i) => 999 - i),
  folded: make(201, 3, () => 5),
  locked: make(301, 3, () => 4),
  empty: [],
  work: make(401, 5, () => 3),
})
const NEXT_SORT = { manual: 'newest', newest: 'oldest', oldest: 'manual' }
const SORT_NAME = { manual: 'свой', newest: 'новые сверху', oldest: 'старые сверху' }
const SORT_TEXT = { manual: '', newest: 'Новые', oldest: 'Старые' }
const COMPARE = { newest: (a, b) => b.date - a.date, oldest: (a, b) => a.date - b.date }
const sortedLane = (lane, mode) => (COMPARE[mode] ? [...lane].sort(COMPARE[mode]) : lane)

function withoutItem(lanes, id) {
  return Object.fromEntries(Object.entries(lanes).map(([key, lane]) => [key, lane.some((x) => x.id === id) ? lane.filter((x) => x.id !== id) : lane]))
}
// place — как у onDrop: { before }, 'end' или 'none' (наверх).
function moved(lanes, id, column, place) {
  const item = Object.values(lanes).flat().find((x) => x.id === id)
  if (!item) return lanes
  const next = withoutItem(lanes, id)
  const lane = [...next[column]]
  const at = place === 'none' ? 0 : place === 'end' ? lane.length : lane.findIndex((x) => x.id === place.before)
  lane.splice(at < 0 ? lane.length : at, 0, item)
  return { ...next, [column]: lane }
}

// id и data-id — метки, по которым настоящая страница ищет свою карточку.
function DemoCard({ item, caption, openMenu, titleProps }) {
  return (
    <article className="demo-card" id={`demo-card-${item.id}`} data-id={item.id} data-card={item.id} onClick={() => window.__opened.push(item.id)}>
      <div className="demo-card__main">
        <button type="button" className="demo-card__title" {...titleProps}>{item.title}{caption}</button>
        <button
          type="button" className="demo-card__more" aria-label={`Действия: ${item.title}`}
          onClick={(e) => { e.stopPropagation(); openMenu(e.currentTarget) }}
        >⋮</button>
      </div>
      <a href="#demo" onClick={(e) => e.preventDefault()}>ссылка</a>
      <input type="text" aria-label={`Заметка: ${item.title}`} size="6" />
    </article>
  )
}

function DemoMenu({ item, anchor, onClose, followItem, onMove, onRemove, onReject, onWindow }) {
  const ref = useRef(null)
  const rect = anchor.getBoundingClientRect()
  useEffect(() => {
    ref.current.querySelector('button').focus({ preventScroll: true })
    // Нажатие на сам якорь щелчком мимо не считается: закрыть меню повторным openMenu — дело доски.
    const onDown = (e) => { if (!ref.current.contains(e.target) && !anchor.contains(e.target)) onClose() }
    const onKey = (e) => { if (e.key === 'Escape') { onClose(); anchor.focus({ preventScroll: true }) } }
    // Фокус забрало окно поверх страницы — меню закрывается и на «⋮» его не возвращает.
    // Меню уже убрано со страницы (фокус переносит сама доска) — закрывать нечего.
    const onFocus = (e) => { if (ref.current && !ref.current.contains(e.target) && e.target.closest('[aria-modal="true"]')) onClose() }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    document.addEventListener('focusin', onFocus)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
      document.removeEventListener('focusin', onFocus)
    }
  }, [anchor, onClose])
  // Как у настоящего меню: к моменту действия фокус уже снова на «⋮».
  // follow — действие переносит или убирает карточку: фокус должен пойти за ней.
  const act = (run, follow) => () => {
    onClose()
    anchor.focus({ preventScroll: true })
    if (follow) followItem()
    run(item.id)
  }
  return createPortal(
    <div
      ref={ref} className="demo-menu" role="menu" aria-label={`Действия: ${item.title}`} data-anchor={anchor.getAttribute('aria-label')}
      style={{ top: Math.min(rect.bottom + 4, window.innerHeight - 260), left: Math.max(8, rect.right - 220) }}
    >
      <p>Меню карточки {item.id}</p>
      <button type="button" role="menuitem" onClick={act((id) => onMove(id, 'work'), true)}>В «работу»</button>
      <button type="button" role="menuitem" onClick={act((id) => onMove(id, 'queue', 'end'), true)}>В конец очереди</button>
      <button type="button" role="menuitem" onClick={act((id) => onMove(id, 'folded'), true)}>В свёрнутую</button>
      <button type="button" role="menuitem" onClick={act(onRemove, true)}>Удалить</button>
      {/* Действие ушло на запись: данные сменит тест, позже. */}
      <button type="button" role="menuitem" onClick={act(() => {}, true)}>Запрос в пути</button>
      <button type="button" role="menuitem" onClick={act(onReject, true)}>Перенос с отказом</button>
      <button type="button" role="menuitem" onClick={act((id) => { onMove(id, 'work'); onWindow(id) }, true)}>В «работу» с окном</button>
      <button type="button" role="menuitem" onClick={act(onWindow, false)}>Открыть окно</button>
    </div>,
    document.body,
  )
}

const FLAGS = [
  ['canMove', 'переносить можно', true],
  ['canPlace', 'расставлять можно', true],
  ['waiting', 'перенос пишется', false],
  ['fill', 'на всю высоту', false],
  ['shared', 'колонки делят ряд', false],
  ['pair', 'только две колонки', false],
  ['caption', 'подписи карточек другие', false],
  ['noTitle', 'название не помечено', false],
  ['odd', 'переносить только нечётные', false],
  ['actionOff', 'действие колонки выключено', false],
  ['pageRules', 'стили страницы после доски', false],
  ['uiWork', 'внутри раздела .ui-work', false],
  ['plainWindow', 'окно без aria-modal', false],
  ['mounted', 'доска на странице', true],
]
const STYLES = `
.demo-card { content-visibility: auto; contain-intrinsic-size: auto 4rem; padding: 0.3125rem 0.5rem; border: 1px solid var(--border-color);
  border-radius: 8px; background: var(--bg-secondary); color: var(--text-primary); font-size: var(--ui-th); line-height: var(--ui-th-lh); }
.demo-card__main { display: flex; gap: 0.375rem; }
.demo-card__title { flex: 1; min-width: 0; padding: 0; border: 0; background: none; color: inherit; font: inherit; text-align: left; cursor: inherit; }
.demo-card__more { border: 0; background: none; color: inherit; cursor: pointer; }
.demo-card input { margin-left: 0.5rem; }
.demo-menu { position: fixed; z-index: 1300; display: grid; width: 13.75rem; padding: 0.25rem; border: 1px solid var(--border-color);
  border-radius: 8px; background: var(--bg-secondary); color: var(--text-primary); }
.demo-menu p { margin: 0.25rem 0.5rem; }
.demo-window { position: fixed; inset: 0; z-index: 1350; display: flex; align-items: center; justify-content: center; gap: 0.5rem; flex-wrap: wrap;
  background: rgba(15, 23, 42, 0.45); }
.demo-board__head { display: flex; flex-wrap: wrap; align-items: center; gap: 0.5rem 1rem; padding: 0.5rem; }
/* Как у настоящей страницы-колонки (.doc-check-page.is-board > *): тот же вес и позже стилей доски. */
.demo-frame.is-page > * { flex: none; }
`

export default function BoardDemo() {
  const [lanes, setLanes] = useState(initialLanes)
  const [sorts, setSorts] = useState({ date: 'newest' })
  const [collapsed, setCollapsed] = useState({ folded: true })
  const [flags, setFlags] = useState(() => Object.fromEntries(FLAGS.map(([key, , on]) => [key, on])))
  const [boardKey, setBoardKey] = useState('a')
  const [windowFor, setWindowFor] = useState(null)
  const [notice, setNotice] = useState(false) // окно всей страницы: доска о нём не знает (covered не задаётся)
  const [log, setLog] = useState([])
  const ref = useRef(null)
  if (!window.__drops) { window.__drops = []; window.__opened = [] }
  // Сколько раз запускались эффекты: в StrictMode — дважды.
  useEffect(() => { window.__demoMounts = (window.__demoMounts || 0) + 1 }, [])

  const flag = useCallback((key, on) => setFlags((prev) => ({ ...prev, [key]: on })), [])
  useEffect(() => {
    window.__boardDemo = {
      board: () => ref.current,
      lanes: () => lanes,
      flag,
      notice: setNotice,
      window: setWindowFor,
      boardKey: setBoardKey,
      move: (id, column, place = 'none') => setLanes((prev) => moved(prev, id, column, place)),
      remove: (id) => setLanes((prev) => withoutItem(prev, id)),
      change: (id, patch) => setLanes((prev) => Object.fromEntries(Object.entries(prev)
        .map(([key, lane]) => [key, lane.some((x) => x.id === id) ? lane.map((x) => (x.id === id ? { ...x, ...patch } : x)) : lane]))),
    }
  }, [lanes, flag])

  const move = (id, column, place = 'none') => setLanes((prev) => moved(prev, id, column, place))
  const lanesShown = flags.pair ? LANES.filter((lane) => lane.key === 'queue' || lane.key === 'date') : LANES
  const columns = lanesShown.map((lane) => {
    const mode = sorts[lane.key] || 'manual'
    return {
      key: lane.key,
      label: lane.label,
      color: lane.color,
      items: sortedLane(lanes[lane.key], mode),
      rev: `${flags.caption ? 'другие' : ''}${flags.noTitle ? ' без названия' : ''}`,
      droppable: lane.droppable,
      collapsible: lane.collapsible,
      collapsed: !!collapsed[lane.key],
      expandLabel: `Развернуть «${lane.label}», записей: ${lanes[lane.key].length}`,
      sort: lane.sorted ? { mode, hint: `Порядок: ${SORT_NAME[mode]}. Нажмите — ${SORT_NAME[NEXT_SORT[mode]]}`, text: SORT_TEXT[mode] } : undefined,
      // Кнопки собираются заново на каждый вывод — как у настоящей страницы.
      actions: lane.key === 'work' ? [
        lanes.work.length > 0 && {
          key: 'clear', label: 'Убрать все карточки', icon: '×', disabled: flags.actionOff, onClick: (key) => setLanes((prev) => ({ ...prev, [key]: [] })),
        },
        {
          key: 'add', label: 'Добавить карточку', icon: '+', tone: 'accent', end: true,
          onClick: (key) => setLanes((prev) => ({ ...prev, [key]: [...make(406 + prev[key].length, 1, () => 1), ...prev[key]] })),
        },
      ] : undefined,
    }
  })
  const placeByDate = (column, item) => {
    const compare = COMPARE[sorts[column]]
    return sortedLane(lanes[column], sorts[column]).find((x) => x.id !== item.id && compare(item, x) < 0) || null
  }
  const onDrop = (drop) => {
    window.__drops.push(drop)
    setLog((prev) => [...prev, JSON.stringify(drop)])
    move(drop.id, drop.column, drop.place)
  }
  // Отказ записи: карточка переехала и через мгновение вернулась.
  const reject = (id) => {
    const before = lanes
    move(id, 'work')
    setTimeout(() => setLanes(before), 300)
  }

  return (
    <section data-stand-block="board" style={{ justifySelf: 'stretch', minWidth: 0 }}>
      <style>{STYLES}</style>
      <header className="demo-board__head" data-demo="head" onPointerDown={(e) => ref.current?.panFrom(e)}>
        <strong>Доска</strong>
        {FLAGS.map(([key, text]) => (
          <label key={key}><input type="checkbox" data-demo={key} checked={flags[key]} onChange={(e) => flag(key, e.target.checked)} /> {text}</label>
        ))}
        <button type="button" data-demo="boardKey" onClick={() => setBoardKey((k) => (k === 'a' ? 'b' : 'a'))}>Набор колонок: {boardKey}</button>
      </header>
      {flags.mounted && (
        <div
          data-demo="frame" className={['demo-frame', flags.pageRules && 'is-page', flags.uiWork && 'ui-work'].filter(Boolean).join(' ')}
          style={{ display: 'flex', flexDirection: 'column', height: flags.fill ? '40rem' : 'auto' }}
        >
          <Board
            ref={ref}
            label="Доска стенда"
            columns={columns}
            getId={(item) => item.id}
            renderCard={(item, { openMenu, titleProps }) => (
              <DemoCard item={item} caption={flags.caption ? ' (новая подпись)' : ''} openMenu={openMenu} titleProps={flags.noTitle ? {} : titleProps} />
            )}
            renderMenu={(props) => (
              <DemoMenu {...props} onMove={move} onReject={reject} onWindow={setWindowFor}
                onRemove={(id) => setLanes((prev) => withoutItem(prev, id))} />
            )}
            boardKey={boardKey}
            pageSize={20}
            canMove={flags.odd ? (item) => flags.canMove && item.id % 2 === 1 : flags.canMove}
            canPlace={flags.canPlace}
            waiting={flags.waiting}
            covered={windowFor !== null}
            placeByDate={placeByDate}
            seenOf={(item) => item.mark}
            onDrop={onDrop}
            onSortChange={(key) => setSorts((prev) => ({ ...prev, [key]: NEXT_SORT[prev[key] || 'manual'] }))}
            onCollapsedChange={(key, on) => setCollapsed((prev) => ({ ...prev, [key]: on }))}
            scrollKey={`stand:board:${boardKey}`}
            columnWidth={flags.shared ? { min: '16rem', max: '30rem' } : '19rem'}
            fill={flags.fill}
          />
        </div>
      )}
      <ol data-demo="log" aria-label="Значения onDrop">
        {log.map((line, i) => <li key={i}>{line}</li>)}
      </ol>
      {windowFor !== null && (
        <div className="demo-window" role="dialog" aria-modal={flags.plainWindow ? undefined : 'true'} aria-label="Окно стенда">
          <button type="button" data-demo="window-move" onClick={() => move(windowFor, 'work')}>Перенести карточку</button>
          <button type="button" data-demo="window-close" onClick={() => setWindowFor(null)}>Закрыть окно</button>
        </div>
      )}
      {notice && (
        <div className="demo-window" role="dialog" aria-modal="true" aria-label="Оповещение">
          <button type="button" data-demo="notice-close" autoFocus onClick={() => setNotice(false)}>Закрыть оповещение</button>
        </div>
      )}
    </section>
  )
}
