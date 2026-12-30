import { IconFilter, IconSearch } from '../icons/ToolbarIcons'
import IconTile from '../IconTile'
import { Segmented } from '../../shared/ui/segmented'
import './RequestsHeader.css'

const VIEW_OPTIONS = [{ value: 'board', label: 'Доска' }, { value: 'list', label: 'Реестр' }]

// «Доска | Реестр».
export function ViewSwitch({ view, onChange }) {
  return <Segmented className="dc-views" label="Вид" options={VIEW_OPTIONS} value={view} onChange={onChange} />
}

// Шапка списка заявок — две низкие строки: название, вид, поиск и действия; под ними фильтры. Обе строки — без общей обёртки:
// они прямые дети корня страницы. children — то, что стоит между ними.
// foldableActions — кнопки, которые на телефоне уходят под «Фильтры» (первыми в строке фильтров), на компьютере стоят в шапке;
// foldableClassName — класс страницы для их ряда на телефоне. actions — кнопки, которые видны в шапке всегда. На телефоне
// вместо строки фильтров — «Фильтры» (filtersCount — сколько выбрано); открыта ли она, решает страница. lead и note — то, что
// стоит в строке до фильтров и после «Сбросить»; «Сбросить» есть, пока передан onReset. onPointerDown — нажатие на обе строки
// (ДП/ДС двигает им доску).
export default function RequestsHeader({
  isPhone, tone, icon: Icon, title, view, onView,
  search, onSearch, searchHint, searchLabel,
  foldableActions, actions, addLabel, onAdd,
  filtersOpen, onToggleFilters, filtersCount, filters, lead, note, onReset,
  onPointerDown, foldableClassName, children,
}) {
  return (
    <>
      <div className="page-header dc-head" onPointerDown={onPointerDown}>
        <h2>
          {/* Тон тот же, что у пункта меню, — раздел узнаётся по цвету. */}
          <IconTile tone={tone} className="page-icon-tile"><Icon /></IconTile>
          {title}
        </h2>
        <ViewSwitch view={view} onChange={onView} />
        <div className="dc-search-wrap">
          <IconSearch size={15} />
          <input
            type="search"
            className="dc-search"
            aria-label={searchLabel}
            placeholder={isPhone ? 'Поиск заявок' : searchHint}
            value={search}
            onChange={(e) => onSearch(e.target.value)}
          />
        </div>
        <div className="dc-header-actions">
          {!isPhone && foldableActions}
          {isPhone && (
            <button
              type="button"
              className={`dc-mode-toggle dc-filters-btn${filtersOpen ? ' is-active' : ''}`}
              aria-expanded={filtersOpen}
              onClick={onToggleFilters}
            ><IconFilter size={15} />Фильтры{filtersCount > 0 ? ` (${filtersCount})` : ''}</button>
          )}
          {actions}
          {onAdd && <button type="button" className="btn-primary dc-new-btn" onClick={onAdd}>{addLabel}</button>}
        </div>
      </div>

      {children}

      {(!isPhone || filtersOpen) && (
        <div className="dc-toolbar" onPointerDown={onPointerDown}>
          {isPhone && <div className={foldableClassName ? `dc-toolbar-modes ${foldableClassName}` : 'dc-toolbar-modes'}>{foldableActions}</div>}
          {lead}
          {filters}
          {onReset && <button type="button" className="dc-reset" onClick={onReset}>Сбросить</button>}
          {note}
        </div>
      )}
    </>
  )
}
