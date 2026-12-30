import StatusField from '../requests/StatusField'
import { DOC_CHECK_STATUS_CLASS, DOC_CHECK_STATUS_LABEL } from '../../utils/docCheckHelpers'

// Статус заявки на проверку ДП/ДС (29.12.2026, было девять кнопок столбиком) — общее поле StatusField со статусами раздела.
// Без права правки и у удалённой заявки поле не открывается.
export default function DocCheckStatusField({ status, statuses, disabled, onChange }) {
  // Статус вне справочника (ручная правка в базе) в списке не значится — поле всё равно его называет.
  return (
    <StatusField
      value={status} label={DOC_CHECK_STATUS_LABEL[status] || status} currentClass={DOC_CHECK_STATUS_CLASS[status]}
      options={statuses} disabled={disabled} onChange={onChange}
    />
  )
}
