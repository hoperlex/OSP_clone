import { useCallback, useMemo } from 'react'
import { db } from '../../api'
import { fetchAllRows } from '../../utils/fetchAllRows'
import { counterpartyLabeler } from '../../utils/counterpartyIdentity'
import RequestHistory from '../requests/RequestHistory'
import { employeeName } from '../../services/employees'
import {
  DOC_CHECK_COLOR_LABEL,
  DOC_CHECK_PRIORITY_LABEL,
  DOC_CHECK_STATUS_LABEL,
  DOC_TYPE_OPTION,
  FIELD_LABEL,
  fmtDocDate,
  fmtDocDateTime,
  fileCategoryLabel,
  formatBytes,
  requestTenderLabel,
} from '../../utils/docCheckHelpers'

const EVENT_LABEL = {
  created: 'Заявка создана',
  status_changed: 'Смена статуса',
  field_updated: 'Изменение поля',
  soft_deleted: 'Заявка удалена',
  restored: 'Заявка восстановлена',
  archived: 'Заявка в архиве',
  unarchived: 'Заявка возвращена из архива',
  file_attached: 'Файл прикреплён',
  file_removed: 'Файл откреплён',
  file_renamed: 'Файл переименован',
  file_moved: 'Файл перенесён',
  file_replaced: 'Файл заменён',
  // Заявка внесена в «Реестр по договорам» (20270225, «Проверки ДП/ДС» — 20270228); текст с ID документа пишет база.
  contract_created: 'Внесена в реестр',
  // Не внесена: дубль, нет договора для ДС, отказ базы — причину пишет база (20270228).
  registry_skipped: 'Не внесена в реестр',
  // Контрагента заявки сменили, а документ реестра остался с прежним — причину пишет база (20270419).
  registry_party_kept: 'Контрагент в реестре не сменился',
}
const FILE_EVENTS = new Set(['file_attached', 'file_removed', 'file_renamed', 'file_moved', 'file_replaced'])

// Строка истории о файле: что и где (описание пишет база), размер — если он есть.
function fileHistoryText(h) {
  const file = h.new_value || h.old_value || {}
  const size = h.event_type === 'file_attached' || h.event_type === 'file_removed' ? formatBytes(file.size_bytes) : ''
  const text = h.description || [fileCategoryLabel(file.category), file.file_name].filter(Boolean).join(': ')
  return size ? `${text} · ${size}` : text
}

// Значение поля в истории — словами, а не кодом базы. Приоритет и цвет страница больше не показывает и не пишет (18.11.2026),
// но прежние записи истории о них остаются — читаются словами.
function historyValue(field, value, ctx) {
  if (value == null || value === '' || (Array.isArray(value) && !value.length)) return '—'
  if (field === 'assignee_ids') return value.map(id => employeeName(ctx.employees, id)).join(', ')
  if (field === 'psdc_responsible_id') return employeeName(ctx.employees, value)
  if (field === 'labels' || field === 'manual_assignees') return value.join(', ')
  if (field === 'priority') return DOC_CHECK_PRIORITY_LABEL[value] || value
  if (field === 'color') return DOC_CHECK_COLOR_LABEL[value] || value
  if (field === 'doc_type') return DOC_TYPE_OPTION[value] || value
  if (field === 'due_date' || field === 'doc_date') return fmtDocDate(value) || value
  if (field === 'created_at') return fmtDocDateTime(value) || value
  if (field === 'object_id') return ctx.objects.get(value) || 'объект удалён'
  if (field === 'counterparty_id') return ctx.counterparties.get(value) || 'контрагент удалён'
  if (field === 'tender_id') return requestTenderLabel(value, ctx.tenders)
  return String(value)
}

// История заявки на проверку ДП/ДС. Её пишет и база (20270216): файлы, исполнители, ответственный за ПСДЦ. Постранично: потолок
// 1000 строк на ответ. revision растёт после записей окна и формы — список перечитывается.
export default function DocCheckHistory({ requestId, revision, cache, employees, objects, counterparties, tendersById }) {
  const load = useCallback(() => fetchAllRows((from, to) => db
    .from('doc_check_request_audit_log')
    .select('*')
    .eq('request_id', requestId)
    .order('changed_at', { ascending: false })
    .order('id', { ascending: true })
    .range(from, to)), [requestId])
  // Контрагентов — тысячи: собираем только для вкладки истории, и один раз.
  const ctx = useMemo(() => {
    const cpLabel = counterpartyLabeler(counterparties)
    return {
      employees,
      objects: new Map(objects.map(o => [o.id, o.name])),
      counterparties: new Map(counterparties.map(c => [c.id, cpLabel(c)])),
      tenders: tendersById,
    }
  }, [employees, objects, counterparties, tendersById])
  const describe = (h) => {
    const event = h.event_type === 'field_updated' && FIELD_LABEL[h.field_name] ? FIELD_LABEL[h.field_name] : (EVENT_LABEL[h.event_type] || h.event_type)
    const who = h.changed_by_name || 'Неизвестный пользователь'
    if (h.event_type === 'status_changed') {
      return { event, who, before: DOC_CHECK_STATUS_LABEL[h.old_value] || h.old_value || '—', after: DOC_CHECK_STATUS_LABEL[h.new_value] || h.new_value || '—' }
    }
    if (FILE_EVENTS.has(h.event_type)) return { event, who, text: fileHistoryText(h) }
    if (h.event_type === 'field_updated') {
      return { event, who, before: historyValue(h.field_name, h.old_value, ctx), after: historyValue(h.field_name, h.new_value, ctx) }
    }
    return { event, who, text: h.description }
  }
  return <RequestHistory load={load} revision={revision} describe={describe} cache={cache} />
}
