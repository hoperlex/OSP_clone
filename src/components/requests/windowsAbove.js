import { createContext, useContext, useEffect, useId, useLayoutEffect, useSyncExternalStore } from 'react'

// Окна поверх окна заявки (просмотр файла, «.md», Signal, «ИИ-анализ», форма, окна раздела с вводом) сами говорят о себе: страница
// ставит <WindowsAbove> вокруг окна заявки и этих окон, окно заявки читает список (RequestWindow) и пока в нём кто-то есть не
// слушает Escape и щелчок мимо. Без провайдера (форма у кнопки реестра) записи никуда не идут.

// Список окон поверх, от нижнего к верхнему. Запись: held — своих клавиш и фокуса у окна нет (их держит окно заявки); node — ref
// такого окна; inner — окно внутри самого окна заявки: его выключать нельзя.
export function createAboveStore() {
  let list = []
  const watchers = new Set()
  const set = (next) => { list = next; watchers.forEach(fn => fn()) }
  return {
    add(entry) {
      set([...list, entry])
      return () => set(list.filter(e => e !== entry))
    },
    get: () => list,
    subscribe(fn) { watchers.add(fn); return () => watchers.delete(fn) },
  }
}

export const AboveContext = createContext(null)
// В окне заявки есть набранное, но не сохранённое (ссылка Larix, правка имени файла): отмечает само поле (useEntered).
export const EnteredContext = createContext(null)

const NONE = []
const noWatch = () => () => {}
const none = () => NONE

export function useAbove() {
  const store = useContext(AboveContext)
  return useSyncExternalStore(store?.subscribe || noWatch, store?.get || none)
}
export const useAboveStore = () => useContext(AboveContext)

export function useWindowAbove({ active = true, held = false, node = null, inner = false } = {}) {
  const store = useContext(AboveContext)
  useLayoutEffect(() => {
    if (!store || !active) return undefined
    return store.add({ held, node, inner })
  }, [store, active, held, node, inner])
}

export function useEntered(on) {
  const report = useContext(EnteredContext)
  const id = useId()
  useEffect(() => {
    if (!report || !on) return undefined
    report(id, true)
    return () => report(id, false)
  }, [report, on, id])
}
