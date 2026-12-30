import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import Discussion from '../discussion/Discussion'
import { blockStrayDrop } from '../discussion/blockStrayDrop'
import { confirmDropDraft, draftKey } from '../discussion/draftStore'
import { Tabs, tabPanelProps } from '../../shared/ui/tabs'
import { keepTab } from '../../utils/keepTab'
import { EnteredContext, useAbove, useAboveStore } from './windowsAbove'
import './requestWindow.css'

// Окно заявки — одно для «Заявок на проверку ДП/ДС» (DocCheckDetailModal) и «Заявок на ДС» (DcRequestWindow). Страница передаёт
// содержимое, тексты, права и то, куда вернуть фокус; окно держит затемнение и разметку диалога, шапку, вкладки, клавиши, щелчок
// мимо, вопрос о неотправленном, выключенность под окнами поверх, фокус и колонку переписки.
//
// Вкладки: «Общая» (children) остаётся в DOM скрытой — в ней переписка с набранным; остальные (panel — содержимое выбранной)
// строятся при показе. talk — пропсы Discussion справа на «Общей» (null — переписки нет); split — «Общая» из двух частей, каждая
// со своей прокруткой. footer(close) — полоса действий внизу; close — то же закрытие, что «×».
//
// Клавиши. Открытый список или меню (data-popup) — Escape и щелчок мимо их. Дальше — окна поверх (windowsAbove.js): со своими
// клавишами окно не трогает ничего, окну с вводом держит фокус и Tab. Дальше — чужое модальное окно (оповещение, вход): тоже не
// трогает. Иначе Escape и щелчок мимо закрывают: но пока на «Общей» есть неотправленное сообщение или несохранённое (guardEntered:
// ссылка Larix, правка имени файла), окно молча остаётся — набранное на виду; на других вкладках спрашивает, как «×».

// Списки и меню поверх окна (список фильтра, меню «.md», ActionMenu).
const ABOVE = '[data-popup]'
// Другое модальное окно поверх (не внутри этого и не вокруг него), и оно на экране.
const foreignModal = (node) => [...document.querySelectorAll('[aria-modal="true"]')]
  .some(m => !node.contains(m) && !m.contains(node) && m.getClientRects().length > 0)

export function Box({ title, aside, className = '', children }) {
  return (
    <section className={`dc-box ${className}`.trim()}>
      <h4 className="dc-box-head">{title}{aside != null && <span className="dc-box-aside">{aside}</span>}</h4>
      {children}
    </section>
  )
}

// Строка «подпись — значение».
export function Row({ label, className, children }) {
  return <div className="dc-row-kv"><dt>{label}</dt><dd className={className}>{children}</dd></div>
}

export default function RequestWindow({
  requestId, title, sub, className = '', hostClassName = null, actions = null, actionsClassName = null,
  tabs, tab, onTab, tabsAside = null, tabsClassName = '', split = false, talk = null, panel = null, footer = null,
  onClose, returnFocus = null, guardEntered = false, onEnteredChange = null, children,
}) {
  const ref = useRef(null)
  const titleId = useId()
  const onGeneral = tab === 'general'
  const above = useAbove()
  const store = useAboveStore()
  const covered = above.length > 0
  const count = talk?.comments.length ?? 0

  // Переписка строится при первом показе «Общей»: спрятанной ей некуда прокрутиться к новым сообщениям.
  const [talkShown, setTalkShown] = useState(onGeneral)
  // Сообщения, пришедшие, пока «Общая» была спрятана: переписка не прокручивается без показа. При возвращении показываем её конец,
  // а когда первое из пришедших там не видно — его у верха списка, как Discussion черту новых (черта прямо над ним — с неё). Ушли
  // до загрузки — целью черта новых.
  const awayCount = useRef(null) // сколько сообщений было при уходе с «Общей»
  useLayoutEffect(() => {
    const was = awayCount.current
    if (!onGeneral || was === null) return
    awayCount.current = null
    const list = ref.current?.querySelector('.dc-talk-list')
    if (!list || count === was) return
    list.scrollTop = list.scrollHeight
    const first = was ? list.querySelectorAll('.dc-talk-msg')[was] : null
    const mark = list.querySelector('.dc-talk-new-mark')
    const target = !was || mark?.nextElementSibling === first ? mark : first
    if (!target) return
    const top = target.getBoundingClientRect().top - list.getBoundingClientRect().top
    if (top < 0) list.scrollTop += top - 8
  }, [onGeneral, count])
  const select = (key) => {
    if (key === 'general') setTalkShown(true)
    else if (onGeneral && talkShown) awayCount.current = count
    onTab(key)
  }

  // ── Закрытие ──
  const hasDraft = useRef(false)
  const onDraftChange = useCallback((value) => { hasDraft.current = value }, [])
  const entered = useRef(new Set())
  const enteredChange = useRef(onEnteredChange)
  enteredChange.current = onEnteredChange
  const reportEntered = useCallback((id, on) => {
    if (on) entered.current.add(id)
    else entered.current.delete(id)
    enteredChange.current?.(entered.current.size > 0)
  }, [])
  const closeAsking = () => {
    if (entered.current.size && !window.confirm('Закрыть без сохранения?')) return
    // Последним: согласие стирает черновик.
    if (hasDraft.current && !confirmDropDraft(draftKey(talk?.currentUserId, requestId))) return
    onClose()
  }
  const closeQuietly = () => { if (!onGeneral || (!hasDraft.current && !entered.current.size)) closeAsking() }
  const latest = useRef(null)
  latest.current = { closeQuietly, returnFocus }

  // ── Клавиши и фокус ──
  // Где был фокус в этом окне — туда он вернётся, когда закроется окно поверх.
  const inside = useRef(null)

  useEffect(() => {
    ref.current?.focus({ preventScroll: true })
    const onKey = (e) => {
      const node = ref.current
      if (!node || document.querySelector(ABOVE)) return
      const top = store?.get().at(-1)
      if (top) {
        if (e.key === 'Tab' && top.held && top.node.current) keepTab(e, top.node.current)
        return
      }
      if (foreignModal(node)) return
      if (e.key === 'Escape') {
        // Из поля ввода Escape окно не закрывает: набранное ещё не сохранено.
        if (!e.defaultPrevented && !e.target.closest?.('input, textarea')) latest.current.closeQuietly()
        return
      }
      if (e.key === 'Tab') keepTab(e, node)
    }
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('keydown', onKey)
      // Под окном с вводом фокус — его: заявка пропала из списка, пока форма открыта.
      if (!store?.get().some(w => w.held)) latest.current.returnFocus?.(requestId)
    }
  }, [requestId, store])

  // Выбор, на котором стоял фокус, выключается на время записи — фокус остаётся в окне, а не уходит на страницу.
  useEffect(() => {
    const was = inside.current
    if (!covered && was?.disabled && (document.activeElement === was || document.activeElement === document.body)) {
      ref.current?.focus({ preventScroll: true })
    }
  })

  // Закрылось последнее окно поверх — фокус туда, где был. Пока окно поверх, focus() на выключенном ничего не делает.
  useEffect(() => {
    if (!covered) return undefined
    const node = ref.current
    return () => (inside.current?.isConnected ? inside.current : node)?.focus({ preventScroll: true })
  }, [covered])

  // Окно с вводом сверху — фокус в него, если сам не взял.
  const top = above.at(-1)
  const held = top?.held ? top.node : null
  useEffect(() => {
    const dialog = held?.current?.firstElementChild
    if (!dialog || dialog.contains(document.activeElement)) return
    if (!dialog.hasAttribute('tabindex')) dialog.setAttribute('tabindex', '-1')
    dialog.focus({ preventScroll: true })
  }, [held])

  const windowTabs = tabs.map(t => (t.key === 'general' ? { ...t, mounted: true } : t))
  const close = <button type="button" className="modal-close" aria-label="Закрыть" onClick={closeAsking}>×</button>
  const overlay = (
    <div
      className="modal-overlay" inert={above.some(w => !w.inner) ? '' : undefined}
      onMouseDown={e => {
        if (e.target !== e.currentTarget) return
        // Нажатие на затемнение фокус никуда не уводит — ни из набранного, ни с того, куда его вернуло закрытие.
        e.preventDefault()
        if (!document.querySelector(ABOVE) && !store?.get().length) closeQuietly()
      }}
    >
      <div
        ref={ref} className={`modal dc-detail-modal ${className}`.trim()} role="dialog" aria-modal="true" aria-labelledby={titleId} tabIndex={-1}
        // События из окон в <body> (порталы) сюда тоже всплывают — место внутри окна они не меняют.
        onFocus={(e) => { if (e.currentTarget.contains(e.target)) inside.current = e.target }} {...(split ? blockStrayDrop : null)}
      >
        <div className="modal-header dc-detail-head">
          <div className="dc-detail-heading"><h3 id={titleId}>{title}</h3><p className="dc-detail-sub">{sub}</p></div>
          {actionsClassName ? <div className={actionsClassName}>{actions}{close}</div> : close}
        </div>
        <Tabs className={tabsClassName} tabs={windowTabs} value={tab} onChange={select} label="Разделы заявки" idPrefix={titleId} aside={tabsAside} />
        <div {...tabPanelProps(titleId, 'general')} className={`dc-detail-body${split ? ` dc-general${talk ? ' has-talk' : ''}` : ''}`} hidden={!onGeneral}>
          <div className={split ? 'dc-general-main' : undefined}>{children}</div>
          {talk && talkShown && (
            <aside className="dc-general-talk">
              <Discussion {...talk} active={onGeneral && !covered} onDraftChange={onDraftChange} />
            </aside>
          )}
        </div>
        {/* На этих вкладках может не быть ни одного элемента под Tab — фокус берёт сама вкладка: тогда её листают клавишами. */}
        {!onGeneral && <div key={tab} {...tabPanelProps(titleId, tab)} className="dc-detail-body" tabIndex={0}>{panel}</div>}
        {footer?.(closeAsking)}
      </div>
    </div>
  )

  return (
    <EnteredContext.Provider value={guardEntered ? reportEntered : null}>
      {hostClassName ? <div className={hostClassName}>{overlay}</div> : overlay}
    </EnteredContext.Provider>
  )
}
