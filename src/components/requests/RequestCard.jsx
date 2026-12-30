import PaperclipIcon from '../icons/PaperclipIcon'
import { IconCheck, IconMore } from '../icons/ActionIcons'
import { createdShort, fmtDocDate } from '../../utils/docCheckHelpers'
// Основа подписей .dc-chip — в стилях окна заявки; правила карточки той же силы идут после.
import './requestWindow.css'
import './RequestCard.css'

// Первые подписи карточки — номер, объект и дата добавления — одной неразрывной группой. number — пусто, если номера нет.
export function CardWhere({ number, numberTitle, object, createdAt, createdTitle }) {
  const created = createdShort(createdAt)
  return (
    <span className="dc-card-where">
      {number && <span className="dc-chip dc-chip--id" title={numberTitle}>{number}</span>}
      <span className="dc-chip dc-chip--object" title={object || 'Объект не указан'}>{object || 'Без объекта'}</span>
      {created && <span className="dc-chip dc-chip--created" title={`${createdTitle}: ${fmtDocDate(createdAt)}`}>{created}</span>}
    </span>
  )
}

// Сколько файлов у заявки. Нет файлов — ничего.
export function CardFiles({ count }) {
  if (!(count > 0)) return null
  return <span className="dc-count" title="Файлы заявки"><PaperclipIcon size={12} />{count}</span>
}

// Каркас карточки заявки на доске: строка с названием и «⋮», низ с подписями слева и кружками (people) справа, под ними — свои
// строки страницы (children). Содержимое и классы состояния (className) даёт страница.
// Щелчок по карточке — onOpen(id); кнопки внутри заявку не открывают. titleProps — пометка названия для доски: на него встаёт
// фокус, и за него тащат. withDone — кружок «завершить» слева: без onToggleDone виден, но не нажимается. «⋮» — только с onMenu.
// Классы .dc-card, .dc-card-check и .dc-card-more знают страницы: чтение заявки с нажатия на карточку.
export default function RequestCard({
  id, className, movable, done, onOpen, withDone = false, onToggleDone, titleClassName, title, titleProps, onMenu, chips, people, children,
}) {
  const classes = ['dc-card', className, movable && 'is-movable', done && 'is-done'].filter(Boolean).join(' ')
  const check = done && <IconCheck size={11} />
  return (
    <article className={classes} data-id={id} onClick={() => onOpen(id)}>
      <div className="dc-card-main">
        {withDone && (onToggleDone ? (
          <button
            type="button"
            className="dc-card-check"
            aria-label={done ? 'Вернуть в работу' : 'Завершить'}
            title={done ? 'Вернуть в работу' : 'Завершить'}
            onClick={(e) => { e.stopPropagation(); onToggleDone() }}
          >{check}</button>
        ) : (
          <span className="dc-card-check is-static" aria-hidden="true">{check}</span>
        ))}
        <button type="button" className={titleClassName ? `dc-card-title ${titleClassName}` : 'dc-card-title'} {...titleProps}>
          {title}
        </button>
        {onMenu && (
          <button
            type="button"
            className="dc-card-more"
            aria-label="Действия с заявкой"
            title="Действия"
            onClick={(e) => { e.stopPropagation(); onMenu(e.currentTarget) }}
          ><IconMore size={16} /></button>
        )}
      </div>
      <div className="dc-card-foot">
        <div className="dc-card-chips">{chips}</div>
        {people}
      </div>
      {children}
    </article>
  )
}
