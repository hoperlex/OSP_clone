import { useEffect, useRef, useState } from 'react'
import { fmtDocDateTime } from '../../utils/docCheckHelpers'

// История заявки, только чтение: один вид для «Заявок на проверку ДП/ДС» (DocCheckHistory) и «Заявок на ДС» (DcHistory). load() —
// строки, новые сверху (функция должна быть устойчивой: сменилась — читаем заново); describe(строка) → { event, before, after, text,
// who }: «было → стало» либо просто текст. Перечитывается при новом revision, прежний список остаётся на экране и при сбое.
// cache — ref, в котором список переживает уход с вкладки. Показать нечего, а чтение не удалось — это сбой, а не «Изменений пока
// нет»: кнопка «Повторить». Стили — .dc-history в DocCheckRequestsPage.css.
export default function RequestHistory({ load, revision = 0, describe, emptyHint = null, cache = null }) {
  const [rows, setRows] = useState(() => cache?.current ?? null) // null — ещё читается или не прочитано
  const [failed, setFailed] = useState(false) // последнее чтение не удалось
  const [attempt, setAttempt] = useState(0)
  const seq = useRef(0)
  useEffect(() => {
    const now = ++seq.current
    load().then(
      (list) => {
        if (now !== seq.current) return
        if (cache) cache.current = list || []
        setRows(list || [])
        setFailed(false)
      },
      (err) => {
        console.warn('Не удалось загрузить историю заявки:', err.message)
        if (now === seq.current) setFailed(true)
      },
    )
  }, [load, revision, attempt, cache])
  const retry = () => { setRows(null); setFailed(false); setAttempt(n => n + 1) }

  if (failed && !rows?.length) {
    return (
      <p className="dc-muted">
        Не удалось загрузить.{' '}
        <button type="button" className="dc-retry" onClick={retry}>Повторить</button>
      </p>
    )
  }
  if (!rows) return <p className="dc-muted">Загрузка…</p>
  if (!rows.length) return <><p className="dc-muted">Изменений пока нет</p>{emptyHint && <p className="dc-muted">{emptyHint}</p>}</>
  return (
    <ul className="dc-history">
      {rows.map((row) => {
        const { event, before, after, text, who } = describe(row)
        return (
          <li key={row.id}>
            <div className="dc-history-head">
              <span className="dc-history-event">{event}</span>
              <span className="dc-history-date">{fmtDocDateTime(row.changed_at)}</span>
            </div>
            {after !== undefined
              ? <div className="dc-history-text"><span className="dc-history-old">{before}</span>{' → '}{after}</div>
              : text ? <div className="dc-history-text">{text}</div> : null}
            <div className="dc-history-who">{who}</div>
          </li>
        )
      })}
    </ul>
  )
}
