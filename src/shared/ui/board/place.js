// Расчёт места карточки при переносе. Без React и DOM; все номера карточек здесь — строки, как в атрибутах разметки.

// Первая непоказанная карточка колонки («первые limit»): бросок под последнюю показанную встаёт перед ней. ids — колонка по
// порядку вместе с несомой; несомая из числа показанных места в нём не занимает.
export function firstHidden(ids, draggedId, limit) {
  const at = ids.indexOf(draggedId)
  const rest = ids.filter((id) => id !== draggedId)
  return rest[at >= 0 && at < limit ? limit - 1 : limit] ?? null
}

// Соседка снизу: бросок перед ней — это прежнее место.
export const nextOf = (ids, id) => ids[ids.indexOf(id) + 1] ?? null

// Что значит бросок. null — ничего не изменилось. { place: 'none' } — колонка без мест (по дате, свёрнутая, без права
// расставлять). Иначе beforeId (null — в конец колонки); reveal — колонке показать на одну карточку больше;
// { same, reveal } — карточка уже стоит там, куда её бросили, но скрыта: записывать нечего, только показать.
export function dropPlace({ dropped, from, fromIds, targetIds, draggedId, limit, byDate, canPlace }) {
  const moved = dropped.column !== from
  if (dropped.collapsed || byDate || !canPlace) return moved ? { place: 'none' } : null
  const beforeId = dropped.beforeId ?? firstHidden(targetIds, draggedId, limit)
  // Под последнюю показанную, а порция там уже полная: карточка, которой среди показанных не было, пропала бы с глаз —
  // и когда встаёт перед первой скрытой, и в конце колонки ровно из limit карточек. Не было её там, если она из другой
  // колонки или другой человек переложил её за порцию, пока её несли.
  const at = targetIds.indexOf(draggedId)
  const full = targetIds.filter((id) => id !== draggedId).length >= limit
  const reveal = dropped.beforeId === null && full && !(at >= 0 && at < limit)
  if (!moved && beforeId === nextOf(fromIds, draggedId)) return reveal ? { same: true, reveal } : null
  return { beforeId, reveal }
}

// Где заглушка в колонке, пока карточку несут. undefined — заглушки нет, null — в конце показанных, иначе перед этой карточкой.
// shownIds — показанные карточки колонки без несомой; byDate(), если колонка показана по дате, — перед какой встанет.
export function slotPlace({ column, origin, target, shownIds, byDate, canPlace }) {
  const slot = target || origin
  if (slot.column !== column) return undefined
  // Место перед непоказанной карточкой — в конце показанных.
  const orEnd = (id) => (shownIds.includes(id) ? id : null)
  // Указатель мимо колонок — карточка вернётся на место.
  if (!target) return orEnd(origin.beforeId)
  // Без права расставлять: в своей колонке бросок ничего не меняет, в другой — карточка встанет наверх.
  if (!canPlace && column === origin.column) return undefined
  if (byDate) return orEnd(byDate())
  if (!canPlace) return shownIds[0] ?? null
  return orEnd(target.beforeId)
}
