import { useRef, useState } from 'react'
import { AboveContext, createAboveStore, useWindowAbove } from './windowsAbove'

// Окно заявки и окна, открывающиеся поверх него, — внутри одного списка (windowsAbove.js).
export function WindowsAbove({ children }) {
  const [store] = useState(createAboveStore)
  return <AboveContext.Provider value={store}>{children}</AboveContext.Provider>
}

// Окно поверх со своими клавишами и фокусом: пока оно есть, окно заявки их не трогает. inner — оно внутри окна заявки.
export function Above({ inner = false, children }) {
  useWindowAbove({ inner })
  return children
}

// Затемнение окна раздела с вводом: своих клавиш у таких окон пока нет — фокус и Tab держит окно заявки, по Escape не
// закрывается ни одно из двух.
export function HeldOverlay({ className = 'modal-overlay', children, ...props }) {
  const ref = useRef(null)
  useWindowAbove({ held: true, node: ref })
  return <div ref={ref} className={className} {...props}>{children}</div>
}
