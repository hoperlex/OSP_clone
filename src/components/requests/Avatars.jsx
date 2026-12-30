import { avatarTone, initials } from '../../utils/docCheckHelpers'
import './Avatars.css'

const MAX_SHOWN = 3

// Кружок человека: инициалы, цвет — от id. Имя пишет тот, кто ставит кружок: рядом, в подсказке или для экранного диктора.
export function Avatar({ id, name }) {
  return <span className={`dc-avatar dc-avatar--t${avatarTone(id)}`} aria-hidden="true">{initials(name)}</span>
}

// Люди заявки кружками: первые трое, остальные — «+N». people — [{ key, name }], key — id человека. Полные имена — в подсказке и
// для экранного диктора после слова label; titled — это слово стоит и в подсказке. Никого нет — ничего.
export default function Avatars({ people, label, titled = false }) {
  if (!people.length) return null
  const names = people.map(p => p.name).join(', ')
  const rest = people.length - MAX_SHOWN
  return (
    <span className="dc-avatars" title={titled ? `${label}: ${names}` : names}>
      {people.slice(0, MAX_SHOWN).map(p => <Avatar key={p.key} id={p.key} name={p.name} />)}
      {rest > 0 && <span className="dc-avatar dc-avatar--more" aria-hidden="true">+{rest}</span>}
      <span className="ui-sr-only">{label}: {names}</span>
    </span>
  )
}
