// Фокус на саму доску — только из кода. С постоянным tabindex его забирало бы и нажатие мышью по свободному месту, колонке
// или карточке: PageDown, Home, End, стрелки и пробел переставали бы листать колонку под мышью, а следующая клавиша рисовала
// бы рамку вокруг всей доски.

// Окно браузера потеряло фокус — доска остаётся текущим элементом, атрибут не снимаем.
function release(e) {
  const box = e.currentTarget
  if (document.activeElement === box) return
  box.removeAttribute('tabindex')
  box.removeEventListener('blur', release)
  box.removeEventListener('pointerdown', letGo)
}
// Нажали на доску, пока фокус на ней самой: отдаём его, и нажатие действует как обычно.
function letGo(e) {
  e.currentTarget.blur()
}

export function focusBoard(box) {
  if (!box) return
  box.setAttribute('tabindex', '-1')
  box.addEventListener('blur', release)
  box.addEventListener('pointerdown', letGo)
  box.focus({ preventScroll: true })
}
