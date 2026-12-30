import { useCallback, useMemo, useState } from 'react'
import useDiscussion from '../../../components/discussion/useDiscussion'
import { IconPencil } from '../../../components/icons/ActionIcons'
import RequestWindow from '../../../components/requests/RequestWindow'
import { useAbove } from '../../../components/requests/windowsAbove'
import { dcRequestTalk } from '../../../services/dcRequestTalk'
import { postedChatFiles } from '../../../utils/discussion'

// Окно заявки на ДС — общее окно заявки (components/requests/RequestWindow), вкладки «Общая», «ОКС», «История». На «Общей» слева
// описание и документы, справа этап с реквизитами и расчётная часть — всё правится на месте теми же действиями, что в реестре. oks —
// содержимое вкладки «ОКС», null — вкладки нет (в базе нет колонок); history — список изменений, строится только на своей вкладке;
// initialTab — с какой вкладки открыть. Окна страницы поверх (правка, итог проверки, файл) говорят о себе сами (windowsAbove.js).
// cardId — заявка окна; returnFocus(cardId) — закрытое, окно возвращает фокус: куда, говорит страница.
// talk — обсуждение на «Общей» справа: { currentUserId, readMark, refreshKey, onCounts, onSeen, onOpenFile, about }; null — его нет в
// базе, и окно прежней ширины. left({ chatFiles, talkReady }) получает файлы, отправленные в обсуждении, и прочитано ли оно.
export default function DcRequestWindow({
  cardId, title, sub, onEdit, onClose, returnFocus, left, right, oks = null, history, initialTab = 'general', talk = null,
}) {
  const tabs = [{ key: 'general', label: 'Общая' }, oks && { key: 'oks', label: 'ОКС' }, { key: 'history', label: 'История' }].filter(Boolean)
  const [picked, setPicked] = useState(initialTab)
  const tab = picked === 'oks' && !oks ? 'general' : picked
  const covered = useAbove().length > 0
  const load = useCallback(() => dcRequestTalk.fetchComments(cardId), [cardId])
  const { comments, state, retry, change, unreadAfter } = useDiscussion({
    requestId: cardId, currentUserId: talk?.currentUserId, load, enabled: !!talk, refreshKey: talk?.refreshKey,
    shown: !!talk && !covered && tab === 'general', readMark: talk?.readMark ?? null, onCounts: talk?.onCounts, onSeen: talk?.onSeen,
  })
  const chatFiles = useMemo(() => postedChatFiles(comments), [comments])

  return (
    <RequestWindow
      requestId={cardId} title={title} sub={sub} hostClassName="doc-check-page dcb-window-host" className={`dcb-window${talk ? ' has-talk' : ''}`}
      actionsClassName="dcb-win-actions"
      actions={onEdit && <button type="button" className="dc-mode-toggle" onClick={onEdit}><IconPencil size={14} /><span>Изменить</span></button>}
      tabs={tabs} tab={tab} onTab={setPicked} tabsClassName="dcb-tabs" split={!!talk}
      talk={talk ? {
        service: dcRequestTalk, requestId: cardId, comments, onCommentsChange: change, currentUserId: talk.currentUserId, unreadAfter,
        canWrite: true, state, onRetry: retry, chatFiles: true, onOpenFile: talk.onOpenFile, about: talk.about,
      } : null}
      panel={tab === 'oks' ? oks : history}
      onClose={onClose} returnFocus={returnFocus}
    >
      <div className="dc-info">
        <div className="dc-info-col">{left({ chatFiles, talkReady: !!talk && state === 'ready' })}</div>
        <div className="dc-info-col">{right}</div>
      </div>
    </RequestWindow>
  )
}
