import { useEffect, useRef, useState } from 'react'
import { db } from '../../api'
import { IconCheck, IconClose, IconPencil, IconPlus, IconTrash } from '../icons/ActionIcons'
import { useEntered } from '../requests/windowsAbove'

// Блок «Larix» карточки заявки: одна строка со ссылкой, правится прямо здесь (миграция 20270416). Читает и пишет свою колонку
// сам: без миграции блока нет, остальная карточка работает.
export default function DocCheckLarix({ requestId, canEdit, refreshKey, onSaved }) {
  const [url, setUrl] = useState(undefined) // undefined — не прочитано или колонки нет
  const [draft, setDraft] = useState('')
  const [editing, setEditing] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  // Окно могли закрыть или сменить, пока ссылка пишется: тогда отказ показать негде, кроме сообщения.
  const alive = useRef(false)
  useEffect(() => {
    alive.current = true
    return () => { alive.current = false }
  }, [])

  useEffect(() => {
    let cancelled = false
    db.from('doc_check_requests').select('larix_url').eq('id', requestId).maybeSingle()
      .then(({ data, error: e }) => {
        if (cancelled) return
        if (e) { console.warn('Не удалось прочитать ссылку Larix:', e.message); return }
        setUrl(data?.larix_url || '')
      })
    return () => { cancelled = true }
  }, [requestId, refreshKey])

  // Набранная и не сохранённая ссылка: окно заявки не закроется от Escape и щелчка мимо, «×» спросит. Уже пишется — не
  // спрашиваем; отказ — снова несохранённая.
  useEntered(canEdit && !busy && (editing || !url) && !!draft.trim() && draft.trim() !== url)

  if (url === undefined || (!url && !canEdit)) return null

  const save = async (value) => {
    setBusy(true)
    setError('')
    const { data, error: e } = await db.from('doc_check_requests')
      .update({ larix_url: value || null }).eq('id', requestId).select('id')
    setBusy(false)
    if (e || !data?.length) {
      const reason = e?.message || 'нет права на изменение'
      if (alive.current) setError(`Не сохранено: ${reason}`)
      else alert(`Ссылка Larix не сохранена: ${reason}`)
      return
    }
    setUrl(value)
    setDraft('')
    setEditing(false)
    onSaved?.()
  }
  const submit = () => { if (!busy && draft.trim()) save(draft.trim()) }
  // Ссылка кликабельна всегда: без «http(s)://» — дописываем https (другая схема, в том числе javascript:, не исполнится).
  const href = /^https?:\/\//i.test(url) ? url : `https://${url}`
  const showInput = canEdit && (editing || !url)

  return (
    <section className="dc-box dc-larix">
      <h4 className="dc-box-head">Larix</h4>
      {showInput ? (
        <div className="dc-larix-row">
          <input type="text" value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="Вставьте ссылку" aria-label="Ссылка Larix"
            onKeyDown={(e) => { if (e.key === 'Enter') submit() }} />
          <button type="button" onClick={submit} className="dc-icon-btn dc-file-btn" disabled={busy || !draft.trim()} title={url ? 'Сохранить' : 'Добавить'} aria-label={url ? 'Сохранить ссылку' : 'Добавить ссылку'}>
            {url ? <IconCheck size={15} /> : <IconPlus size={15} />}
          </button>
          {url && (
            <button type="button" className="dc-icon-btn dc-file-btn" disabled={busy} title="Отмена" aria-label="Отмена" onClick={() => { setEditing(false); setError('') }}>
              <IconClose size={15} />
            </button>
          )}
        </div>
      ) : (
        <div className="dc-larix-row">
          <span className="dc-larix-link">
            <a href={href} target="_blank" rel="noopener noreferrer" title={url}>{url}</a>
          </span>
          {canEdit && (
            <button type="button" className="dc-icon-btn dc-file-btn" disabled={busy} title="Заменить" aria-label="Заменить ссылку" onClick={() => { setDraft(url); setEditing(true) }}>
              <IconPencil size={15} />
            </button>
          )}
          {canEdit && (
            <button type="button" className="dc-icon-btn dc-file-btn dc-file-del" disabled={busy} title="Удалить" aria-label="Удалить ссылку" onClick={() => save('')}>
              <IconTrash size={15} />
            </button>
          )}
        </div>
      )}
      {error && <p className="dc-box-text dc-larix-error" role="alert">{error}</p>}
    </section>
  )
}
