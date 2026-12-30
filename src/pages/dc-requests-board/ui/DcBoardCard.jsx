import { memo } from 'react'
import RequestCard, { CardFiles, CardWhere } from '../../../components/requests/RequestCard'
import Avatars from '../../../components/requests/Avatars'
import DiscussionCounter from '../../../components/discussion/DiscussionCounter'
import { amountDelta } from '../../../utils/dcRequestAmounts'
import { formatAmount } from '../../../utils/money'
import { BOARD_SETS, columnOf } from '../model/board'

// Копейки — только если они есть: на карточке важен порядок суммы.
const rub = v => formatAmount(Number(v)).replace(/,00$/, '')
const has = v => v != null && v !== ''
const pctText = pct => `${pct > 0 ? '+' : '−'}${Math.abs(pct).toFixed(2).replace('.', ',')}%`

// Одна строка суммы: что подал подрядчик и что согласовано. Все пять сумм — в окне заявки.
function Sum({ req }) {
  const { amount_before: before, amount_contractor: asked, amount_after: agreed } = req
  if (has(asked) && has(agreed)) {
    const delta = amountDelta(asked, agreed)
    return (
      <div className="dcb-sum" title="ДС подрядчика → Согласовано ДС ОСП">
        <span>{rub(asked)} →</span><b>{rub(agreed)} ₽</b>
        {!!delta?.change && delta.pct != null && <em className={delta.pct > 0 ? 'is-up' : 'is-down'}>{pctText(delta.pct)}</em>}
      </div>
    )
  }
  const [label, value] = has(agreed) ? ['Согласовано', agreed] : has(asked) ? ['ДС подрядчика', asked] : ['Было ПСДЦ', before]
  return has(value) ? <div className="dcb-sum"><span>{label}</span><b>{rub(value)} ₽</b></div> : null
}

// Свойства карточки — простые значения и устойчивые функции: memo не перерисовывает неизменившиеся.
// Карточка заявки: контрагент и № ДС с описанием, номер, объект, дата, файлы, сообщения обсуждения, ответственный; под ними сумма и статусы (tracks —
// наборы, что есть в базе), кроме того, по которому сейчас стоят колонки. Остальное — в окне заявки по щелчку.
// titleProps — пометка названия для доски: на него встаёт фокус, и за него тащат. onMenu(кнопка «⋮») открывает меню.
function DcBoardCard({ req, setKey, title, respKey, respName, filesCount, messages, unread, canMove, tracks, onOpen, onMenu, titleProps }) {
  const done = setKey === 'stage' && req.status === 'completed'
  const otherSets = tracks.filter(key => key !== setKey)
  return (
    <RequestCard
      id={req.id} className="dcb-card" movable={canMove} done={done} onOpen={onOpen} titleProps={titleProps} onMenu={onMenu}
      title={<><span className="dc-card-name">{title}</span>{req.works_description && <span className="dc-card-notes"> {req.works_description}</span>}</>}
      chips={(
        <>
          <CardWhere
            number={<>№ {req.requestNo}</>} numberTitle="Номер заявки"
            object={req.objects?.name} createdAt={req.created_at} createdTitle="Создана"
          />
          <CardFiles count={filesCount} />
          <DiscussionCounter messages={messages} unread={unread} />
        </>
      )}
      people={<Avatars people={respName ? [{ key: respKey, name: respName }] : []} label="Ответственный" titled />}
    >
      <Sum req={req} />
      {otherSets.length > 0 && (
        <div className="dcb-tracks">
          {otherSets.map(key => {
            const col = columnOf(BOARD_SETS[key], req)
            return (
              <span key={key} className="dcb-track" title={`${BOARD_SETS[key].label}: ${col.label}`}>
                <i style={{ background: col.color }} aria-hidden="true" /><span>{BOARD_SETS[key].track}:</span> <b>{col.short}</b>
              </span>
            )
          })}
        </div>
      )}
    </RequestCard>
  )
}

export default memo(DcBoardCard)
