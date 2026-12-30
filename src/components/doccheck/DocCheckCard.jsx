import { memo } from 'react'
import { IconTag } from '../icons/ToolbarIcons'
import { IconCalendar } from '../icons/ActionIcons'
import RequestCard, { CardFiles, CardWhere } from '../requests/RequestCard'
import Avatars from '../requests/Avatars'
import DocCheckCardCounts from './DocCheckCardCounts'
import { assigneePeople } from '../../services/employees'
import {
  CLOSED_DOC_CHECK_STATUSES,
  docTitle,
  dueShort,
  dueState,
  fmtDocDate,
  isConclusion,
  requestIdLabel,
  shownAssigneeIds,
} from '../../utils/docCheckHelpers'

const DUE_TITLE = {
  overdue: 'Срок прошёл',
  today: 'Срок — сегодня',
  soon: 'Срок скоро',
  upcoming: 'Срок',
  closed: 'Срок (заявка завершена)',
}

// Карточка заявки на проверку ДП/ДС на доске — по образцу прежней доски отдела:
// кружок «завершить», заголовок двумя строками — контрагент и документ «ДС № 1 от …» (29.12.2026; примечание — только в окне
// заявки), внизу номер заявки (ID, с 20270123), объект, дата добавления и метки, срок, файлы, сообщения, письмо и кружки
// исполнителей. Цвета и приоритета нет (18.11.2026, решение пользователя). Остальное — в карточке заявки по щелчку.
// Заявка на заключение договора (любого) — светло-фиолетовая карточка, тип — в строке документа (19.11.2026, решение пользователя).
// titleProps — пометка названия для доски: на него встаёт фокус, и за него тащат. onMenu(кнопка «⋮») открывает меню.
// Каркас — общий с «Заявками на ДС» (requests/RequestCard.jsx).
function DocCheckCard({ request, employees, canEdit, onOpen, onToggleDone, onMenu, titleProps }) {
  const done = CLOSED_DOC_CHECK_STATUSES.has(request.status)
  const due = dueState(request)
  const counterparty = request.counterparties?.name
  const doc = docTitle(request)
  const classes = [
    isConclusion(request) ? 'is-dp-conclusion' : '',
    due === 'overdue' ? 'is-overdue' : '',
  ].filter(Boolean).join(' ')

  return (
    <RequestCard
      id={request.id} className={classes} movable={canEdit} done={done} onOpen={onOpen}
      withDone onToggleDone={canEdit ? () => onToggleDone(request) : null}
      titleClassName="dc-card-lines" titleProps={titleProps} onMenu={canEdit ? onMenu : null}
      title={(
        <>
          <span className="dc-card-name" title={counterparty || undefined}>
            {counterparty || 'Без контрагента'}
          </span>
          <span className="dc-card-doc" title={doc}>{doc}</span>
        </>
      )}
      chips={(
        <>
          <CardWhere
            number={request.request_number != null ? requestIdLabel(request) : null}
            numberTitle="Номер заявки — не меняется; поиск: «ID 123»"
            object={request.objects?.name} createdAt={request.created_at} createdTitle="Дата добавления"
          />
          {(request.labels || []).map(l => (
            <span key={l} className="dc-chip dc-chip--label" title={`Метка: ${l}`}>
              <IconTag size={11} />{l}
            </span>
          ))}
          {request.due_date && (
            <span className={`dc-chip dc-due is-${due}`} title={`${DUE_TITLE[due] || 'Срок'}: ${fmtDocDate(request.due_date)}`}>
              <IconCalendar size={11} />{dueShort(request.due_date)}
            </span>
          )}
          <CardFiles count={request.docsCount} />
          <DocCheckCardCounts request={request} />
        </>
      )}
      people={<Avatars people={assigneePeople(shownAssigneeIds(request, employees), employees)} label="Исполнители" />}
    />
  )
}

// memo: на доске сотни карточек, перерисовывается только та, у которой изменились данные (см. mergeRequestCounts).
export default memo(DocCheckCard)
