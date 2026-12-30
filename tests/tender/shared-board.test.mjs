// Доска src/shared/ui/board в браузере: стенд tests/tender/ui, страница /__shared-ui, блок shared-ui-board.jsx. Остальные
// блоки стенда тесты прячут: они шире телефона и к доске не относятся.
// В блоке: «queue» — 45 карточек (номера 1–45), «date» — 25 по дате (101–125), «folded» — свёрнутая (201–203), «locked» —
// не принимает (301–303), «empty» — пустая, «work» — с кнопками в шапке (401–405). Карточки 2 по дате встаёт между 103 и 104.
import { describe, it, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { startStand, browserLaunchOptions, REPO } from './lib/stand.mjs'

const launch = browserLaunchOptions()
const range = (from, to) => Array.from({ length: to - from + 1 }, (_, i) => from + i)
// Высокое окно: два десятка карточек колонки видны целиком, цель броска не уезжает из-под указателя.
const TALL = { width: 1920, height: 2300 }

// Счётчик отрисовок — как в React DevTools: флаг PerformedWork, обход только изменившихся поддеревьев.
function countRenders() {
  window.__renders = { cards: [], columns: [] }
  const walk = (fiber, prev) => {
    if (fiber.flags & 1) {
      if (fiber.type?.name === 'DemoCard') window.__renders.cards.push(fiber.memoizedProps.item.id)
      if (fiber.type?.name === 'BoardColumn') window.__renders.columns.push(fiber.memoizedProps.column)
    }
    if (fiber.child !== prev?.child) {
      for (let c = fiber.child; c; c = c.sibling) walk(c, c.alternate)
    }
  }
  window.__REACT_DEVTOOLS_GLOBAL_HOOK__ = {
    isDisabled: false,
    supportsFiber: true,
    renderers: new Map(),
    inject: () => 1,
    onCommitFiberUnmount: () => {},
    onPostCommitFiberRoot: () => {},
    onCommitFiberRoot: (_, root) => walk(root.current, root.current.alternate),
  }
}

describe('Доска src/shared/ui/board на стенде /__shared-ui', { skip: !launch && 'Нет Chromium/Chrome/Edge', timeout: 600000 }, () => {
  let stand
  let browser

  before(async () => {
    stand = await startStand(REPO)
    browser = await chromium.launch({ ...launch, headless: true })
  })
  after(async () => {
    await browser?.close()
    await stand?.server.close()
  })

  const ready = async (page) => {
    await page.locator('[data-stand-block="board"] .sh-board').waitFor({ timeout: 120000 })
    await page.addStyleTag({ content: '[data-stand="shared-ui"] > :not([data-stand-block="board"]) { display: none !important; }' })
    // Скрытые соседи подняли доску в окно. Карточка с content-visibility получает свою высоту не сразу и не за счётное число
    // кадров — до этого её размер заменитель из contain-intrinsic-size. Ждём, пока станет видимым содержимое первой карточки
    // (именно потомок: сама карточка «видима» всегда).
    await page.waitForFunction(
      () => document.querySelector('.sh-board__body [data-card="1"] .demo-card__main')?.checkVisibility({ contentVisibilityAuto: true }),
      null, { timeout: 15000 },
    ).catch((e) => assert.fail(`карточка стенда не получила свою высоту (content-visibility): ${e.message}`))
  }

  async function open(run, { viewport = TALL, mobile, renders, strict } = {}) {
    const context = await browser.newContext({ locale: 'ru-RU', viewport, ...(mobile ? { hasTouch: true, isMobile: true } : {}) })
    const page = await context.newPage()
    page.setDefaultTimeout(20000)
    const errors = []
    page.on('pageerror', (e) => errors.push(e.message))
    // В StrictMode соседние блоки стенда могут ругаться в консоль своим — из консоли берём только то, что от доски: её имя
    // или путь в тексте (стек React) либо в месте вызова. Брошенные исключения считаются все.
    const fromBoard = (m) => !strict || /Board|sh-board|shared-ui-board|ui\/board\//.test(`${m.text()} ${m.location().url}`)
    page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text()) && fromBoard(m)) errors.push(m.text()) })
    try {
      if (renders) await page.addInitScript(countRenders)
      await page.goto(`${stand.url}?route=/__shared-ui${strict ? '&strict=1' : ''}`)
      await ready(page)
      await run(page)
      assert.deepEqual(errors, [])
    } finally {
      await context.close().catch(() => {})
    }
  }

  const board = (page) => page.locator('.sh-board')
  const column = (page, key) => page.locator(`.sh-board__column[data-column="${key}"]`)
  const card = (page, id) => page.locator(`.sh-board__body [data-card="${id}"]`)
  const title = (page, id) => card(page, id).locator('[data-board-title]')
  const more = (page, key) => column(page, key).locator('.sh-board__more')
  const count = (page, key) => column(page, key).locator('.sh-board__count').first().textContent()
  // Номера показанных карточек колонки по порядку (несомая скрыта и в них не входит).
  const ids = (page, key) => column(page, key).locator('.sh-board__item:not([hidden])').evaluateAll((list) => list.map((el) => Number(el.dataset.item)))
  // Содержимое колонки по порядку вместе с заглушкой и кнопкой.
  const layout = (page, key) => column(page, key).locator('.sh-board__body').evaluate((body) => [...body.children]
    .filter((el) => !el.hidden)
    .map((el) => (el.dataset.item ? Number(el.dataset.item) : el.className.replace('sh-board__', ''))))
  const drops = (page) => page.evaluate(() => window.__drops)
  const flag = async (page, name, on) => { await page.locator(`[data-demo="${name}"]`).setChecked(on) }
  const frames = (page) => page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))))
  const focused = (page) => page.evaluate(() => {
    const el = document.activeElement
    if (el.classList.contains('sh-board')) return 'доска'
    if (el === document.body) return 'страница'
    if (el.hasAttribute('data-board-title')) return `название ${el.closest('[data-card]').dataset.card}`
    return el.getAttribute('aria-label') || el.dataset.demo || el.tagName
  })

  // Нажать на карточке и сдвинуть за порог: карточка «в руке».
  async function lift(page, id) {
    await title(page, id).scrollIntoViewIfNeeded()
    const box = await title(page, id).boundingBox()
    await page.mouse.move(box.x + 30, box.y + 8)
    await page.mouse.down()
    await page.mouse.move(box.x + 40, box.y + 14, { steps: 3 })
    await page.locator('.sh-board__ghost').waitFor()
  }
  // Подвести указатель к цели. Заглушка раздвигает карточки, поэтому ведём и ещё раз, как рука.
  async function over(page, target, at = 0.5) {
    for (let i = 0; i < 3; i += 1) {
      const box = await target.boundingBox()
      await page.mouse.move(box.x + box.width / 2, box.y + box.height * at, { steps: 3 })
      await frames(page)
    }
  }
  async function release(page) {
    await page.mouse.up()
    await frames(page)
  }
  async function drag(page, id, target, at) {
    await lift(page, id)
    await over(page, target, at)
    await release(page)
  }
  const body = (page, key) => column(page, key).locator('.sh-board__body')
  async function menu(page, id, item) {
    await card(page, id).locator('.demo-card__more').click()
    await page.getByRole('menuitem', { name: item, exact: true }).click()
    await frames(page)
  }

  it('первые двадцать и «Показать ещё»: счётчик — по всем, показанное помнится по набору колонок', () => open(async (page) => {
    assert.deepEqual(await ids(page, 'queue'), range(1, 20))
    assert.equal(await count(page, 'queue'), '45')
    assert.equal((await more(page, 'queue').textContent()).trim(), 'Показать ещё 20 · осталось 25')
    assert.equal((await more(page, 'date').textContent()).trim(), 'Показать ещё 5 · осталось 5')
    assert.equal(await more(page, 'work').count(), 0)
    await more(page, 'queue').click()
    assert.equal((await ids(page, 'queue')).length, 40)
    assert.equal((await more(page, 'queue').textContent()).trim(), 'Показать ещё 5 · осталось 5')
    assert.equal((await ids(page, 'date')).length, 20, 'другая колонка — по-прежнему двадцать')
    await page.locator('[data-demo="boardKey"]').click()
    assert.equal((await ids(page, 'queue')).length, 20, 'у другого набора своё')
    await page.locator('[data-demo="boardKey"]').click()
    assert.equal((await ids(page, 'queue')).length, 40)
    await more(page, 'queue').click()
    assert.equal((await ids(page, 'queue')).length, 45)
    assert.equal(await more(page, 'queue').count(), 0)
    assert.equal(await count(page, 'queue'), '45')
  }))

  it('бросок перед карточкой: в своей колонке и из другой — place { before }, номера числами', () => open(async (page) => {
    await drag(page, 3, card(page, 1), 0.2)
    assert.deepEqual(await drops(page), [{ id: 3, column: 'queue', place: { before: 1 }, seen: 'первая' }])
    assert.deepEqual((await ids(page, 'queue')).slice(0, 4), [3, 1, 2, 4])
    await drag(page, 401, card(page, 5), 0.2)
    assert.deepEqual((await drops(page))[1], { id: 401, column: 'queue', place: { before: 5 }, seen: 'первая' })
    assert.deepEqual((await ids(page, 'queue')).slice(2, 6), [2, 4, 401, 5])
    assert.match(await page.locator('[data-demo="log"]').textContent(), /"before":1.*"before":5/)
  }))

  it('под последней карточкой и в пустую колонку — place «end»', () => open(async (page) => {
    await drag(page, 1, card(page, 405), 0.9)
    assert.deepEqual(await drops(page), [{ id: 1, column: 'work', place: 'end', seen: 'первая' }])
    assert.deepEqual(await ids(page, 'work'), [...range(401, 405), 1])
    await drag(page, 2, body(page, 'empty'))
    assert.deepEqual((await drops(page))[1], { id: 2, column: 'empty', place: 'end', seen: 'первая' })
    assert.deepEqual(await ids(page, 'empty'), [2])
    // Своя колонка: не последняя карточка уезжает в конец — это перенос.
    await drag(page, 401, card(page, 1), 0.9)
    assert.deepEqual((await drops(page))[2], { id: 401, column: 'work', place: 'end', seen: 'первая' })
    assert.deepEqual(await ids(page, 'work'), [402, 403, 404, 405, 1, 401])
  }))

  it('place «none»: колонка по дате, свёрнутая полоса и без права расставлять', () => open(async (page) => {
    await drag(page, 7, card(page, 110))
    await lift(page, 8)
    await over(page, column(page, 'folded'))
    assert.equal(await column(page, 'folded').evaluate((el) => el.classList.contains('is-over')), true)
    assert.equal(await column(page, 'folded').locator('.sh-board__slot').count(), 0)
    await release(page)
    await flag(page, 'canPlace', false)
    await drag(page, 9, card(page, 403), 0.2)
    await drag(page, 10, body(page, 'empty'))
    assert.deepEqual(await drops(page), [
      { id: 7, column: 'date', place: 'none', seen: 'первая' },
      { id: 8, column: 'folded', place: 'none', seen: 'первая' },
      { id: 9, column: 'work', place: 'none', seen: 'первая' },
      { id: 10, column: 'empty', place: 'none', seen: 'первая' },
    ])
    assert.equal(await count(page, 'folded'), '4')
  }))

  it('бросок, который ничего не меняет, не сообщается', () => open(async (page) => {
    const before = await ids(page, 'queue')
    await drag(page, 3, card(page, 4), 0.2) // на прежнее место
    await drag(page, 3, card(page, 2), 0.8) // в промежуток над собой
    await drag(page, 405, card(page, 404), 0.9) // последняя — в конец своей колонки
    await drag(page, 103, card(page, 110)) // по дате в своей колонке
    await drag(page, 3, column(page, 'locked')) // колонка не принимает
    await drag(page, 3, page.locator('[data-demo="head"]')) // мимо доски
    await flag(page, 'canPlace', false)
    await drag(page, 3, card(page, 10), 0.2) // без права расставлять в своей колонке
    assert.deepEqual(await drops(page), [])
    assert.deepEqual(await ids(page, 'queue'), before)
    assert.equal(await count(page, 'locked'), '3')
    // Пока несли к полосе, карточку уже перенесли туда же.
    await flag(page, 'canPlace', true)
    await lift(page, 3)
    await page.evaluate(() => window.__boardDemo.move(3, 'folded'))
    await over(page, column(page, 'folded'))
    await release(page)
    assert.deepEqual(await drops(page), [])
    assert.equal(await count(page, 'folded'), '4')
  }))

  it('seen — то, что было на начало переноса, хотя карточка за это время изменилась', () => open(async (page) => {
    await lift(page, 3)
    await page.evaluate(() => window.__boardDemo.change(3, { mark: 'вторая', title: 'Карточка изменена' }))
    await over(page, body(page, 'empty'))
    await release(page)
    assert.deepEqual(await drops(page), [{ id: 3, column: 'empty', place: 'end', seen: 'первая' }])
    await drag(page, 3, body(page, 'work'))
    assert.equal((await drops(page))[1].seen, 'вторая')
  }))

  it('под последней показанной в своей колонке — перед первой скрытой, а не в конец', () => open(async (page) => {
    await drag(page, 3, card(page, 20), 0.9)
    assert.deepEqual(await drops(page), [{ id: 3, column: 'queue', place: { before: 21 }, seen: 'первая' }])
    const now = await ids(page, 'queue')
    assert.equal(now.length, 20)
    assert.equal(now[19], 3)
    assert.equal((await more(page, 'queue').textContent()).trim(), 'Показать ещё 20 · осталось 25')
  }))

  it('из другой колонки под последнюю показанную: перед первой скрытой, колонка показывает на одну больше', () => open(async (page) => {
    await drag(page, 402, card(page, 5), 0.2)
    assert.equal((await ids(page, 'queue')).length, 20, 'между показанными — по-прежнему двадцать')
    const last = (await ids(page, 'queue'))[19]
    assert.equal(last, 19)
    await drag(page, 401, card(page, last), 0.9)
    assert.deepEqual((await drops(page))[1], { id: 401, column: 'queue', place: { before: 20 }, seen: 'первая' })
    const now = await ids(page, 'queue')
    assert.equal(now.length, 21)
    assert.equal(now[20], 401)
    assert.equal((await more(page, 'queue').textContent()).trim(), 'Показать ещё 20 · осталось 26')
    await more(page, 'queue').click()
    assert.deepEqual((await ids(page, 'queue')).slice(20, 22), [401, 20])
  }))

  it('колонка ровно из одной порции: брошенная в конец остаётся на виду', () => open(async (page) => {
    await page.evaluate(() => { for (let id = 21; id <= 45; id += 1) window.__boardDemo.remove(id) })
    await frames(page)
    assert.deepEqual(await ids(page, 'queue'), range(1, 20))
    assert.equal(await more(page, 'queue').count(), 0)
    await drag(page, 401, card(page, 20), 0.9)
    assert.equal((await drops(page))[0].place, 'end')
    assert.deepEqual(await ids(page, 'queue'), [...range(1, 20), 401])
  }))

  it('карточку, пока её несли, переложили за порцию: брошенная под последнюю показанную остаётся на виду', async () => {
    // В конец колонки — страница получает новое место; первой скрытой — она уже на нём, и сообщать нечего.
    for (const [place, written] of [['end', [{ id: 401, column: 'queue', place: { before: 21 }, seen: 'первая' }]], [{ before: 21 }, []]]) {
      await open(async (page) => {
        await lift(page, 401)
        await change(page, 'move', 401, 'queue', place)
        await over(page, more(page, 'queue'))
        await release(page)
        assert.deepEqual(await drops(page), written)
        assert.deepEqual(await ids(page, 'queue'), [...range(1, 20), 401])
        assert.equal((await more(page, 'queue').textContent()).trim(), 'Показать ещё 20 · осталось 25')
      })
    }
  })

  it('доску убрали или сменили набор посреди переноса — жест снят, ничего не записано', () => open(async (page) => {
    // Живой жест забирает Escape себе.
    const escapeTaken = () => page.evaluate(() => {
      const event = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })
      document.body.dispatchEvent(event)
      return event.defaultPrevented
    })
    const leftovers = () => page.locator('.sh-board__ghost, .sh-board__veil, .sh-board__slot, .sh-board.is-dragging').count()
    await lift(page, 1)
    await change(page, 'flag', 'mounted', false)
    assert.equal(await leftovers(), 0)
    assert.equal(await escapeTaken(), false, 'доску убрали')
    await release(page)
    await change(page, 'flag', 'mounted', true)
    await lift(page, 1)
    await change(page, 'boardKey', 'b')
    assert.equal(await leftovers(), 0)
    assert.equal(await escapeTaken(), false, 'другой набор')
    await release(page)
    assert.deepEqual(await drops(page), [])
    await drag(page, 1, card(page, 5))
    assert.equal((await drops(page)).length, 1, 'следующий перенос работает')
  }))

  it('указатель потерян (pointercancel или кнопки уже нет) — перенос отменён', () => open(async (page) => {
    await page.evaluate(() => window.addEventListener('pointerdown', (e) => { window.__pointer = e.pointerId }, true))
    for (const type of ['pointercancel', 'pointermove']) {
      await lift(page, 1)
      await over(page, card(page, 5))
      await page.evaluate((name) => window.dispatchEvent(new PointerEvent(name, { pointerId: window.__pointer, buttons: 0 })), type)
      await frames(page)
      assert.equal(await page.locator('.sh-board__ghost, .sh-board__veil, .sh-board__slot').count(), 0, type)
      await release(page)
    }
    assert.deepEqual(await drops(page), [])
    await drag(page, 1, card(page, 5))
    assert.equal((await drops(page)).length, 1, 'следующий перенос работает')
  }))

  it('canMove функцией: переносятся только разрешённые карточки, право проверяется и в момент броска', () => open(async (page) => {
    await flag(page, 'odd', true)
    const movable = (id) => card(page, id).evaluate((el) => el.parentElement.dataset.movable ?? null)
    assert.deepEqual([await movable(1), await movable(2), await movable(3)], ['true', null, 'true'])
    const box = await title(page, 2).boundingBox()
    await page.mouse.move(box.x + 30, box.y + 8)
    await page.mouse.down()
    await page.mouse.move(box.x + 400, box.y + 100, { steps: 5 })
    await frames(page)
    assert.equal(await page.locator('.sh-board__ghost').count(), 0)
    await release(page)
    await drag(page, 3, body(page, 'empty'))
    assert.deepEqual((await drops(page)).map((d) => d.id), [3])
    await lift(page, 5)
    await over(page, body(page, 'empty'))
    await change(page, 'flag', 'canMove', false)
    await release(page)
    assert.equal((await drops(page)).length, 1, 'право сняли, пока несли')
  }))

  it('выключенное действие колонки не нажимается и включается обратно', () => open(async (page) => {
    const clear = column(page, 'work').getByRole('button', { name: 'Убрать все карточки' })
    await flag(page, 'actionOff', true)
    assert.equal(await clear.isDisabled(), true)
    await clear.click({ force: true })
    await frames(page)
    assert.deepEqual(await ids(page, 'work'), range(401, 405))
    await flag(page, 'actionOff', false)
    await clear.click()
    await frames(page)
    assert.deepEqual(await ids(page, 'work'), [])
  }))

  it('в StrictMode, как в приложении, перенос сообщается один раз и открывает одну лишнюю карточку', () => open(async (page) => {
    assert.equal(await page.evaluate(() => window.__demoMounts), 2, 'эффекты запущены дважды')
    await drag(page, 401, more(page, 'queue'))
    assert.equal((await drops(page)).length, 1)
    assert.deepEqual(await ids(page, 'queue'), [...range(1, 20), 401])
    assert.equal(await page.locator('.sh-board__ghost, .sh-board__veil').count(), 0)
  }, { strict: true }))

  it('взяли последнюю показанную — заглушка стоит в конце показанных', () => open(async (page) => {
    await lift(page, 20)
    assert.deepEqual((await layout(page, 'queue')).slice(-3), [19, 'slot', 'more'])
    await over(page, page.locator('[data-demo="head"]'))
    assert.deepEqual((await layout(page, 'queue')).slice(-3), [19, 'slot', 'more'], 'мимо доски — тоже на месте')
    await release(page)
    assert.deepEqual(await drops(page), [])
    await drag(page, 20, card(page, 19), 0.9)
    assert.deepEqual(await drops(page), [], 'под предпоследнюю — это прежнее место')
  }))

  it('колонка по дате: заглушка по дате; ниже показанных — последней, и число на кнопке растёт', () => open(async (page) => {
    await lift(page, 2)
    await over(page, card(page, 115))
    assert.deepEqual((await layout(page, 'date')).slice(1, 6), [102, 103, 'slot', 104, 105])
    await release(page)
    assert.deepEqual((await ids(page, 'date')).slice(2, 5), [103, 2, 104])
    assert.equal((await more(page, 'date').textContent()).trim(), 'Показать ещё 6 · осталось 6')
    await lift(page, 3)
    await over(page, card(page, 101), 0.2)
    assert.deepEqual((await layout(page, 'date')).slice(-3), [119, 'slot', 'more'])
    await release(page)
    assert.deepEqual((await drops(page))[1], { id: 3, column: 'date', place: 'none', seen: 'первая' })
    assert.equal((await ids(page, 'date')).length, 20)
    assert.equal(await card(page, 3).count(), 0)
    assert.equal((await more(page, 'date').textContent()).trim(), 'Показать ещё 7 · осталось 7')
    assert.equal(await count(page, 'date'), '27')
  }))

  it('кнопки шапки: порядок, свои действия колонки; за них доску не тянут', () => open(async (page) => {
    const sort = column(page, 'queue').locator('.sh-board__sort')
    assert.equal(await sort.getAttribute('data-sort'), 'manual')
    await sort.click()
    assert.equal(await sort.getAttribute('data-sort'), 'newest')
    assert.equal(await sort.getAttribute('aria-label'), 'Порядок: новые сверху. Нажмите — старые сверху')
    assert.equal((await ids(page, 'queue'))[0], 2)
    assert.equal(await column(page, 'folded').locator('.sh-board__sort').count(), 0, 'без sort — без кнопки')
    await column(page, 'work').getByRole('button', { name: 'Добавить карточку' }).click()
    assert.equal(await count(page, 'work'), '6')
    await column(page, 'work').getByRole('button', { name: 'Убрать все карточки' }).click()
    assert.equal(await count(page, 'work'), '0')
    assert.equal(await column(page, 'work').getByRole('button', { name: 'Убрать все карточки' }).count(), 0)
    assert.equal(await column(page, 'work').locator('.sh-board__empty').textContent(), 'Пусто')
  }))

  it('Escape отменяет перенос, и отпускание не открывает карточку; дрогнувшая рука — щелчок', () => open(async (page) => {
    await lift(page, 3)
    await over(page, card(page, 403), 0.2)
    await page.keyboard.press('Escape')
    assert.equal(await page.locator('.sh-board__ghost, .sh-board__slot, .sh-board__veil').count(), 0)
    assert.equal(await board(page).evaluate((el) => el.classList.contains('is-dragging')), false)
    await release(page)
    assert.deepEqual(await drops(page), [])
    assert.deepEqual(await page.evaluate(() => window.__opened), [])
    // Вернулись на ту же карточку и отпустили: для браузера это щелчок по ней, доска его гасит.
    const home = await title(page, 3).boundingBox()
    await lift(page, 3)
    await over(page, card(page, 403), 0.2)
    await page.keyboard.press('Escape')
    await page.mouse.move(home.x + 30, home.y + 8, { steps: 3 })
    await release(page)
    assert.deepEqual(await page.evaluate(() => window.__opened), [], 'после Escape щелчка нет')
    const box = await title(page, 5).boundingBox()
    await page.mouse.move(box.x + 30, box.y + 8)
    await page.mouse.down()
    await page.mouse.move(box.x + 33, box.y + 10)
    assert.equal(await page.locator('.sh-board__ghost').count(), 0, 'меньше порога')
    await release(page)
    assert.deepEqual(await page.evaluate(() => window.__opened), [5])
    await drag(page, 6, card(page, 8), 0.2)
    assert.deepEqual(await page.evaluate(() => window.__opened), [5], 'после переноса щелчка нет')
  }))

  it('копия без id и data-id: по меткам карточки страница находит одну', () => open(async (page) => {
    const marked = () => page.evaluate(() => [document.querySelectorAll('[data-id="1"]').length, document.querySelectorAll('[id="demo-card-1"]').length])
    assert.deepEqual(await marked(), [1, 1])
    await lift(page, 1)
    assert.match(await page.locator('.sh-board__ghost').textContent(), /Карточка 1/)
    assert.deepEqual(await marked(), [1, 1])
    assert.equal(await page.locator('.sh-board__ghost').evaluate((el) => [el, ...el.querySelectorAll('*')].filter((x) => x.id || x.hasAttribute('data-id')).length), 0)
    await page.keyboard.press('Escape')
    await release(page)
    assert.deepEqual(await marked(), [1, 1])
  }))

  it('копия едет за указателем и видна, заглушка — ростом с карточку; за ссылку тащат, за «⋮» и поле — нет', () => open(async (page) => {
    const height = (await card(page, 1).boundingBox()).height
    await card(page, 1).locator('a').hover()
    await page.mouse.down()
    const at = await card(page, 1).locator('a').boundingBox()
    await page.mouse.move(at.x + 200, at.y + 100, { steps: 4 })
    await frames(page)
    const ghost = page.locator('.sh-board__ghost')
    const first = await ghost.boundingBox()
    assert.equal(await ghost.getAttribute('aria-hidden'), 'true')
    assert.equal(await ghost.locator('.demo-card').evaluate((el) => getComputedStyle(el).contentVisibility), 'visible')
    await page.mouse.move(at.x + 300, at.y + 100, { steps: 4 })
    await frames(page)
    assert.ok((await ghost.boundingBox()).x - first.x > 90)
    assert.ok(Math.abs((await page.locator('.sh-board__slot').boundingBox()).height - height) < 1)
    await page.keyboard.press('Escape')
    await release(page)
    for (const control of ['.demo-card__more', 'input']) {
      const box = await card(page, 2).locator(control).boundingBox()
      await page.mouse.move(box.x + 3, box.y + 3)
      await page.mouse.down()
      await page.mouse.move(box.x + 300, box.y + 200, { steps: 4 })
      await frames(page)
      assert.equal(await page.locator('.sh-board__ghost, .sh-board__veil').count(), 0, control)
      await release(page)
      await page.keyboard.press('Escape')
    }
  }))

  it('широкая колонка, карточку взяли у угла: копия не уезжает из-под указателя', () => open(async (page) => {
    await flag(page, 'pair', true)
    const at = await card(page, 1).boundingBox()
    assert.ok(at.width > 900, `колонка широкая: ${at.width}`)
    // Ниже ссылки и правее поля ввода — свободное место у правого нижнего угла.
    const from = { x: at.x + at.width - 12, y: at.y + at.height - 4 }
    const grab = await card(page, 1).evaluate((el, p) => {
      const item = el.closest('.sh-board__item').getBoundingClientRect()
      return { x: p.x - item.x, y: p.y - item.y }
    }, from)
    await page.mouse.move(from.x, from.y)
    await page.mouse.down()
    const to = { x: from.x - 400, y: from.y + 200 }
    await page.mouse.move(to.x, to.y, { steps: 4 })
    await frames(page)
    // Где на странице точка копии, за которую взяли: пробный элемент внутри неё поворачивается вместе с ней.
    const point = await page.locator('.sh-board__ghost').evaluate((ghost, p) => {
      const probe = document.createElement('i')
      Object.assign(probe.style, { position: 'absolute', left: `${p.x}px`, top: `${p.y}px`, width: '0', height: '0' })
      ghost.appendChild(probe)
      const { x, y } = probe.getBoundingClientRect()
      probe.remove()
      return { x, y }
    }, grab)
    assert.ok(Math.abs(point.x - to.x) <= 2 && Math.abs(point.y - to.y) <= 2,
      `точка захвата ${point.x.toFixed(1)}, ${point.y.toFixed(1)} — указатель ${to.x.toFixed(1)}, ${to.y.toFixed(1)}`)
    await page.keyboard.press('Escape')
    await release(page)
    assert.equal(await page.locator('.sh-board__ghost').count(), 0)
  }, { viewport: { width: 2560, height: 1400 } }))

  it('без права переносить карточка не двигается: за неё тянут доску', () => open(async (page) => {
    await flag(page, 'canMove', false)
    const box = await title(page, 3).boundingBox()
    await page.mouse.move(box.x + 100, box.y + 8)
    await page.mouse.down()
    await page.mouse.move(box.x - 100, box.y + 8, { steps: 5 })
    assert.equal(await page.locator('.sh-board__ghost').count(), 0)
    assert.ok(await board(page).evaluate((el) => el.scrollLeft) > 150)
    await release(page)
    assert.deepEqual(await page.evaluate(() => window.__opened), [])
    assert.deepEqual(await drops(page), [])
  }, { viewport: { width: 900, height: 900 } }))

  it('пока перенос пишется, новый не начинается, указатель — «ждите», карточки не перерисованы', () => open(async (page) => {
    await page.evaluate(() => { window.__renders.cards = [] })
    await flag(page, 'waiting', true)
    await frames(page)
    assert.deepEqual(await page.evaluate(() => window.__renders.cards), [])
    assert.equal(await board(page).getAttribute('aria-busy'), 'true')
    assert.equal(await card(page, 1).evaluate((el) => getComputedStyle(el).cursor), 'progress')
    const box = await title(page, 3).boundingBox()
    await page.mouse.move(box.x + 30, box.y + 8)
    await page.mouse.down()
    await page.mouse.move(box.x + 400, box.y + 100, { steps: 5 })
    await frames(page)
    assert.equal(await page.locator('.sh-board__ghost, .sh-board__veil').count(), 0)
    await release(page)
    assert.deepEqual(await drops(page), [])
    await flag(page, 'waiting', false)
    assert.equal(await card(page, 1).evaluate((el) => getComputedStyle(el).cursor), 'grab')
    await drag(page, 3, body(page, 'empty'))
    assert.equal((await drops(page)).length, 1)
  }, { renders: true }))

  it('без права расставлять: в другой колонке заглушка наверху, в своей её нет', () => open(async (page) => {
    await flag(page, 'canPlace', false)
    await lift(page, 3)
    await over(page, card(page, 404), 0.8)
    assert.deepEqual((await layout(page, 'work')).slice(0, 2), ['slot', 401])
    await over(page, card(page, 10))
    assert.equal(await column(page, 'queue').locator('.sh-board__slot').count(), 0)
    await page.keyboard.press('Escape')
    await release(page)
  }))

  it('сворачивание: полоса вместо колонки, фокус — на парной кнопке, мышью и клавиатурой', () => open(async (page) => {
    const expand = column(page, 'folded').locator('.sh-board__expand')
    assert.equal(await expand.getAttribute('aria-label'), 'Развернуть «Свёрнутая», записей: 3')
    assert.equal(await column(page, 'folded').locator('.sh-board__item').count(), 0)
    assert.equal((await column(page, 'folded').boundingBox()).width, 36)
    await expand.click()
    assert.equal(await focused(page), 'Свернуть колонку «Свёрнутая»')
    assert.deepEqual(await ids(page, 'folded'), [201, 202, 203])
    await page.keyboard.press('Enter')
    assert.equal(await focused(page), 'Развернуть «Свёрнутая», записей: 3')
    await page.keyboard.press('Enter')
    assert.equal(await focused(page), 'Свернуть колонку «Свёрнутая»')
    assert.equal(await column(page, 'queue').locator('.sh-board__collapse').count(), 0, 'без collapsible не сворачивается')
  }))

  it('доску тянут за пустое место, шапку колонки и внешнюю область, но не за кнопки и поля', () => open(async (page) => {
    const left = () => board(page).evaluate((el) => el.scrollLeft)
    const pull = async (target, dx) => {
      const box = await target.boundingBox()
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
      await page.mouse.down()
      await page.mouse.move(box.x + box.width / 2 + dx, box.y + box.height / 2, { steps: 5 })
      await release(page)
    }
    await pull(column(page, 'date').locator('.sh-board__title'), -200)
    assert.equal(await left(), 200)
    await pull(page.locator('[data-demo="head"] strong'), 120)
    assert.equal(await left(), 80, 'за шапку страницы')
    await pull(page.locator('[data-demo="boardKey"]'), -120)
    assert.equal(await left(), 80, 'за кнопку не тянут')
    await pull(column(page, 'date').locator('.sh-board__count').first(), -100)
    assert.equal(await left(), 180)
    assert.deepEqual(await drops(page), [])
  }, { viewport: { width: 900, height: 900 } }))

  it('у края окна доска и колонка едут сами', () => open(async (page) => {
    await lift(page, 1)
    const edge = await body(page, 'queue').boundingBox()
    const frame = await board(page).boundingBox()
    await page.mouse.move(edge.x + 100, edge.y + edge.height - 5, { steps: 3 })
    await page.waitForFunction(() => document.querySelector('[data-column="queue"] .sh-board__body').scrollTop > 100)
    await page.mouse.move(frame.x + frame.width - 5, edge.y + 100, { steps: 3 })
    await page.waitForFunction(() => document.querySelector('.sh-board').scrollLeft > 100)
    await page.keyboard.press('Escape')
    await release(page)
  }, { viewport: { width: 900, height: 800 } }))

  it('положение прокрутки: уход с доски, другой набор, обновление страницы', () => open(async (page) => {
    const left = () => board(page).evaluate((el) => el.scrollLeft)
    const scroll = (x) => board(page).evaluate((el, value) => { el.scrollLeft = value }, x)
    await scroll(300)
    await page.waitForFunction(() => sessionStorage.getItem('stand:board:a') === '300')
    await flag(page, 'mounted', false)
    await flag(page, 'mounted', true)
    assert.equal(await left(), 300)
    await page.locator('[data-demo="boardKey"]').click()
    assert.equal(await left(), 0, 'у другого набора своё')
    await page.locator('[data-demo="boardKey"]').click()
    assert.equal(await left(), 300)
    // Прокрутили и сразу обновили страницу — отложенная запись не теряется.
    await Promise.all([
      page.waitForEvent('load'),
      board(page).evaluate((el) => {
        el.addEventListener('scroll', () => window.location.reload(), { once: true })
        el.scrollLeft = 180
      }),
    ])
    await ready(page)
    assert.equal(await left(), 180)
  }, { viewport: { width: 900, height: 900 } }))

  it('меню: якорь — кнопка «⋮»; после переноса, отказа и удаления фокус идёт за карточкой или на доску', () => open(async (page) => {
    await card(page, 1).locator('.demo-card__more').focus()
    await page.keyboard.press('Enter')
    assert.equal(await page.locator('.demo-menu').getAttribute('data-anchor'), 'Действия: Карточка 1')
    await page.getByRole('menuitem', { name: 'В «работу»', exact: true }).press('Enter')
    await frames(page)
    assert.equal(await focused(page), 'название 1')
    assert.equal((await ids(page, 'work'))[0], 1, 'из меню — наверх')
    await menu(page, 2, 'Перенос с отказом')
    assert.equal(await focused(page), 'название 2')
    await page.waitForFunction(() => document.querySelector('[data-column="queue"] [data-card="2"]'))
    await frames(page)
    assert.equal(await focused(page), 'название 2', 'карточка вернулась — фокус с ней')
    await menu(page, 3, 'В свёрнутую')
    assert.equal(await focused(page), 'доска')
    await menu(page, 4, 'Удалить')
    assert.equal(await focused(page), 'доска')
    await menu(page, 401, 'В конец очереди')
    assert.equal(await focused(page), 'доска', 'встала ниже показанных')
    await page.evaluate(() => window.__boardDemo.move(401, 'work'))
    await frames(page)
    assert.equal(await focused(page), 'название 401', 'появилась снова')
  }))

  // Меню возвращает фокус на «⋮» ещё до действия, а данные приходят после ответа записи.
  const sent = async (page, id) => {
    await menu(page, id, 'Запрос в пути')
    assert.equal(await focused(page), `Действия: Карточка ${id}`, 'фокус на «⋮»')
  }
  const change = async (page, name, ...args) => {
    await page.evaluate(([method, list]) => window.__boardDemo[method](...list), [name, args])
    await frames(page)
  }

  it('фокус на «⋮» в момент действия, перенос приходит позже — фокус идёт за карточкой', () => open(async (page) => {
    await sent(page, 1)
    await change(page, 'move', 1, 'work')
    assert.equal(await focused(page), 'название 1')
  }))

  it('фокус на «⋮» в момент действия, удаление приходит позже — фокус на доску', () => open(async (page) => {
    await sent(page, 1)
    await change(page, 'remove', 1)
    assert.equal(await focused(page), 'доска')
  }))

  it('название не помечено: фокус внутри той же карточки — всё равно не уход', () => open(async (page) => {
    await flag(page, 'noTitle', true)
    await sent(page, 2)
    // Данные перечитались, а карточка на месте: фокус остаётся внутри неё или уходит на доску, но за ней следят.
    await change(page, 'change', 3, { title: 'Другое название' })
    await change(page, 'remove', 2)
    assert.equal(await focused(page), 'доска')
  }))

  it('фокус на другой карточке — уход: доска его не забирает', () => open(async (page) => {
    await sent(page, 3)
    await card(page, 4).locator('.demo-card__more').focus()
    await change(page, 'change', 10, { title: 'Другое название' })
    await change(page, 'move', 3, 'work')
    assert.equal(await focused(page), 'Действия: Карточка 4')
  }))

  it('фокус забрало окно поверх страницы: доска его не отнимает', () => open(async (page) => {
    // Открытое меню закрывается само и фокус на «⋮» не возвращает.
    await card(page, 6).locator('.demo-card__more').click()
    await page.locator('.demo-menu').waitFor()
    await change(page, 'notice', true)
    await page.locator('.demo-menu').waitFor({ state: 'detached' })
    assert.equal(await focused(page), 'notice-close')
    await change(page, 'move', 6, 'work')
    assert.equal(await focused(page), 'notice-close')
    await page.locator('[data-demo="notice-close"]').click()
    // Окно открылось, пока перенос в пути, и фокус в нём ни на чём не стоит.
    await sent(page, 5)
    await change(page, 'notice', true)
    await page.evaluate(() => document.activeElement.blur())
    await change(page, 'move', 5, 'work')
    assert.equal(await focused(page), 'страница')
  }))

  it('человек ушёл сам — доска фокус больше не забирает; карточка пропала — меню закрыто', () => open(async (page) => {
    await menu(page, 1, 'В «работу»')
    await page.locator('[data-demo="head"] strong').click()
    await page.evaluate(() => window.__boardDemo.move(1, 'empty'))
    await frames(page)
    assert.equal(await focused(page), 'страница', 'щелчок мимо')
    await menu(page, 2, 'В «работу»')
    await page.locator('[data-demo="boardKey"]').focus()
    await page.evaluate(() => window.__boardDemo.move(5, 'empty'))
    await frames(page)
    await page.evaluate(() => { document.activeElement.blur(); window.__boardDemo.move(2, 'empty') })
    await frames(page)
    assert.equal(await focused(page), 'страница', 'ушёл с клавиатуры')
    await card(page, 6).locator('.demo-card__more').click()
    await page.locator('.demo-menu').waitFor()
    await page.evaluate(() => window.__boardDemo.remove(6))
    await page.locator('.demo-menu').waitFor({ state: 'detached' })
    // Нажатие в меню доску не тянет: меню живёт вне доски.
    await card(page, 7).locator('.demo-card__more').click()
    const box = await page.locator('.demo-menu p').boundingBox()
    await page.mouse.move(box.x + 5, box.y + 5)
    await page.mouse.down()
    await page.mouse.move(box.x + 100, box.y + 5, { steps: 4 })
    assert.equal(await page.locator('.sh-board__veil').count(), 0)
    await release(page)
  }))

  it('окно поверх доски: фокус доска не берёт, после закрытия — отдаёт карточке, а ушедшему не мешает', () => open(async (page) => {
    // Окно без aria-modal доска знает только по covered.
    for (const [plain, id] of [[false, 1], [true, 2]]) {
      await flag(page, 'plainWindow', plain)
      await menu(page, id, 'В «работу» с окном')
      assert.equal(await focused(page), 'страница')
      await page.locator('[data-demo="window-move"]').click()
      await frames(page)
      assert.equal(await focused(page), 'window-move', 'фокус остаётся в окне')
      await page.locator('[data-demo="window-close"]').click()
      await frames(page)
      assert.equal(await focused(page), `название ${id}`)
    }
    // Фокус увели из-под окна: закрыли его — доска не забирает.
    await menu(page, 3, 'В «работу» с окном')
    await title(page, 5).evaluate((el) => el.focus())
    await page.locator('[data-demo="window-close"]').evaluate((el) => el.click())
    await frames(page)
    assert.equal(await focused(page), 'название 5')
  }))

  // Клавишами Tab до нужного элемента.
  async function tabTo(page, target, key = 'Tab') {
    for (let i = 0; i < 200; i += 1) {
      await page.keyboard.press(key)
      if (await target.evaluate((el) => el === document.activeElement)) return
    }
    assert.fail(`до элемента не дошли клавишей ${key}`)
  }
  // Действие меню с клавиатуры: фокус остаётся на перенесённой карточке 1, доска за ней следит.
  async function moveFirstByKeys(page) {
    await card(page, 1).locator('.demo-card__more').focus()
    await page.keyboard.press('Enter')
    await page.getByRole('menuitem', { name: 'В «работу»', exact: true }).press('Enter')
    await frames(page)
    assert.equal(await focused(page), 'название 1')
  }

  it('ушли с клавиатуры на другую карточку, и она пропала — фокус к прежней не прыгает', () => open(async (page) => {
    await moveFirstByKeys(page)
    await tabTo(page, title(page, 105), 'Shift+Tab')
    await change(page, 'remove', 105)
    assert.equal(await focused(page), 'страница')
  }))

  it('«Показать ещё»: пока кнопка есть, фокус на ней; последняя порция отдаёт его первой открытой карточке', () => open(async (page) => {
    await moveFirstByKeys(page)
    await tabTo(page, more(page, 'date'), 'Shift+Tab')
    assert.match(await more(page, 'date').textContent(), /осталось 5/)
    await page.keyboard.press('Enter')
    await frames(page)
    assert.equal(await focused(page), 'название 121')
    await change(page, 'move', 5, 'empty')
    assert.equal(await focused(page), 'название 121', 'к перенесённой из меню не вернулся')
    await more(page, 'queue').focus()
    await page.keyboard.press('Enter')
    await frames(page)
    assert.equal(await more(page, 'queue').evaluate((el) => el === document.activeElement), true, 'кнопка осталась')
    await page.keyboard.press('Enter')
    await frames(page)
    assert.equal(await more(page, 'queue').count(), 0)
    // Карточки 1 и 5 из колонки уехали: сорок первой по порядку открылась 43-я.
    assert.equal(await focused(page), 'название 43')
  }))

  it('«Показать ещё» без помеченного названия отдаёт фокус доске', () => open(async (page) => {
    await flag(page, 'noTitle', true)
    await more(page, 'date').focus()
    await page.keyboard.press('Enter')
    await frames(page)
    assert.equal(await focused(page), 'доска')
  }))

  it('focusCard снимает слежение, даже когда карточки на экране нет', () => open(async (page) => {
    await moveFirstByKeys(page)
    await page.evaluate(() => window.__boardDemo.board().focusCard(40))
    assert.equal(await focused(page), 'доска')
    await change(page, 'move', 5, 'empty')
    assert.equal(await focused(page), 'доска')
  }))

  it('focusCard той же карточки слежения не снимает: перенос приходит позже — фокус идёт за ней', () => open(async (page) => {
    await sent(page, 1)
    await page.evaluate(() => window.__boardDemo.board().focusCard(1))
    assert.equal(await focused(page), 'название 1')
    await change(page, 'move', 1, 'work')
    assert.equal(await focused(page), 'название 1')
    // Отказ: карточка возвращается — фокус снова с ней.
    await change(page, 'move', 1, 'queue')
    assert.equal(await focused(page), 'название 1')
  }))

  it('ушли на другую карточку, открыли, окно закрыли, а карточки уже нет — фокус к прежней не прыгает', () => open(async (page) => {
    await moveFirstByKeys(page)
    await tabTo(page, title(page, 105), 'Shift+Tab')
    await page.keyboard.press('Enter')
    assert.deepEqual(await page.evaluate(() => window.__opened), [105])
    await change(page, 'window', 105)
    await page.locator('[data-demo="window-close"]').focus()
    await change(page, 'remove', 105)
    await page.locator('[data-demo="window-close"]').click()
    await frames(page)
    await page.evaluate(() => window.__boardDemo.board().focusCard(105))
    await change(page, 'move', 5, 'empty')
    assert.equal(await focused(page), 'доска')
  }))

  it('окно, о котором доске не сказали: щелчки и фокус в нём — не уход, после закрытия фокус у карточки', () => open(async (page) => {
    await moveFirstByKeys(page)
    await change(page, 'notice', true)
    await change(page, 'move', 5, 'empty')
    assert.equal(await focused(page), 'notice-close')
    await page.locator('[data-demo="notice-close"]').click()
    await frames(page)
    assert.equal(await focused(page), 'название 1')
  }))

  it('«⋮» той же карточки открывает меню и закрывает его, другой — переставляет', () => open(async (page) => {
    const dots = (id) => card(page, id).locator('.demo-card__more')
    const menus = page.locator('.demo-menu')
    await dots(3).click()
    await menus.waitFor()
    await dots(3).click()
    await frames(page)
    assert.equal(await menus.count(), 0, 'повторный щелчок')
    await dots(3).press('Enter')
    await menus.waitFor()
    await dots(1).click()
    await frames(page)
    assert.equal(await menus.getAttribute('data-anchor'), 'Действия: Карточка 1')
  }))

  it('карточка переехала при открытом меню — меню закрывается, фокус идёт за ней', () => open(async (page) => {
    await card(page, 1).locator('.demo-card__more').click()
    await page.locator('.demo-menu').waitFor()
    await change(page, 'move', 1, 'work')
    assert.equal(await page.locator('.demo-menu').count(), 0)
    assert.equal(await focused(page), 'название 1')
  }))

  it('обводка фокуса и внутри раздела .ui-work своя: у доски и полосы внутрь, у кнопок наружу', () => open(async (page) => {
    await flag(page, 'uiWork', true)
    for (const [selector, offset] of [
      ['.sh-board', '-2px'], ['.sh-board__expand', '-2px'],
      ['[data-column="work"] .sh-board__collapse', '2px'], ['[data-column="queue"] .sh-board__more', '2px'],
    ]) {
      // :focus-visible — только после клавиатуры.
      await page.keyboard.press('Tab')
      const el = page.locator(selector)
      // Доска берёт фокус только из кода: например, у focusCard карточки, которой на экране нет.
      if (selector === '.sh-board') await page.evaluate(() => window.__boardDemo.board().focusCard(40))
      else await el.focus()
      assert.deepEqual(await el.evaluate((x) => [x.matches(':focus-visible'), getComputedStyle(x).outlineOffset]), [true, offset], selector)
    }
  }))

  // Низкое окно: колонка из двадцати карточек листается сама. Жест берётся за поле карточки, а не за название: кнопка
  // названия забрала бы фокус себе.
  const LOW = { width: 1920, height: 800 }
  const toTop = (page, key) => body(page, key).evaluate((el) => { el.scrollTop = 0 })
  async function pageDown(page, key, when) {
    await page.keyboard.press('PageDown')
    await page.waitForFunction((column) => document.querySelector(`.sh-board__column[data-column="${column}"] .sh-board__body`).scrollTop > 0, key, { timeout: 5000 })
      .catch(() => assert.fail(`${when}: PageDown колонку не листает`))
  }
  const boardState = (page) => board(page).evaluate((el) => ({
    focused: el === document.activeElement, tabindex: el.getAttribute('tabindex'), outline: getComputedStyle(el).outlineStyle,
  }))
  const UNTOUCHED = { focused: false, tabindex: null, outline: 'none' }
  async function grab(page, id) {
    const box = await card(page, id).boundingBox()
    await page.mouse.move(box.x + 3, box.y + box.height - 3)
    await page.mouse.down()
    await page.mouse.move(box.x + 13, box.y + box.height + 3, { steps: 3 })
    await page.locator('.sh-board__ghost').waitFor()
  }
  const clickGap = async (page, key) => {
    const box = await body(page, key).boundingBox()
    await page.mouse.click(box.x + 2, box.y + 60)
  }

  it('щелчок по свободному месту колонки доску не фокусирует: PageDown листает колонку под мышью', () => open(async (page) => {
    await clickGap(page, 'queue')
    await pageDown(page, 'queue', 'щелчок')
    assert.deepEqual(await boardState(page), UNTOUCHED)
  }, { viewport: LOW }))

  it('перенос внутри колонки доску не фокусирует: после броска PageDown листает колонку', () => open(async (page) => {
    await grab(page, 2)
    await over(page, card(page, 4), 0.8)
    await release(page)
    assert.deepEqual((await ids(page, 'queue')).slice(0, 4), [1, 3, 4, 2])
    await toTop(page, 'queue')
    await pageDown(page, 'queue', 'после броска')
    assert.deepEqual(await boardState(page), UNTOUCHED)
  }, { viewport: LOW }))

  it('Escape посреди переноса: рамки вокруг доски нет и после следующей клавиши', () => open(async (page) => {
    await grab(page, 2)
    await page.keyboard.press('Escape')
    await release(page)
    assert.deepEqual(await boardState(page), UNTOUCHED, 'после Escape')
    await toTop(page, 'queue')
    await pageDown(page, 'queue', 'после Escape')
    assert.deepEqual(await boardState(page), UNTOUCHED, 'после клавиши')
    assert.deepEqual(await drops(page), [])
  }, { viewport: LOW }))

  it('фокус на доске из кода: держится при перерисовке и ведёт за карточкой, уход и нажатие на доску его снимают', () => open(async (page) => {
    const onBoard = async (label) => {
      const { focused: on, tabindex } = await boardState(page)
      assert.deepEqual([on, tabindex], [true, '-1'], label)
    }
    // Карточка переехала в свёрнутую: фокус на доске. Вернулась — снова на названии.
    await sent(page, 1)
    await change(page, 'move', 1, 'folded')
    await onBoard('карточка скрылась')
    await change(page, 'change', 3, { title: 'Другое название' })
    await onBoard('после перерисовки')
    await change(page, 'move', 1, 'queue')
    assert.equal(await focused(page), 'название 1')
    assert.equal((await boardState(page)).tabindex, null, 'ушли на карточку')
    await change(page, 'remove', 1)
    await onBoard('карточку удалили')
    // Нажатие на доску отдаёт фокус, и колонка под мышью снова листается.
    await clickGap(page, 'queue')
    assert.deepEqual(await boardState(page), UNTOUCHED, 'после нажатия')
    await pageDown(page, 'queue', 'после нажатия')
    await page.evaluate(() => window.__boardDemo.board().focusCard(40))
    await onBoard('focusCard')
    await page.keyboard.press('Tab')
    assert.deepEqual(await boardState(page), UNTOUCHED, 'ушли клавишей')
    // Доску сняли со страницы, пока фокус на ней.
    await page.evaluate(() => window.__boardDemo.board().focusCard(40))
    await change(page, 'flag', 'mounted', false)
    assert.equal(await board(page).count(), 0)
  }, { viewport: LOW }))

  it('фокус ушёл с доски без события blur (страница не в фокусе): нажатие на доску всё равно её не фокусирует', () => open(async (page) => {
    // Chromium не шлёт blur, когда фокус переставляют на странице в фоновой вкладке. Playwright держит страницу «в фокусе»,
    // поэтому событие не пускаем до доски сами.
    await page.evaluate(() => window.addEventListener('blur', (e) => e.stopPropagation(), true))
    await sent(page, 1)
    await change(page, 'move', 1, 'folded')
    await change(page, 'move', 1, 'queue')
    assert.equal(await focused(page), 'название 1')
    assert.equal((await boardState(page)).tabindex, '-1', 'blur не приходил — атрибут ещё стоит')
    await clickGap(page, 'queue')
    assert.deepEqual(await boardState(page), UNTOUCHED, 'после нажатия')
    await pageDown(page, 'queue', 'после нажатия')
  }, { viewport: LOW }))

  it('окно браузера потеряло фокус: доска остаётся текущим элементом и атрибут не теряет', () => open(async (page) => {
    await page.evaluate(() => window.__boardDemo.board().focusCard(40))
    // Так приходит blur при уходе из окна: элемент остаётся document.activeElement.
    await board(page).evaluate((el) => el.dispatchEvent(new FocusEvent('blur')))
    await frames(page)
    const { focused: on, tabindex } = await boardState(page)
    assert.deepEqual([on, tabindex], [true, '-1'])
    // Настоящий уход после этого атрибут снимает.
    await page.keyboard.press('Tab')
    assert.deepEqual(await boardState(page), UNTOUCHED, 'ушли клавишей')
  }))

  it('обращения страницы: focusCard и isDragging', () => open(async (page) => {
    const focusCard = (id) => page.evaluate((value) => window.__boardDemo.board().focusCard(value), id)
    await focusCard(7)
    assert.equal(await focused(page), 'название 7')
    await focusCard(30)
    assert.equal(await focused(page), 'доска', 'не показана')
    await focusCard(7)
    await focusCard(201)
    assert.equal(await focused(page), 'доска', 'в свёрнутой')
    const dragging = () => page.evaluate(() => window.__boardDemo.board().isDragging())
    assert.equal(await dragging(), false)
    await lift(page, 3)
    assert.equal(await dragging(), true)
    await page.keyboard.press('Escape')
    assert.equal(await dragging(), false)
    await release(page)
  }))

  it('пока карточку несут, ни одна карточка не перерисовывается; изменилась одна — только её колонка', () => open(async (page) => {
    const reset = () => page.evaluate(() => { window.__renders.cards = []; window.__renders.columns = [] })
    const renders = () => page.evaluate(() => window.__renders)
    await lift(page, 1)
    await reset()
    for (const target of [card(page, 8), card(page, 105), column(page, 'folded'), column(page, 'locked'), card(page, 403)]) await over(page, target)
    const carried = await renders()
    assert.deepEqual(carried.cards, [], 'пока несут')
    assert.ok(carried.columns.includes('work') && carried.columns.includes('date'), 'заглушка ходила по колонкам')
    assert.ok(!carried.columns.includes('locked'), `лишняя колонка: ${carried.columns}`)
    await release(page)
    // Перенесённая и та, что показалась на освободившемся месте в прежней колонке.
    assert.deepEqual((await renders()).cards.sort((a, b) => a - b), [1, 21], 'после броска')
    await reset()
    await page.evaluate(() => window.__boardDemo.change(402, { title: 'Иное название' }))
    await frames(page)
    assert.deepEqual(await renders(), { cards: [402], columns: ['work'] })
    await reset()
    await flag(page, 'caption', true)
    await frames(page)
    assert.equal(new Set((await renders()).cards).size, await page.locator('.sh-board__item').count(), 'rev перерисовывает все')
    assert.match(await title(page, 402).textContent(), /новая подпись/)
  }, { renders: true }))

  const widths = (page) => page.locator('.sh-board__column').evaluateAll((list) => list.map((el) => Math.round(el.getBoundingClientRect().width)))

  // Правило одно: у колонки задана только наименьшая ширина, свободный ряд открытые колонки делят поровну (от 769px).
  // Внутренняя ширина доски и ширина открытой колонки, когда ряд делят: полоса — 36px, зазоры — по 8px.
  const inner = (page) => board(page).evaluate((el) => el.clientWidth - parseFloat(getComputedStyle(el).paddingLeft) - parseFloat(getComputedStyle(el).paddingRight))
  const share = async (page, open, strips) => (await inner(page) - strips * 36 - (open + strips - 1) * 8) / open
  // Правый край последней колонки упирается в край доски: пустой полосы нет.
  const tail = (page) => board(page).evaluate((el) => el.getBoundingClientRect().right - parseFloat(getComputedStyle(el).paddingRight)
    - el.querySelector(':scope > .sh-board__column:last-of-type').getBoundingClientRect().right)

  it('ширина колонок: не помещаются — ровно по наименьшей, доска едет вбок, содержимое ширину не меняет', async () => {
    for (const [width, narrow, min] of [[1366, false, 304], [900, false, 304], [1024, true, 256]]) {
      await open(async (page) => {
        await flag(page, 'narrow', narrow)
        const expected = [min, min, 36, min, min, min]
        assert.deepEqual(await widths(page), expected, `${width}`)
        assert.ok(await board(page).evaluate((el) => el.scrollWidth > el.clientWidth), `${width}: доска прокручивается вбок`)
        await more(page, 'queue').click()
        await page.evaluate(() => window.__boardDemo.change(1, { title: 'слитно'.repeat(40) }))
        await frames(page)
        assert.deepEqual(await widths(page), expected, `${width}: после «Показать ещё» и длинного слова`)
        const head = column(page, 'work').locator('.sh-board__title')
        assert.equal(await head.evaluate((el) => el.scrollWidth > el.clientWidth && getComputedStyle(el).textOverflow), 'ellipsis')
        assert.match(await head.getAttribute('title'), /в одну строку$/)
      }, { viewport: { width, height: 900 } })
    }
  })

  it('ширина колонок: помещаются — поровну на всю ширину, без пустой полосы и без верхней границы', async () => {
    // [ширина окна, две колонки вместо шести, открытых, свёрнутых]; на 2560 у двух колонок — больше 1200px на каждую.
    for (const [width, pair, open5, strips] of [[1920, false, 5, 1], [2560, false, 5, 1], [1366, true, 2, 0], [2560, true, 2, 0]]) {
      await open(async (page) => {
        await flag(page, 'pair', pair)
        const check = async (opened, folded, note) => {
          const want = await share(page, opened, folded)
          assert.ok(want > 304, `${width}${note}: есть что делить, ${want}`)
          const list = await widths(page)
          const openList = list.filter((value) => value !== 36)
          assert.equal(openList.length, opened, `${width}${note}: ${list}`)
          assert.equal(list.length - openList.length, folded)
          for (const value of openList) assert.ok(Math.abs(value - want) <= 1, `${width}${note}: ${list}, ждали ${want}`)
          assert.ok(Math.abs(await tail(page)) <= 1, `${width}${note}: пустая полоса справа ${await tail(page)}px`)
          assert.equal(await board(page).evaluate((el) => el.scrollWidth - el.clientWidth), 0, `${width}${note}: без прокрутки`)
        }
        await check(open5, strips, '')
        await more(page, 'queue').click()
        await page.evaluate(() => window.__boardDemo.change(1, { title: 'слитно'.repeat(40) }))
        await frames(page)
        await check(open5, strips, ' после «Показать ещё» и длинного слова')
        // Колонок стало меньше — ряд делят заново.
        if (!pair) {
          await flag(page, 'pair', true)
          await check(2, 0, ' после смены набора колонок')
        }
      }, { viewport: { width, height: 900 } })
    }
  })

  it('ширина колонок: ряд делят от 769px, уже — по наименьшей, а на телефоне 82 % экрана', async () => {
    // Две колонки: делить им есть что уже на 641px.
    for (const [width, fixed] of [[640, 640 * 0.82], [641, 256], [768, 256], [769, null]]) {
      await open(async (page) => {
        await flag(page, 'narrow', true)
        await flag(page, 'pair', true)
        const want = fixed ?? await share(page, 2, 0)
        if (fixed === null) assert.ok(want > 300, `есть что делить: ${want}`)
        const list = await widths(page)
        assert.equal(list.length, 2)
        for (const value of list) assert.ok(Math.abs(value - want) <= 1, `${width}: ${list}, ждали ${want}`)
      }, { viewport: { width, height: 900 } })
    }
  })

  it('fill не отменяют стили страницы: доска по высоте рамки, бросок в пустой низ колонки проходит', () => open(async (page) => {
    await flag(page, 'fill', true)
    await flag(page, 'pageRules', true)
    assert.equal(await board(page).evaluate((el) => Math.round(el.getBoundingClientRect().height)), 640)
    await drag(page, 1, column(page, 'work'), 0.96)
    assert.deepEqual(await drops(page), [{ id: 1, column: 'work', place: 'end', seen: 'первая' }])
  }))

  it('fill: доска на всю высоту рамки; без него колонки не выше окна', () => open(async (page) => {
    const height = (sel) => page.locator(sel).evaluate((el) => Math.round(el.getBoundingClientRect().height))
    // Окно низкое нарочно: без fill колонка ограничена им, а рамка выше этого предела.
    assert.equal(await height('[data-column="queue"]'), 700 - 15 * 16)
    await flag(page, 'fill', true)
    assert.equal(await height('.sh-board'), 640)
    const inner = await board(page).evaluate((el) => el.clientHeight - parseFloat(getComputedStyle(el).paddingTop) - parseFloat(getComputedStyle(el).paddingBottom))
    for (const key of ['queue', 'empty', 'folded']) assert.ok(Math.abs(await height(`[data-column="${key}"]`) - inner) <= 1, key)
  }, { viewport: { width: 1366, height: 700 } }))

  it('телефон 390px: колонка в 82 % экрана с прилипанием, страница не шире окна в обеих темах, касание открывает', () => open(async (page) => {
    const info = () => page.evaluate(() => {
      const el = document.querySelector('.sh-board')
      const columns = [...el.children].filter((c) => c.classList.contains('sh-board__column'))
      return {
        widths: columns.map((c) => c.getBoundingClientRect().width),
        snap: getComputedStyle(el).scrollSnapType,
        align: getComputedStyle(columns[0]).scrollSnapAlign,
        overflow: document.documentElement.scrollWidth - window.innerWidth,
        more: document.querySelector('.sh-board__more').getBoundingClientRect().height,
        bg: getComputedStyle(columns[0]).backgroundColor,
        scrolls: el.scrollWidth > el.clientWidth,
      }
    })
    const seen = {}
    for (const theme of ['light', 'dark']) {
      await page.evaluate((t) => document.documentElement.setAttribute('data-theme', t), theme)
      const now = await info()
      seen[theme] = now.bg
      now.widths.forEach((w, i) => assert.ok(Math.abs(w - (i === 2 ? 36 : 390 * 0.82)) < 1, `${theme}: колонка ${i} — ${w}`))
      assert.equal(now.snap, 'x mandatory')
      assert.equal(now.align, 'start')
      assert.ok(now.overflow <= 0, `${theme}: страница шире окна на ${now.overflow}`)
      assert.ok(now.scrolls)
      assert.ok(now.more >= 40, `кнопка ${now.more}`)
    }
    assert.notEqual(seen.light, seen.dark)
    await title(page, 1).tap()
    assert.deepEqual(await page.evaluate(() => window.__opened), [1])
  }, { viewport: { width: 390, height: 844 }, mobile: true }))
})
