import FilterDropdown from '../FilterDropdown'

// Статус в окне заявки — одно поле с цветом колонки доски, по нажатию — список колонок; выбор пишется сразу. Общее для окон «Заявок
// на проверку ДП/ДС» (DocCheckStatusField) и «Заявок на ДС» (этап, статус СТО, статус ОКС). options — [{ value, label, className? |
// color? }]: цвет колонки классом (dcs-*) или значением. currentClass — класс выбранного, когда его нет среди options (статус вне
// справочника, убранная колонка). inline — внутри строки «подпись — значение». Стили — .dc-status-field в DocCheckRequestsPage.css;
// список рисуется в <body>, поэтому его правила — без корня страницы.
const paint = (color) => (color ? { '--dcs': color } : undefined)
const mark = (className, color) => <span className={`dc-status-mark ${className || ''}`} style={paint(color)} aria-hidden="true" />

export default function StatusField({ name = 'Статус', value, label, options, currentClass, disabled = false, inline = false, onChange }) {
  const current = options.find(o => o.value === value)
  const className = current?.className || currentClass || ''
  // Статус вне справочника (ручная правка в базе) в списке не значится — поле всё равно его называет.
  const text = label || current?.label || value
  return (
    <div className={`dc-status-field${inline ? ' is-inline' : ''}`}>
      <FilterDropdown
        label=""
        keyboardNav
        ariaLabel={`${name}: ${text}`}
        listLabel={name}
        allLabel={text}
        value={value}
        onChange={(next) => { if (next !== value) onChange(next) }}
        options={options}
        formatTrigger={(shown) => <>{mark(className, current?.color)}<span>{shown}</span></>}
        renderOption={(o) => <span className="dc-status-option">{mark(o.className, o.color)}<span>{o.label}</span></span>}
        disabled={disabled}
        className={`dc-status-picker ${className}`}
        style={paint(current?.color)}
      />
    </div>
  )
}
