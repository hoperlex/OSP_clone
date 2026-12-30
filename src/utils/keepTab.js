const FOCUSABLE = 'a[href], button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), iframe, [tabindex]:not([tabindex="-1"]):not([data-tab-end])'

// Tab не уходит из окна: с последнего — на первое и обратно.
export function keepTab(e, node) {
  const items = [...node.querySelectorAll(FOCUSABLE)].filter(el => el.offsetParent !== null)
  const first = items[0]
  const last = items[items.length - 1]
  const active = document.activeElement
  // Фокус не на элементе из списка (на самом окне, вне его) — Tab ведёт на первый, Shift+Tab на последний.
  if (!items.includes(active)) { e.preventDefault(); (e.shiftKey ? last : first)?.focus() }
  else if (e.shiftKey && active === first) { e.preventDefault(); last?.focus() }
  else if (!e.shiftKey && active === last) { e.preventDefault(); first?.focus() }
}
