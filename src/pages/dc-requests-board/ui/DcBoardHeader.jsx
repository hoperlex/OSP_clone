import { useState } from 'react'
import { Segmented } from '../../../shared/ui/segmented'
import RequestsHeader from '../../../components/requests/RequestsHeader'
import { IconDcRequest } from '../../../components/icons/NavIcons'
import { BOARD_SETS } from '../model/board'
import './dcBoardHeader.css'

// Шапка доски «Заявок на ДС»: общая шапка списков заявок с «Колонками» и пояснением о переносе в строке фильтров. Кнопки
// раздела (actions) на телефоне — под «Фильтрами».
export default function DcBoardHeader({
  isPhone, view, onView, search, onSearch, actions, onAdd, filters, filtersOn, onReset,
  sets, setKey, onSet, moveNote, deleted,
}) {
  const [open, setOpen] = useState(false)
  return (
    <RequestsHeader
      isPhone={isPhone} tone="coral" icon={IconDcRequest} title="Заявка на ДС" view={view} onView={onView}
      search={search} onSearch={onSearch}
      searchHint="Поиск: контрагент, № ДС, объект, работы…"
      searchLabel="Поиск по номеру заявки, объекту, контрагенту, номеру ДС и описанию работ"
      modes={actions} modesClassName="dcb-modes" onAdd={onAdd} addLabel={isPhone ? '+ Заявка' : '+ Добавить заявку'}
      filtersOpen={open} onToggleFilters={() => setOpen(o => !o)} filtersCount={filtersOn} filters={filters}
      onReset={filtersOn > 0 ? onReset : null} toolbarClassName="dcb-toolbar"
      lead={!deleted && (
        <div className="dcb-by">
          <span id="dcb-by-label">Колонки:</span>
          <Segmented
            size="sm" stretch={isPhone} labelledBy="dcb-by-label" value={setKey} onChange={onSet}
            options={sets.map(key => ({ value: key, label: BOARD_SETS[key].label }))}
          />
        </div>
      )}
      note={!deleted && moveNote && <span className="dcb-note">{moveNote}</span>}
    />
  )
}
