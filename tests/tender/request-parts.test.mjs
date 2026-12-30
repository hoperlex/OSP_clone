// Общие части «Заявок на проверку ДП/ДС» и «Заявок на ДС» (src/components/requests): кружки исполнителей, каркас карточки
// и шапка страницы. Разметка — без браузера (vite ssrLoadModule), поведение шапки — в Chromium (стенд tests/tender/ui).
// Люди и заявки вымышленные.
import { describe, it, before, after } from 'node:test'
import assert from 'node:assert/strict'
import path from 'node:path'
import { chromium } from 'playwright'
import { createServer } from 'vite'
import react from '@vitejs/plugin-react'
import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { startStand, browserLaunchOptions, REPO } from './lib/stand.mjs'

const count = (html, re) => (html.match(re) || []).length
const NAMES = ['Ветрова Анна Ильинична', 'Громов Борис Олегович', 'Дёмина Вера Павловна', 'Ершов Глеб Романович', 'Жукова Дина Львовна']
const people = (n) => NAMES.slice(0, n).map((name, i) => ({ key: `u${i}`, name }))
const noop = () => {}

describe('Общие части заявок: разметка', () => {
  let vite
  let Avatars
  let DocCheckCard
  let DcBoardCard
  let DcBoardHeader
  before(async () => {
    vite = await createServer({
      configFile: false, root: REPO, logLevel: 'error', appType: 'custom',
      // Разметке сервер не нужен: клиент API (ждёт браузер) подменён пустым.
      plugins: [react(), {
        name: 'no-api',
        enforce: 'pre',
        resolveId: (source) => (/(^|\/)api$/.test(source) ? '\0no-api' : null),
        load: (id) => (id === '\0no-api' ? 'export const db = null\nexport const auth = null\n' : null),
      }],
      ...(process.env.PSDC_VITE_CACHE ? { cacheDir: `${process.env.PSDC_VITE_CACHE}-ssr` } : {}),
      server: { middlewareMode: true, hmr: false }, optimizeDeps: { noDiscovery: true, include: [] },
    })
    const load = async (...file) => (await vite.ssrLoadModule(path.join(REPO, 'src', ...file))).default
    Avatars = await load('components', 'requests', 'Avatars.jsx')
    DocCheckCard = await load('components', 'doccheck', 'DocCheckCard.jsx')
    DcBoardCard = await load('pages', 'dc-requests-board', 'ui', 'DcBoardCard.jsx')
    DcBoardHeader = await load('pages', 'dc-requests-board', 'ui', 'DcBoardHeader.jsx')
  })
  after(async () => { await vite?.close() })

  const avatars = (n, props) => renderToStaticMarkup(h(Avatars, { people: people(n), label: 'Исполнители', ...props }))

  it('кружки: без людей — ничего; один и трое — все, без «+N»; пятеро — три и «+2», в подсказке и для диктора все ФИО', () => {
    assert.equal(avatars(0), '')
    for (const n of [1, 3]) {
      const html = avatars(n)
      assert.equal(count(html, /class="dc-avatar dc-avatar--t\d"/g), n)
      assert.doesNotMatch(html, /dc-avatar--more/)
      assert.ok(html.includes(`title="${NAMES.slice(0, n).join(', ')}"`), html)
      assert.ok(html.includes(`<span class="ui-sr-only">Исполнители: ${NAMES.slice(0, n).join(', ')}</span>`), html)
    }
    const five = avatars(5)
    assert.equal(count(five, /class="dc-avatar dc-avatar--t\d"/g), 3)
    assert.match(five, /<span class="dc-avatar dc-avatar--more" aria-hidden="true">\+2<\/span>/)
    assert.ok(five.includes(`title="${NAMES.join(', ')}"`), five)
    assert.ok(avatars(1, { label: 'Ответственный', titled: true }).includes(`title="Ответственный: ${NAMES[0]}"`))
  })

  // ── Карточка ──────────────────────────────────────────────────────────────

  const employees = new Map(people(5).map((p) => [p.key, { user_id: p.key, display_name: p.name, full_name: p.name, role: 'lawyer' }]))
  const request = (over) => ({
    id: 'r1', status: 'in_progress', doc_type: 'ds', doc_number: '7', request_number: 12, created_at: '2026-10-01T09:00:00Z',
    counterparties: { name: 'Подрядчик 01' }, objects: { name: 'ЖК Альфа' }, assignee_ids: [], manual_assignees: [], labels: [], ...over,
  })
  const dp = (over, props) => renderToStaticMarkup(h(DocCheckCard, {
    request: request(over), employees, canEdit: true, onOpen: noop, onToggleDone: noop, onMenu: noop, titleProps: {}, ...props,
  }))

  it('карточка ДП/ДС: название двумя строками; без права правки — кружок без нажатия, без «⋮» и переноса', () => {
    const html = dp()
    assert.match(html, /<article class="dc-card is-movable" data-id="r1">/)
    assert.match(html, /class="dc-card-title dc-card-lines"><span class="dc-card-name"[^>]*>Подрядчик 01<\/span><span class="dc-card-doc"[^>]*>ДС № 7<\/span><\/button>/)
    assert.match(html, /<button type="button" class="dc-card-check" aria-label="Завершить"/)
    assert.match(html, /class="dc-card-more"/)
    const view = dp({ status: 'done' }, { canEdit: false })
    assert.match(view, /<article class="dc-card is-done" data-id="r1">/)
    assert.match(view, /<span class="dc-card-check is-static" aria-hidden="true"><svg/)
    assert.doesNotMatch(view, /<button[^>]*dc-card-check|dc-card-more|is-movable/)
  })

  it('карточка ДП/ДС: без объекта, номера и контрагента; больше трёх исполнителей; заключение с прошедшим сроком', () => {
    const empty = dp({ objects: null, counterparties: null, request_number: null })
    assert.match(empty, /<span class="dc-chip dc-chip--object" title="Объект не указан">Без объекта<\/span>/)
    assert.match(empty, /<span class="dc-card-name">Без контрагента<\/span>/)
    assert.doesNotMatch(empty, /dc-chip--id|dc-avatars/)
    const many = dp({ assignee_ids: people(5).map((p) => p.key) })
    assert.match(many, /dc-avatar--more" aria-hidden="true">\+2</)
    assert.match(dp({ doc_type: 'dp_conclusion', due_date: '2000-01-01' }), /<article class="dc-card is-dp-conclusion is-overdue is-movable"/)
  })

  const req = (over) => ({
    id: 'd1', status: 'contract_check', requestNo: 4, created_at: '2026-10-01T09:00:00Z', objects: { name: 'ЖК Альфа' },
    works_description: 'Кладка стен', ...over,
  })
  const dc = (over, props) => renderToStaticMarkup(h(DcBoardCard, {
    req: req(over), setKey: 'stage', title: 'Подрядчик 01', respKey: 'c-1', respName: NAMES[0], filesCount: 0, messages: 0, unread: 0,
    canMove: true, tracks: ['stage'], onOpen: noop, onMenu: noop, titleProps: {}, ...props,
  }))

  it('карточка ДС: название одной строкой с описанием, «⋮» и без права переноса, кружок — только у завершённой', () => {
    const html = dc()
    assert.match(html, /<article class="dc-card dcb-card is-movable" data-id="d1">/)
    assert.match(html, /class="dc-card-title"><span class="dc-card-name">Подрядчик 01<\/span><span class="dc-card-notes"> Кладка стен<\/span><\/button>/)
    assert.match(html, /<span class="dc-chip dc-chip--id" title="Номер заявки">№ 4<\/span>/)
    assert.doesNotMatch(html, /dc-card-check/)
    const view = dc({ status: 'completed' }, { canMove: false })
    assert.match(view, /<article class="dc-card dcb-card is-done" data-id="d1">/)
    assert.match(view, /class="dc-card-more"/)
    assert.doesNotMatch(view, /dc-card-check|is-movable/)
  })

  it('карточка ДС: ответственный — кружком с подписью; без ответственного и объекта — без кружка, «Без объекта»', () => {
    assert.ok(dc().includes(`<span class="dc-avatars" title="Ответственный: ${NAMES[0]}">`))
    const empty = dc({ objects: null }, { respName: '' })
    assert.doesNotMatch(empty, /dc-avatar/)
    assert.match(empty, /title="Объект не указан">Без объекта</)
  })

  // ── Шапка «Заявок на ДС» ──────────────────────────────────────────────────

  const header = (props) => renderToStaticMarkup(h(DcBoardHeader, {
    isPhone: false, view: 'board', onView: noop, search: '', onSearch: noop, actions: null, onAdd: noop, setKey: 'stage',
    sets: ['stage', 'sto'], onSet: noop, filters: [], filtersOn: 0, onReset: noop, moveNote: 'Переносить нельзя', deleted: false, ...props,
  }))

  it('шапка ДС: «Колонки» и пометка о переносах — во второй строке, в «Удалённых» их нет; «Сбросить» — только при фильтре', () => {
    const html = header()
    assert.match(html, /<div class="dc-toolbar">/)
    assert.match(html, /class="dcb-by"><span id="dcb-by-label">Колонки:<\/span>/)
    assert.match(html, /<span class="dcb-note">Переносить нельзя<\/span>/)
    assert.match(html, />\+ Добавить заявку<\/button>/)
    assert.doesNotMatch(html, /dc-reset|dc-filters-btn/)
    assert.doesNotMatch(header({ deleted: true }), /dcb-by|dcb-note/)
    assert.match(header({ filtersOn: 1 }), /<button type="button" class="dc-reset">Сбросить<\/button>/)
    assert.doesNotMatch(header({ onAdd: null }), /dc-new-btn/)
  })

  it('шапка ДС на телефоне: «+ Заявка», «Фильтры» с числом, вторая строка закрыта', () => {
    const html = header({ isPhone: true, filtersOn: 2 })
    assert.match(html, />\+ Заявка<\/button>/)
    assert.match(html, /aria-expanded="false">.*Фильтры \(2\)<\/button>/)
    assert.match(html, /placeholder="Поиск заявок"/)
    assert.doesNotMatch(html, /dc-toolbar|dc-reset/)
  })
})

const launch = browserLaunchOptions()

describe('Общие части заявок: шапка на странице', { skip: !launch && 'Нет Chromium/Chrome/Edge', timeout: 300000 }, () => {
  let stand
  let browser
  before(async () => {
    stand = await startStand(REPO)
    browser = await chromium.launch(launch)
  })
  after(async () => {
    await browser?.close()
    await stand?.server.close()
  })

  const SCREENS = {
    dp: { route: '/doc-check-requests', query: '&docCheck=1' },
    dc: { route: '/dc-requests', query: '&dcStats=1&dcBoard=1&dcSto=1' },
  }
  async function run(screen, viewport, body, extra = '') {
    const { route, query } = SCREENS[screen]
    const context = await browser.newContext({ viewport })
    try {
      const page = await context.newPage()
      const errors = []
      page.on('pageerror', (e) => errors.push(e.message))
      await page.goto(`${stand.url}?route=${encodeURIComponent(route)}${query}${extra}&latency=20&shell=1`)
      await page.locator('.dc-card').first().waitFor({ timeout: 120000 })
      await body(page)
      assert.deepEqual(errors, [])
    } finally {
      await context.close()
    }
  }
  const desktop = { width: 1366, height: 900 }

  it('«Сбросить» на поиск: в ДП/ДС появляется и очищает поле, в ДС — нет (там только фильтры)', async () => {
    await run('dp', desktop, async (page) => {
      assert.equal(await page.locator('.dc-reset').count(), 0)
      await page.locator('.dc-search').fill('Подрядчик')
      await page.locator('.dc-reset').click()
      assert.equal(await page.locator('.dc-search').inputValue(), '')
      assert.equal(await page.locator('.dc-reset').count(), 0)
    })
    await run('dc', desktop, async (page) => {
      await page.locator('.dc-search').fill('Подрядчик')
      assert.equal(await page.locator('.dc-search').inputValue(), 'Подрядчик')
      assert.equal(await page.locator('.dc-reset').count(), 0)
    })
  })

  it('на телефоне: ДП/ДС — «+ Новая заявка», ДС — «+ Заявка»; виды — внутри «Фильтров»', async () => {
    for (const [screen, add] of [['dp', '+ Новая заявка'], ['dc', '+ Заявка']]) {
      await run(screen, { width: 390, height: 844 }, async (page) => {
        assert.equal(await page.locator('.dc-new-btn').textContent(), add)
        assert.equal(await page.locator('.dc-toolbar').count(), 0)
        assert.equal(await page.locator('.dc-header-actions .dc-mode-toggle:not(.dc-filters-btn)', { hasText: 'Удалённые' }).count(), 0)
        const filters = page.locator('.dc-filters-btn')
        await filters.click()
        await page.locator('.dc-toolbar > .dc-toolbar-modes .dc-mode-toggle', { hasText: 'Удалённые' }).waitFor()
        // У ряда ДС свой класс страницы (перенос строк, dcBoardHeader.css).
        assert.equal(await page.locator('.dc-toolbar-modes.dcb-modes').count(), screen === 'dc' ? 1 : 0, screen)
        assert.equal(await filters.getAttribute('aria-expanded'), 'true', screen)
        await filters.click()
        assert.equal(await filters.getAttribute('aria-expanded'), 'false', screen)
        assert.equal(await page.locator('.dc-toolbar').count(), 0, screen)
      })
    }
  })

  it('поле поиска названо для диктора: в ДП/ДС и в ДС — каждое своими словами', async () => {
    for (const [screen, name] of [
      ['dp', 'Поиск заявок: контрагент, номер, объект, метка, примечание, исполнитель'],
      ['dc', 'Поиск по номеру заявки, объекту, контрагенту, номеру ДС и описанию работ'],
    ]) {
      await run(screen, desktop, async (page) => {
        assert.equal(await page.getByRole('searchbox', { name, exact: true }).count(), 1, screen)
      })
    }
  })

  // Фиолетовый цвет «Заключения ДП» не должен спорить с серым цветом завершённой заявки (DocCheckRequestsPage.css). Только
  // светлая тема: в тёмной название остаётся фиолетовым (так и на main) — правило темы сильнее серого.
  it('завершённое «Заключение ДП»: название и документ — тем же серым, что у обычной завершённой (светлая тема)', async () => {
    await run('dp', desktop, async (page) => {
      const card = page.locator('.dc-card[data-id="dcr-dpc-1"]')
      const colors = (id) => page.locator(`.dc-card[data-id="${id}"]`).evaluate((el) => [...el.querySelectorAll('.dc-card-name, .dc-card-doc')]
        .map((node) => getComputedStyle(node).color))
      const before = await colors('dcr-dpc-1')
      await card.locator('.dc-card-check').click()
      await page.locator('.dc-card.is-done.is-dp-conclusion[data-id="dcr-dpc-1"]').waitFor()
      await page.mouse.move(0, 0)
      const grey = await colors('dcr-4')
      assert.equal(grey.length, 2)
      assert.notDeepEqual(before, grey)
      assert.deepEqual(await colors('dcr-dpc-1'), grey)
    }, '&dcDpc=1')
  })

  // Доску «за шапку» тащат только в ДП/ДС (свойство onPointerDown общей шапки).
  it('за шапку доска тянется в ДП/ДС и не тянется в ДС', async () => {
    for (const [screen, moves] of [['dp', true], ['dc', false]]) {
      await run(screen, { width: 900, height: 800 }, async (page) => {
        const scrolled = () => page.locator('.sh-board').evaluate((el) => el.scrollLeft)
        assert.ok(await page.locator('.sh-board').evaluate((el) => el.scrollWidth > el.clientWidth), 'доска шире окна')
        const head = await page.locator('.dc-head h2').boundingBox()
        const y = head.y + head.height / 2
        await page.mouse.move(head.x + head.width - 2, y)
        await page.mouse.down()
        await page.mouse.move(Math.max(head.x + head.width - 260, 2), y, { steps: 12 })
        await page.mouse.up()
        assert.equal((await scrolled()) > 0, moves, `${screen}: ${await scrolled()}`)
      })
    }
  })
})
