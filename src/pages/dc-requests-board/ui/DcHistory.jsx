import { useCallback } from 'react'
import { db } from '../../../api'
import RequestHistory from '../../../components/requests/RequestHistory'
import { fetchAllRows } from '../../../utils/fetchAllRows'

const EVENT_LABEL = {
  created: 'Создание',
  status_changed: 'Смена статуса',
  field_updated: 'Изменение поля',
  soft_deleted: 'В «Удаленные»',
  restored: 'Восстановление',
  file_attached: 'Файл прикреплён',
  file_replaced: 'Файл заменён',
  file_removed: 'Файл откреплён',
  file_moved: 'Файл перенесён',
}
const EMPTY_HINT = 'История ведётся с момента подключения этой функции — более ранние изменения не фиксировались.'
// Описание «Поле: было → стало» (его пишет страница) показывается как «было → стало» под именем поля — так же, как в окне ДП/ДС.
const CHANGE = /^([^:→]+): ([^→]*) → ([^→]*)$/s

function describe(ev) {
  const event = EVENT_LABEL[ev.event_type] || ev.event_type
  const who = `${ev.changed_by_name || 'без имени'}${ev.changed_by_role ? ` (${ev.changed_by_role})` : ''}`
  const parts = CHANGE.exec(ev.description || '')
  if (parts && (ev.event_type === 'field_updated' || ev.event_type === 'status_changed')) {
    return { event: ev.event_type === 'field_updated' ? parts[1] : event, before: parts[2], after: parts[3], who }
  }
  return { event, text: ev.description || '—', who }
}

// История изменений заявки на ДС (dc_request_audit_log): вкладка «История» окна заявки и отдельное окно реестра — общий блок
// RequestHistory. Постранично: потолок 1000 строк на ответ. revision растёт после каждой новой записи страницы.
export default function DcHistory({ requestId, revision = 0 }) {
  const load = useCallback(() => fetchAllRows((from, to) => db
    .from('dc_request_audit_log')
    .select('*')
    .eq('dc_request_id', requestId)
    .order('changed_at', { ascending: false })
    .order('id', { ascending: true })
    .range(from, to)), [requestId])
  return <RequestHistory load={load} revision={revision} describe={describe} emptyHint={EMPTY_HINT} />
}
