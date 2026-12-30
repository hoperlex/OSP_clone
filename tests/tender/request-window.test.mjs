// Окно заявки — одно для обоих экранов (components/requests/RequestWindow.jsx): Escape, щелчок мимо и Tab под окнами поверх и без
// них, несохранённое, возврат фокуса, форма поверх окна ДП/ДС и ссылка на другую заявку при ней, общая история. Стенд
// tests/tender/ui. Люди и файлы вымышлены.
import { describe, it, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { Buffer } from 'node:buffer'
import { chromium } from 'playwright'
import { startStand, browserLaunchOptions, REPO } from './lib/stand.mjs'

const launch = browserLaunchOptions()
const PDF = (name) => ({ name, mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4') })
const DP_FILE = 'ДП СУ2-001.pdf'
const CONCEPT = 'Понятийное соглашение СУ2.pdf'
const QUESTION = 'Сообщение в обсуждении не отправлено. Закрыть окно без него?'
const UNSAVED = 'Закрыть без сохранения?'
const DP = { route: '/doc-check-requests', extra: '&docCheck=1', window: '.dc-detail-modal', ready: '.sh-board__column .dc-card' }
const DS = { route: '/dc-requests', extra: '&dcStats=1&dcBoard=1&docCheckMd=1&shell=1', window: '.dcb-window', ready: '.dcb-board .dc-card' }

describe('Окно заявки: клавиши, окна поверх, фокус и история', { skip: !launch && 'Нет Chromium/Chrome/Edge', timeout: 900000 }, () => {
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

  // view.answer — что ответить на вопросы браузера; все вопросы и сообщения — в view.dialogs.
  const run = async (screen, extra, body, { width = 1600, height = 950 } = {}) => {
    const context = await browser.newContext({ locale: 'ru-RU', viewport: { width, height }, isMobile: width < 500, hasTouch: width < 500 })
    const page = await context.newPage()
    page.setDefaultTimeout(15000)
    const errors = []
    const view = { page, screen, dialogs: [], answer: true }
    page.on('pageerror', (e) => errors.push(e.message))
    page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push(m.text()) })
    page.on('dialog', (d) => { view.dialogs.push(d.message()); (view.answer ? d.accept() : d.dismiss()).catch(() => {}) })
    try {
      await page.goto(`${stand.url}?route=${screen.route}&latency=0${screen.extra}${extra}`)
      await page.locator(screen.ready).first().waitFor({ timeout: 120000 })
      await body(view)
      assert.deepEqual(errors, [])
    } finally { await context.close().catch(() => {}) }
  }

  const win = (v) => v.page.locator(v.screen.window)
  const title = (v, id) => v.page.locator(v.screen === DP ? `.sh-board__column .dc-card[data-id="${id}"] .dc-card-title` : `.dcb-board .dc-card[data-id="${id}"] .dc-card-title`)
  const open = async (v, id) => {
    await title(v, id).click()
    await win(v).waitFor()
    return win(v)
  }
  const gone = (v) => win(v).waitFor({ state: 'detached' })
  // Окно на месте и после паузы: закрытие произошло бы сразу.
  const stays = async (v, what) => {
    await v.page.waitForTimeout(150)
    assert.equal(await win(v).count(), 1, what)
  }
  const inside = (v, selector) => v.page.evaluate((s) => !!document.activeElement?.closest(s), selector)
  // Tab и Shift+Tab по кругу: фокус из окна не выходит.
  const tabStays = async (v, selector, times = 40) => {
    for (const key of ['Tab', 'Shift+Tab']) {
      for (let i = 0; i < times; i += 1) {
        await v.page.keyboard.press(key)
        assert.ok(await inside(v, selector), `${key} №${i + 1} ушёл из ${selector}`)
      }
    }
  }
  const focusOn = (v, selector) => v.page.waitForFunction((s) => document.activeElement?.matches(s), selector)
  const talkField = (v) => win(v).getByRole('textbox', { name: 'Новое сообщение' })
  const tab = (v, name) => win(v).getByRole('tab', { name, exact: true })
  const clickOutside = (v) => v.page.mouse.click(5, 5)
  const navigate = (v, path) => v.page.evaluate((to) => window.__navigate(to), path)
  // Ответ базы, который тест придерживает (hold.wait) и отпускает сам.
  const gate = (v, name) => v.page.evaluate((key) => {
    window.__gates ||= {}
    window.__releases ||= {}
    window.__gates[key] = new Promise((done) => { window.__releases[key] = done })
  }, name)
  const release = (v, name) => v.page.evaluate((key) => window.__releases[key](), name)

  it('ДП/ДС без введённого: окно берёт фокус, закрывается по Escape и щелчку мимо, фокус — на карточку', async () => {
    await run(DP, '', async (v) => {
      for (const close of [() => v.page.keyboard.press('Escape'), () => clickOutside(v)]) {
        await open(v, 'dcr-2')
        assert.ok(await inside(v, '.dc-detail-modal'))
        await win(v).locator('.dcr-doc-chip').first().waitFor()
        await tabStays(v, '.dc-detail-modal', 15)
        await close()
        await gone(v)
        await focusOn(v, '.sh-board__column .dc-card[data-id="dcr-2"] .dc-card-title')
        assert.deepEqual(v.dialogs, [])
      }
    })
  })

  it('ДП/ДС из реестра и с карточки телефона: фокус возвращается на строку и карточку', async () => {
    for (const size of [{}, { width: 390, height: 844 }]) {
      await run(DP, '', async (v) => {
        await v.page.getByRole('group', { name: 'Вид' }).getByRole('button', { name: 'Реестр', exact: true }).click()
        const item = v.page.locator('[data-dc-open="dcr-2"]')
        await item.waitFor({ timeout: 120000 })
        await item.click()
        await win(v).waitFor()
        await v.page.keyboard.press('Escape')
        await gone(v)
        await focusOn(v, '[data-dc-open="dcr-2"]')
      }, size)
    }
  })

  it('ДП/ДС: карточки больше нет на экране — фокус на доску; строки — на таблицу', async () => {
    await run(DP, '', async (v) => {
      v.answer = true
      await open(v, 'dcr-2')
      await win(v).locator('.dc-detail-actions').getByRole('button', { name: 'Удалить' }).click()
      await gone(v)
      await focusOn(v, '.sh-board')
      await v.page.getByRole('group', { name: 'Вид' }).getByRole('button', { name: 'Реестр', exact: true }).click()
      await v.page.locator('[data-dc-open="dcr-3"]').click()
      await win(v).waitFor()
      await win(v).locator('.dc-detail-actions').getByRole('button', { name: 'Удалить' }).click()
      await gone(v)
      await focusOn(v, '.dc-table-wrap')
    })
  })

  for (const [what, enter, check] of [
    ['сообщение', async (v) => talkField(v).fill('Не дописано'), QUESTION],
    ['ссылка Larix', async (v) => win(v).getByRole('textbox', { name: 'Ссылка Larix' }).fill('cpm.su10.larix.ru/contract/1'), UNSAVED],
    ['правка имени файла', async (v) => {
      await win(v).locator('.dcr-doc-chip-main', { hasText: DP_FILE }).click()
      await win(v).locator('.dcr-doc-edit-input').waitFor()
    }, UNSAVED],
  ]) {
    it(`ДП/ДС, не сохранено (${what}): Escape и щелчок мимо окно не трогают, «×» и «Закрыть» спрашивают`, async () => {
      await run(DP, '', async (v) => {
        await open(v, 'dcr-2')
        await talkField(v).waitFor()
        await enter(v)
        v.answer = false
        // Фокус вне поля ввода: из самого поля Escape окно не закрывает и без введённого.
        await win(v).locator('.dc-detail-head h3').click()
        await v.page.keyboard.press('Escape')
        await clickOutside(v)
        await stays(v, 'Escape и щелчок мимо')
        assert.deepEqual(v.dialogs, [])
        await win(v).locator('.modal-close').click()
        await win(v).locator('.dc-detail-actions').getByRole('button', { name: 'Закрыть' }).click()
        await stays(v, 'отказ закрыть')
        assert.deepEqual(v.dialogs, [check, check])
        // На «Истории» набранного не видно — Escape спрашивает.
        await tab(v, 'История').click()
        await v.page.keyboard.press('Escape')
        await stays(v, 'отказ на «Истории»')
        assert.deepEqual(v.dialogs, [check, check, check])
        v.answer = true
        await win(v).locator('.modal-close').click()
        await gone(v)
      })
    })
  }

  it('«История» прячет «Общую», а не снимает: набранное, ссылка Larix и переписка на месте; вставка в спрятанную не идёт', async () => {
    await run(DP, '', async (v) => {
      await open(v, 'dcr-2')
      await talkField(v).fill('Не дописано')
      await win(v).getByRole('textbox', { name: 'Ссылка Larix' }).fill('cpm.su10.larix.ru/1')
      const field = await talkField(v).elementHandle()
      await tab(v, 'История').click()
      assert.equal(await win(v).locator('.dc-general-talk').isVisible(), false)
      const took = await win(v).locator('.dc-detail-head').evaluate((el) => {
        const data = new DataTransfer()
        data.items.add(new File([new Uint8Array([1])], 'image.png', { type: 'image/png' }))
        return !el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }))
      })
      assert.equal(took, false, 'вставка на «Истории»')
      await tab(v, 'Общая').click()
      assert.equal(await field.evaluate((el) => el.isConnected), true, 'поле то же самое')
      assert.equal(await talkField(v).inputValue(), 'Не дописано')
      assert.equal(await win(v).getByRole('textbox', { name: 'Ссылка Larix' }).inputValue(), 'cpm.su10.larix.ru/1')
      assert.equal(await win(v).locator('.dc-talk-pending-item').count(), 0)
    })
  })

  // Просмотр файла поверх окна: сам держит фокус и Tab, Escape закрывает только его, фокус — туда, где был.
  const previewCheck = async (v, opener) => {
    await opener.click()
    const preview = v.page.locator('.s3-doc-preview')
    await preview.waitFor()
    assert.equal(await preview.getAttribute('role'), 'dialog')
    assert.ok(await inside(v, '.s3-doc-preview'), 'фокус — в просмотре')
    await tabStays(v, '.s3-doc-preview', 6)
    // Ctrl+V мимо: поверх окна открыто другое.
    const took = await v.page.evaluate(() => {
      const data = new DataTransfer()
      data.items.add(new File([new Uint8Array([1])], 'image.png', { type: 'image/png' }))
      return !document.querySelector('.s3-doc-preview').dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }))
    })
    assert.equal(took, false, 'вставка под просмотром')
    // Tab мог уйти в документ (iframe): клавиш оттуда страница не получает.
    await preview.evaluate((el) => el.focus())
    await v.page.keyboard.press('Escape')
    await preview.waitFor({ state: 'detached' })
    await stays(v, 'Escape в просмотре')
    assert.ok(await opener.evaluate((el) => el === document.activeElement), 'фокус вернулся на кнопку')
    assert.deepEqual(v.dialogs, [])
  }

  it('ДП/ДС: просмотр из «Документов» и из переписки', async () => {
    await run(DP, '&dcChatFiles=1', async (v) => {
      await open(v, 'dcr-2')
      await previewCheck(v, win(v).getByRole('button', { name: `Просмотр ${DP_FILE}` }))
      await v.page.keyboard.press('Escape')
      await gone(v)
      await open(v, 'dcr-3')
      await previewCheck(v, win(v).locator('.dc-talk-file-name').first())
    })
  })

  it('«Заявки на ДС»: просмотр из «Документов» и из переписки', async () => {
    await run(DS, '&dcTalk=1', async (v) => {
      await open(v, 'd2')
      await win(v).locator('.dc-talk-msg').first().waitFor()
      await previewCheck(v, win(v).locator('.rq-docs').getByRole('button', { name: /^Просмотр / }).first())
      await previewCheck(v, win(v).locator('.dc-talk-file-name').first())
    })
  })

  it('«.md» поверх окна ДП/ДС: Escape и Tab — его, окно остаётся', async () => {
    await run(DP, '&docCheckMd=1', async (v) => {
      await open(v, 'dcr-2')
      const button = win(v).getByRole('button', { name: `Файл .md есть: ${CONCEPT}`, exact: true })
      await button.click()
      await v.page.locator('.doc-md-menu').getByRole('menuitem', { name: 'Посмотреть' }).click()
      await v.page.locator('.dc-md-dialog .dc-md-text').waitFor()
      assert.equal(await v.page.locator('.doc-check-page > .modal-overlay[inert]').count(), 1, 'окно под «.md» выключено')
      await tabStays(v, '.dc-md-dialog', 6)
      await v.page.keyboard.press('Escape')
      await v.page.locator('.dc-md-dialog').waitFor({ state: 'detached' })
      await stays(v, 'Escape в «.md»')
      assert.ok(await inside(v, '.dc-detail-modal'))
    })
  })

  it('форма поверх окна ДП/ДС: Escape не закрывает ни её, ни окно; Tab из формы не уходит; «×» возвращает фокус на «Изменить»', async () => {
    await run(DP, '', async (v) => {
      await open(v, 'dcr-2')
      const edit = win(v).locator('.dc-detail-actions').getByRole('button', { name: 'Изменить' })
      await edit.click()
      const form = v.page.locator('.dc-form-modal')
      await form.waitFor()
      assert.equal(await win(v).count(), 1, 'окно под формой')
      assert.ok(await inside(v, '.dc-form-modal'), 'фокус — в форме')
      assert.equal(await v.page.locator('.doc-check-page > .modal-overlay[inert]').count(), 1, 'окно под формой выключено')
      await tabStays(v, '.dc-form-modal', 30)
      await v.page.keyboard.press('Escape')
      await v.page.waitForTimeout(150)
      assert.equal(await form.count(), 1)
      await stays(v, 'Escape в форме')
      await form.locator('.modal-close').click()
      await form.waitFor({ state: 'detached' })
      await stays(v, '«×» формы')
      assert.ok(await edit.evaluate((el) => el === document.activeElement), 'фокус вернулся на «Изменить»')
      // Сохранение: окно остаётся и показывает новое, «История» перечитана.
      await tab(v, 'История').click()
      await win(v).locator('.dc-history li').or(win(v).getByText('Изменений пока нет')).first().waitFor()
      const before = await win(v).locator('.dc-history li').count()
      await edit.click()
      await form.getByRole('textbox', { name: /Примечание/ }).fill('Новое примечание из формы')
      await form.getByRole('button', { name: 'Сохранить' }).click()
      await form.waitFor({ state: 'detached' })
      await v.page.waitForFunction((n) => document.querySelectorAll('.dc-detail-modal .dc-history li').length > n, before)
      await tab(v, 'Общая').click()
      await win(v).getByText('Новое примечание из формы').waitFor()
    })
  })

  it('ссылка на другую заявку при открытой форме: без введённого форма закрывается, с введённым — вопрос', async () => {
    await run(DP, '', async (v) => {
      await open(v, 'dcr-2')
      const edit = () => win(v).locator('.dc-detail-actions').getByRole('button', { name: 'Изменить' }).click()
      const form = v.page.locator('.dc-form-modal')
      const number = () => win(v).locator('.dc-detail-head .dc-chip--id').innerText()
      const first = await number()
      await edit()
      await form.waitFor()
      await navigate(v, '/doc-check-requests?request=dcr-3')
      await form.waitFor({ state: 'detached' })
      await v.page.waitForFunction((was) => document.querySelector('.dc-detail-head .dc-chip--id')?.textContent !== was, first)
      assert.deepEqual(v.dialogs, [])
      const second = await number()
      await edit()
      await form.getByRole('textbox', { name: /Примечание/ }).fill('Введённое в форме')
      v.answer = false
      await navigate(v, '/doc-check-requests?request=dcr-2')
      await v.page.waitForFunction(() => !window.location.search.includes('request='))
      await v.page.waitForTimeout(200)
      assert.deepEqual(v.dialogs, [UNSAVED])
      assert.equal(await form.count(), 1, 'форма осталась')
      assert.equal(await form.getByRole('textbox', { name: /Примечание/ }).inputValue(), 'Введённое в форме')
      assert.equal(await number(), second, 'заявка прежняя')
      v.answer = true
      await navigate(v, '/doc-check-requests?request=dcr-2')
      await form.waitFor({ state: 'detached' })
      await v.page.waitForFunction((was) => document.querySelector('.dc-detail-head .dc-chip--id')?.textContent === was, first)
      assert.deepEqual(v.dialogs, [UNSAVED, UNSAVED])
    })
  })

  it('ссылка на другую заявку при несохранённой ссылке Larix спрашивает, при одном сообщении — нет', async () => {
    await run(DP, '', async (v) => {
      await open(v, 'dcr-2')
      const number = () => win(v).locator('.dc-detail-head .dc-chip--id').innerText()
      const first = await number()
      await win(v).getByRole('textbox', { name: 'Ссылка Larix' }).fill('cpm.su10.larix.ru/2')
      v.answer = false
      await navigate(v, '/doc-check-requests?request=dcr-3')
      await v.page.waitForTimeout(200)
      assert.deepEqual(v.dialogs, [UNSAVED])
      assert.equal(await number(), first)
      assert.equal(await win(v).getByRole('textbox', { name: 'Ссылка Larix' }).inputValue(), 'cpm.su10.larix.ru/2')
      await win(v).getByRole('textbox', { name: 'Ссылка Larix' }).fill('')
      await talkField(v).fill('Черновик')
      await navigate(v, '/doc-check-requests?request=dcr-3')
      await v.page.waitForFunction((was) => document.querySelector('.dc-detail-head .dc-chip--id')?.textContent !== was, first)
      assert.deepEqual(v.dialogs, [UNSAVED], 'черновик сообщения сохранён — вопроса нет')
      await navigate(v, '/doc-check-requests?request=dcr-2')
      await v.page.waitForFunction((was) => document.querySelector('.dc-detail-head .dc-chip--id')?.textContent === was, first)
      assert.equal(await talkField(v).inputValue(), 'Черновик')
    })
  })

  // Роль, которую о назначениях спрашивают на каждое возвращение на вкладку.
  const ALERT = '&dcDpc=1&dpAlert=1&dpRecipient=0&asRole=lawyer&asUser=lawyer-1&asName=Тестов%20Тест'
  const raiseAlert = async (v) => {
    await v.page.evaluate(() => { window.__addAssigned('dcr-1', 'assignee'); document.dispatchEvent(new Event('visibilitychange')) })
    const alert = v.page.locator('.dpa-dialog')
    await alert.waitFor()
    return alert
  }

  // Уведомления ведёт «база» доски ДП/ДС (docCheck=1) — странице «Заявок на ДС» оповещение достаётся так же, как в App.jsx.
  for (const [name, screen, extra, id] of [['ДП/ДС', DP, '', 'dcr-2'], ['«Заявки на ДС»', DS, '&docCheck=1', 'd2']]) {
    it(`${name}: Escape в окне-оповещении поверх окна заявки его не закрывает, Tab из оповещения не уходит`, async () => {
      await run(screen, `${extra}${ALERT}`, async (v) => {
        await open(v, id)
        await win(v).locator('.dcr-doc-chip').first().waitFor()
        const alert = await raiseAlert(v)
        await v.page.keyboard.press('Escape')
        await tabStays(v, '.dpa-dialog', 4)
        await stays(v, 'Escape в оповещении')
        assert.equal(await alert.count(), 1)
      })
    })
  }

  it('окна «Заявок на ДС» с вводом поверх окна: Escape не закрывает ни их, ни окно заявки, Tab из них не уходит', async () => {
    await run(DS, '', async (v) => {
      await open(v, 'd2')
      const check = async (box, close) => {
        await box.waitFor()
        assert.equal(await v.page.locator('.dcb-window-host > .modal-overlay[inert]').count(), 1, 'окно заявки выключено')
        await v.page.waitForFunction(() => document.activeElement?.closest('.modal-overlay:not(:has(.dcb-window))'))
        await tabStays(v, '.modal-overlay:not(:has(.dcb-window))', 12)
        await v.page.keyboard.press('Escape')
        await v.page.waitForTimeout(150)
        assert.equal(await box.count(), 1, 'окно с вводом на месте')
        await stays(v, 'окно заявки на месте')
        await close()
        await box.waitFor({ state: 'detached' })
        assert.ok(await inside(v, '.dcb-window'), 'фокус вернулся в окно заявки')
      }
      await win(v).getByRole('button', { name: 'Изменить' }).click()
      const form = v.page.locator('.modal', { has: v.page.getByRole('heading', { name: 'Редактировать заявку' }) })
      await check(form, () => form.locator('.modal-close').click())
      const verdict = v.page.locator('.dcr-verdict-modal')
      await win(v).locator('.dcr-verdict-add, .dcr-verdict-badge').first().click()
      await check(verdict, () => verdict.locator('.modal-close').click())
      const upload = v.page.locator('.dcr-doc-modal')
      const chooser = v.page.waitForEvent('filechooser')
      await win(v).getByRole('button', { name: 'Добавить файл: Рабочие документы' }).click()
      await (await chooser).setFiles([PDF('Смета.pdf')])
      await check(upload, () => upload.locator('.modal-close').click())
    })
  })

  it('история: читается постранично, сбой — «Повторить», своя запись перечитывает', async () => {
    await run(DS, '&dcSto=1', async (v) => {
      await v.page.evaluate(() => {
        const rows = Array.from({ length: 1001 }, (_, i) => ({ id: `h${String(i).padStart(4, '0')}`, dc_request_id: 'd2', event_type: 'field_updated',
          description: `Поле: ${i} → ${i + 1}`, changed_by_name: 'Тестов', changed_by_role: 'admin', changed_at: new Date(Date.UTC(2026, 0, 1) + i * 1000).toISOString() }))
        window.__fakeDb.dc_request_audit_log = [...rows, ...(window.__fakeDb.dc_request_audit_log || [])]
        window.__fail = true
        window.__fakeHold = (q) => (window.__fail && q.table === 'dc_request_audit_log' && q.op === 'select' ? { error: { message: 'сбой' } } : {})
      })
      await open(v, 'd2')
      await tab(v, 'История').click()
      await win(v).getByText('Не удалось загрузить.').waitFor()
      assert.equal(await win(v).getByText('Изменений пока нет').count(), 0)
      await v.page.evaluate(() => { window.__fail = false })
      await win(v).getByRole('button', { name: 'Повторить' }).click()
      await win(v).locator('.dc-history li').nth(1000).waitFor()
      const last = win(v).locator('.dc-history li').last()
      assert.equal(await last.locator('.dc-history-event').innerText(), 'Поле')
      assert.equal(await last.locator('.dc-history-text').innerText(), '0 → 1')
      assert.equal(await last.locator('.dc-history-who').innerText(), 'Тестов (admin)')
      // Своя запись: пока она без ответа, открыли «Историю» — после ответа новая строка встаёт наверх без переоткрытия.
      await tab(v, 'Общая').click()
      await gate(v, 'write')
      await v.page.evaluate(() => { window.__fakeHold = (q) => (q.table === 'dc_requests' && q.op === 'update' ? { wait: window.__gates.write } : {}) })
      await win(v).locator('.dc-box', { hasText: 'Расчётная часть' }).locator('.dc-status-picker .fdrop-trigger').click()
      await v.page.locator('.fdrop-panel .fdrop-option').nth(1).click()
      await tab(v, 'История').click()
      await win(v).locator('.dc-history li').nth(1000).waitFor()
      const before = await win(v).locator('.dc-history li').count()
      await release(v, 'write')
      await v.page.waitForFunction((n) => document.querySelectorAll('.dcb-window .dc-history li').length > n, before)
      assert.equal(await win(v).locator('.dc-history li', { hasText: /СТО/ }).count(), 1)
    })
  })

  // ── Фокус ушёл из документа просмотра ──
  // Документ — в iframe с другого адреса, как настоящий: клавиш из него страница не получает, и фокус по Tab выходит сам.
  const remoteFiles = async (v) => {
    await v.page.route('https://fake-s3.invalid/**', (route) => route.fulfill({ contentType: 'text/html; charset=utf-8', body: '<button>В документе</button>' }))
    await v.page.evaluate(() => {
      window.__fakeRemoteFiles = true
      // «Хранилище» стенда отдаёт только известные ему файлы.
      window.__fakeFiles ||= {}
      for (const d of window.__fakeDb.s3_documents) window.__fakeFiles[d.s3_key] ||= 'data:application/pdf;base64,JVBERi0xLjQ='
    })
  }
  const activePlace = (v) => v.page.evaluate(() => {
    const el = document.activeElement
    if (!el || el === document.body) return 'body'
    return el.closest('.s3-doc-preview') ? (el.tagName === 'IFRAME' ? 'iframe' : 'preview') : `${el.tagName} ${el.className}`
  })
  // Документ — в другом процессе: фокус по Tab переходит в него не сразу, и несколько миллисекунд страница видит body.
  // Пережидаем только body: остался на нём — фокус потерян. Любое другое место читается сразу.
  const settledPlace = async (v) => {
    await v.page.waitForFunction(() => !!document.activeElement && document.activeElement !== document.body, null, { timeout: 2000 }).catch(() => {})
    return activePlace(v)
  }
  const tabOut = async (v, opener) => {
    await opener.click()
    const preview = v.page.locator('.s3-doc-preview')
    const inDocument = v.page.frameLocator('.s3-doc-preview iframe').getByRole('button', { name: 'В документе' })
    await inDocument.click()
    for (let i = 0; i < 5; i += 1) {
      await v.page.keyboard.press('Tab')
      assert.match(await settledPlace(v), /^(preview|iframe)$/, `Tab №${i + 1} из документа`)
    }
    // Из просмотра назад по Tab — снова в документ.
    await preview.evaluate((el) => el.focus())
    await v.page.keyboard.press('Shift+Tab')
    assert.equal(await settledPlace(v), 'iframe', 'iframe — в круге Tab')
    await inDocument.click()
    await v.page.keyboard.press('Tab')
    // Выход из документа тоже не мгновенный: нажатый раньше Escape ушёл бы в документ.
    await v.page.waitForFunction(() => document.activeElement?.classList.contains('s3-doc-preview'), null, { timeout: 2000 })
    await v.page.keyboard.press('Escape')
    await preview.waitFor({ state: 'detached' })
    await stays(v, 'Escape после ухода из документа')
  }

  it('ДП/ДС: фокус ушёл из документа просмотра — не на окно под ним; Escape закрывает только просмотр, следующий — окно', async () => {
    await run(DP, '&dcChatFiles=1', async (v) => {
      await remoteFiles(v)
      await open(v, 'dcr-2')
      await tabOut(v, win(v).getByRole('button', { name: `Просмотр ${DP_FILE}` }))
      await v.page.keyboard.press('Escape')
      await gone(v)
      await open(v, 'dcr-3')
      await tabOut(v, win(v).locator('.dc-talk-file-name').first())
      // Клавиша из окна под просмотром (фокус всё же там) — тоже просмотру.
      await win(v).locator('.dc-talk-file-name').first().click()
      await v.page.locator('.s3-doc-preview').waitFor()
      await win(v).locator('.modal-close').evaluate((el) => el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })))
      await v.page.locator('.s3-doc-preview').waitFor({ state: 'detached' })
      await stays(v, 'Escape из окна под просмотром')
    })
  })

  it('«Заявки на ДС»: фокус ушёл из документа просмотра — возвращается в него; Escape закрывает только просмотр', async () => {
    await run(DS, '&dcTalk=1', async (v) => {
      await remoteFiles(v)
      await open(v, 'd2')
      await win(v).locator('.dc-talk-msg').first().waitFor()
      await tabOut(v, win(v).locator('.rq-docs').getByRole('button', { name: /^Просмотр .*\.pdf/ }).first())
    })
  })

  it('чужое модальное окно поверх просмотра: фокус и Escape — его, просмотр остаётся', async () => {
    await run(DP, ALERT, async (v) => {
      await open(v, 'dcr-2')
      await win(v).getByRole('button', { name: `Просмотр ${DP_FILE}` }).click()
      const preview = v.page.locator('.s3-doc-preview')
      await preview.waitFor()
      const alert = await raiseAlert(v)
      await alert.locator('button').last().focus()
      assert.ok(await inside(v, '.dpa-dialog'), 'фокус не отнят у оповещения')
      await alert.locator('button').last().evaluate((el) => el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })))
      await v.page.waitForTimeout(150)
      assert.equal(await preview.count(), 1, 'Escape оповещения не закрывает просмотр')
    })
  })

  it('имя файла, правленное в просмотре, — введённое: ссылка на другую заявку спрашивает', async () => {
    await run(DP, '', async (v) => {
      await open(v, 'dcr-2')
      await win(v).getByRole('button', { name: `Просмотр ${DP_FILE}` }).click()
      const preview = v.page.locator('.s3-doc-preview')
      await preview.getByRole('button', { name: 'Переименовать' }).click()
      await preview.getByRole('textbox', { name: 'Новое имя файла' }).fill('Другое имя')
      v.answer = false
      await navigate(v, '/doc-check-requests?request=dcr-3')
      await v.page.waitForFunction(() => !window.location.search.includes('request='))
      await v.page.waitForTimeout(200)
      assert.deepEqual(v.dialogs, [UNSAVED])
      assert.equal(await preview.getByRole('textbox', { name: 'Новое имя файла' }).inputValue(), 'Другое имя')
    })
  })

  // ── Ссылка на другую заявку, пока форма пишет ──
  const saveHeld = async (v, op, reply = {}) => {
    await gate(v, 'save')
    await v.page.evaluate(([kind, extra]) => {
      window.__fakeHold = (q) => (q.table === 'doc_check_requests' && q.op === kind ? { wait: window.__gates.save, ...extra } : {})
    }, [op, reply])
  }
  const linkWaits = async (v, form) => {
    await navigate(v, '/doc-check-requests?request=dcr-3')
    await v.page.waitForTimeout(300)
    assert.deepEqual(v.dialogs, [], 'пока пишется — без вопроса')
    assert.equal(await form.count(), 1)
  }
  const number = (v) => win(v).locator('.dc-detail-head .dc-chip--id').innerText()

  for (const [what, failed] of [['записалась — форма закрывается, новая заявка открывается без вопроса', false],
    ['отказ — форма с набранным на месте, вопрос как обычно', true]]) {
    it(`ссылка на другую заявку, пока форма пишет: ${what}`, async () => {
      await run(DP, '', async (v) => {
        await open(v, 'dcr-2')
        const first = await number(v)
        await win(v).locator('.dc-detail-actions').getByRole('button', { name: 'Изменить' }).click()
        const form = v.page.locator('.dc-form-modal')
        await form.getByRole('textbox', { name: /Примечание/ }).fill('Пишется')
        await saveHeld(v, 'update', failed ? { error: { message: 'сбой записи' } } : {})
        await form.getByRole('button', { name: 'Сохранить' }).click()
        v.answer = !failed
        await linkWaits(v, form)
        await release(v, 'save')
        if (failed) {
          // Сообщение об отказе, затем вопрос ссылки.
          for (let i = 0; i < 50 && v.dialogs.length < 2; i += 1) await v.page.waitForTimeout(100)
          await v.page.waitForTimeout(200)
          assert.match(v.dialogs[0], /Не удалось сохранить заявку/)
          assert.deepEqual(v.dialogs.slice(1), [UNSAVED])
          assert.equal(await form.getByRole('textbox', { name: /Примечание/ }).inputValue(), 'Пишется')
          assert.equal(await number(v), first)
        } else {
          await form.waitFor({ state: 'detached' })
          await v.page.waitForFunction((was) => document.querySelector('.dc-detail-head .dc-chip--id')?.textContent !== was, first)
          assert.deepEqual(v.dialogs, [])
        }
      })
    })
  }

  it('ссылка на заявку, пока создаётся новая: ждёт записи и открывается без вопроса', async () => {
    await run(DP, '', async (v) => {
      await v.page.getByRole('button', { name: '+ Новая заявка' }).click()
      const form = v.page.locator('.dc-form-modal')
      await form.getByRole('textbox', { name: /Примечание/ }).fill('Новая по письму')
      await saveHeld(v, 'insert')
      await form.getByRole('button', { name: /Сохранить|Создать|Добавить/ }).last().click()
      await linkWaits(v, form)
      await release(v, 'save')
      await form.waitFor({ state: 'detached' })
      await win(v).waitFor()
      assert.deepEqual(v.dialogs, [])
    })
  })

  // Затемнение формы и окна мышь не пропускает — кнопки под ними нажимаем из кода, как это сделал бы Enter на них.
  const press = (locator) => locator.evaluate((el) => el.click())
  const headerAdd = (v) => v.page.getByRole('button', { name: '+ Новая заявка' })
  const columnAdd = (v) => v.page.locator('.sh-board').getByRole('button', { name: /^Добавить заявку:/ }).last()

  it('«+» колонки, пока форма пишет: открытая не заменяется, после ответа закрыта, заявка одна', async () => {
    await run(DP, '', async (v) => {
      const count = () => v.page.evaluate(() => window.__fakeDb.doc_check_requests.length)
      const before = await count()
      await headerAdd(v).click()
      const form = v.page.locator('.dc-form-modal')
      await form.getByRole('textbox', { name: /Примечание/ }).fill('Одна заявка')
      const column = await form.locator('.dc-detail-sub').innerText()
      await saveHeld(v, 'insert')
      await form.getByRole('button', { name: /Сохранить|Создать|Добавить/ }).last().click()
      await press(columnAdd(v))
      assert.equal(await form.locator('.dc-detail-sub').innerText(), column, 'форма прежняя')
      await release(v, 'save')
      await form.waitFor({ state: 'detached' })
      await v.page.waitForFunction(() => window.__supabaseStats.active === 0)
      assert.equal(await count(), before + 1)
    })
  })

  it('открытая форма другой не заменяется: «+ Новая заявка», «+» колонки и «Изменить»', async () => {
    await run(DP, '', async (v) => {
      await open(v, 'dcr-2')
      const edit = win(v).locator('.dc-detail-actions button', { hasText: 'Изменить' })
      await edit.click()
      const form = v.page.locator('.dc-form-modal')
      const note = form.getByRole('textbox', { name: /Примечание/ })
      const same = async (heading, text) => {
        assert.equal(await form.locator('h3').innerText(), heading)
        assert.equal(await note.inputValue(), text)
      }
      await note.fill('Правка')
      await press(headerAdd(v))
      await same('Изменить заявку', 'Правка')
      await press(columnAdd(v))
      await same('Изменить заявку', 'Правка')
      await form.locator('.modal-close').click()
      await form.waitFor({ state: 'detached' })
      await press(headerAdd(v))
      await note.fill('Новая')
      await press(edit)
      await same('Новая заявка на проверку', 'Новая')
    })
  })

  // ── Значение уже пишется: ссылка о нём не спрашивает, отказ не молчит ──
  const WRITES = [
    { what: 'ссылка Larix', table: 'doc_check_requests', gone: /^Ссылка Larix не сохранена: сбой записи$/,
      start: async (v) => {
        const field = win(v).getByRole('textbox', { name: 'Ссылка Larix' })
        await field.fill('cpm.su10.larix.ru/contract/5')
        await field.press('Enter')
      },
      stored: () => window.__fakeDb.doc_check_requests.find((r) => r.id === 'dcr-2').larix_url === 'cpm.su10.larix.ru/contract/5',
      inline: (v) => win(v).locator('.dc-larix-error') },
    { what: 'имя файла в просмотре', table: 's3_documents', gone: /^Файл «ДП СУ2-001\.pdf» не переименован: сбой записи$/,
      start: async (v) => {
        await win(v).getByRole('button', { name: `Просмотр ${DP_FILE}` }).click()
        const preview = v.page.locator('.s3-doc-preview')
        await preview.getByRole('button', { name: 'Переименовать' }).click()
        await preview.getByRole('textbox', { name: 'Новое имя файла' }).fill('Пишется')
        await preview.getByRole('button', { name: 'Сохранить' }).click()
      },
      stored: () => window.__fakeDb.s3_documents.some((d) => d.file_name === 'Пишется.pdf'),
      inline: (v) => v.page.locator('.s3-doc-rename-error') },
  ]
  for (const { what, table, gone: message, start, stored, inline } of WRITES) {
    const held = async (v, reply) => {
      await open(v, 'dcr-2')
      await win(v).locator('.dcr-doc-chip').first().waitFor()
      await gate(v, 'write')
      await v.page.evaluate(([name, extra]) => {
        window.__fakeHold = (q) => (q.table === name && q.op === 'update' ? { wait: window.__gates.write, ...extra } : {})
      }, [table, reply])
      await start(v)
    }
    const leave = async (v) => {
      const first = await number(v)
      await navigate(v, '/doc-check-requests?request=dcr-3')
      await v.page.waitForFunction((was) => document.querySelector('.dc-detail-head .dc-chip--id')?.textContent !== was, first)
      assert.deepEqual(v.dialogs, [], 'пишется — без вопроса')
    }
    it(`${what}: пока пишется, ссылка на другую заявку не спрашивает, записанное остаётся`, async () => {
      await run(DP, '', async (v) => {
        await held(v, {})
        await leave(v)
        await release(v, 'write')
        await v.page.waitForFunction(stored)
        assert.deepEqual(v.dialogs, [])
      })
    })
    it(`${what}: отказ после смены заявки — сообщением с причиной`, async () => {
      await run(DP, '', async (v) => {
        await held(v, { error: { message: 'сбой записи' } })
        await leave(v)
        await release(v, 'write')
        for (let i = 0; i < 50 && !v.dialogs.length; i += 1) await v.page.waitForTimeout(100)
        assert.equal(v.dialogs.length, 1)
        assert.match(v.dialogs[0], message)
      })
    })
    it(`${what}: отказ при поле на экране — в нём, и значение снова несохранённое`, async () => {
      await run(DP, '', async (v) => {
        await held(v, { error: { message: 'сбой записи' } })
        await release(v, 'write')
        await inline(v).waitFor()
        assert.match(await inline(v).innerText(), /сбой записи/)
        assert.deepEqual(v.dialogs, [])
        v.answer = false
        await navigate(v, '/doc-check-requests?request=dcr-3')
        for (let i = 0; i < 50 && !v.dialogs.length; i += 1) await v.page.waitForTimeout(100)
        assert.deepEqual(v.dialogs, [UNSAVED])
      })
    })
  }

  it('ссылка на другую заявку, пока удаляется прежняя: открывшееся окно остаётся', async () => {
    await run(DP, '', async (v) => {
      await open(v, 'dcr-2')
      const first = await number(v)
      await saveHeld(v, 'update')
      await win(v).locator('.dc-detail-actions').getByRole('button', { name: 'Удалить' }).click()
      await navigate(v, '/doc-check-requests?request=dcr-3')
      await v.page.waitForFunction((was) => document.querySelector('.dc-detail-head .dc-chip--id')?.textContent !== was, first)
      await release(v, 'save')
      await v.page.waitForFunction(() => window.__supabaseStats.active === 0)
      await v.page.waitForTimeout(300)
      assert.equal(await win(v).count(), 1)
      assert.notEqual(await number(v), first)
    })
  })

  // ── Реестр и Signal после сохранения формы ──
  it('после сохранения формы «Открыть в реестре» и «Экспортировать в Signal» появляются без переоткрытия, не мигают; поздний ответ прежнего чтения не берётся', async () => {
    await run(DP, '&dcRegistry=1&signal=1&signalUpload=1', async (v) => {
      await gate(v, 'registry')
      await gate(v, 'signal')
      await v.page.evaluate(() => {
        const db = window.__fakeDb
        db.s3_documents.push({ id: 't-signal', owner_type: 'doc_check_request', owner_id: 'dcr-4', doc_category: null, file_name: 'Скан.pdf',
          s3_key: 'doc-check/dcr-4/scan.pdf', created_at: '2026-11-20T09:00:00Z' })
        window.__fakeTouch('s3_documents')
        const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
        const context = () => (window.__linked
          ? json(200, { contract: { id: 'k-new', displayId: 3333, recordType: 'dp' }, current: null, signalLink: null, linkChoice: true, filesList: true })
          : json(404, { error: 'Не найдено', code: 'not_found' }))
        // Первые чтения — из открытия окна: отвечают поздно и тем, что было до записи.
        let signalCalls = 0
        window.__signal.routes.unshift({ method: 'GET', re: /^\/api\/signal\/requests\/dcr-4\/upload$/, run: async () => {
          window.__signalCalls = signalCalls + 1
          if (!signalCalls++) {
            const before = context()
            await window.__gates.signal
            return before
          }
          // Перечитывание отвечает не сразу: сброшенный на это время значок был бы виден.
          await new Promise((done) => setTimeout(done, 400))
          return window.__signalStatus ? json(window.__signalStatus, { error: 'Ответ стенда' }) : context()
        } })
        let registryReads = 0
        window.__fakeHold = (q) => {
          if (q.table === 'contracts' && q.op === 'select' && q.filters.some((f) => f.col === 'doc_check_request_id')) {
            if (!registryReads++) return { wait: window.__gates.registry, stale: true }
            return { delay: 400 }
          }
          return q.table === 'doc_check_requests' && q.op === 'update' ? { delay: 200 } : {}
        }
        // Триггер базы: записали заявку — документ внесён в реестр.
        const previous = window.__fakeAfter.doc_check_requests
        window.__fakeAfter.doc_check_requests = (op, row, old) => {
          previous?.(op, row, old)
          if (op !== 'update' || row.id !== 'dcr-4' || window.__linked) return
          window.__linked = true
          db.contracts.push({ ...db.contracts.find((c) => c.id === 'k-dcr-2'), id: 'k-new', display_id: 3333, contract_number: 'НОВ-1', doc_check_request_id: 'dcr-4' })
          window.__fakeTouch('contracts')
        }
      })
      await open(v, 'dcr-4')
      await win(v).locator('.dcr-doc-chip').first().waitFor()
      const registry = win(v).locator('.dc-detail-registry')
      const exporting = win(v).locator('button[title="Экспортировать в Signal"]')
      assert.equal(await registry.count() + await exporting.count(), 0)
      const form = v.page.locator('.dc-form-modal')
      const save = async (note) => {
        await win(v).locator('.dc-detail-actions').getByRole('button', { name: 'Изменить' }).click()
        await form.getByRole('textbox', { name: /Примечание/ }).fill(note)
        await form.getByRole('button', { name: 'Сохранить' }).click()
        await form.waitFor({ state: 'detached' })
      }
      await save('Первая правка')
      await registry.waitFor()
      await exporting.first().waitFor()
      await release(v, 'registry')
      await release(v, 'signal')
      await v.page.waitForTimeout(400)
      assert.equal(await registry.count(), 1, 'поздний ответ реестра не берётся')
      assert.ok(await exporting.count() > 0, 'поздний ответ Signal не берётся')
      // Следующая запись перечитывает, прежние на время чтения не пропадают.
      await win(v).evaluate((el) => {
        window.__blink = []
        new MutationObserver(() => {
          if (!el.querySelector('.dc-detail-registry')) window.__blink.push('реестр')
          if (!el.querySelector('button[title="Экспортировать в Signal"]')) window.__blink.push('signal')
        }).observe(el, { childList: true, subtree: true })
      })
      await save('Вторая правка')
      await v.page.waitForTimeout(900)
      assert.deepEqual(await v.page.evaluate(() => window.__blink), [])
      // Сбой перечитывания значок не снимает, отказ (договора нет или не виден) — снимает.
      const reread = async (status, note) => {
        const calls = await v.page.evaluate((code) => { window.__signalStatus = code; return window.__signalCalls }, status)
        await save(note)
        await v.page.waitForFunction((n) => window.__signalCalls > n, calls)
        await v.page.waitForTimeout(700)
      }
      await reread(500, 'Третья правка')
      assert.ok(await exporting.count() > 0, 'сбой значок не снимает')
      await reread(404, 'Четвёртая правка')
      assert.equal(await exporting.count(), 0, 'отказ значок снимает')
      assert.equal(await registry.count(), 1)
    })
  })

  // ── Что перечитывается и что не трогается ──
  const reads = (v, table) => v.page.evaluate((t) => window.__supabaseStats.requests.filter((r) => r.table === t && r.op === 'select').length, table)

  it('«История» перечитывается после записи ссылки Larix и файла, ответивших уже при открытой «Истории»', async () => {
    await run(DP, '', async (v) => {
      await open(v, 'dcr-2')
      await win(v).locator('.dcr-doc-chip').first().waitFor()
      const reread = async (what, start) => {
        await gate(v, what)
        await start()
        await tab(v, 'История').click()
        await win(v).locator('.dc-history li').or(win(v).getByText('Изменений пока нет')).first().waitFor()
        const before = await reads(v, 'doc_check_request_audit_log')
        await release(v, what)
        await v.page.waitForFunction((n) => window.__supabaseStats.requests
          .filter((r) => r.table === 'doc_check_request_audit_log' && r.op === 'select').length > n, before, { timeout: 5000 })
          .catch(() => assert.fail(`«История» не перечитана после записи: ${what}`))
        await tab(v, 'Общая').click()
      }
      await reread('larix', async () => {
        await v.page.evaluate(() => { window.__fakeHold = (q) => (q.table === 'doc_check_requests' && q.op === 'update' ? { wait: window.__gates.larix } : {}) })
        const field = win(v).getByRole('textbox', { name: 'Ссылка Larix' })
        await field.fill('cpm.su10.larix.ru/contract/7')
        await field.press('Enter')
      })
      await reread('file', async () => {
        await v.page.evaluate(() => { window.__fakeHold = (q) => (q.table === 's3_documents' && q.op === 'update' ? { wait: window.__gates.file } : {}) })
        await win(v).locator('.rq-doc-move').first().press('Enter')
        await v.page.getByRole('menuitem').first().click()
      })
    })
  })

  it('возвращение на «Общую» читает файлы и ссылку Larix заново', async () => {
    await run(DP, '', async (v) => {
      await open(v, 'dcr-2')
      await win(v).locator('.dcr-doc-chip').first().waitFor()
      await tab(v, 'История').click()
      await v.page.evaluate(() => {
        window.__fakeDb.s3_documents.push({ id: 't-late', owner_type: 'doc_check_request', owner_id: 'dcr-2', doc_category: null,
          file_name: 'Пришёл позже.pdf', s3_key: 'doc-check/dcr-2/late.pdf', created_at: '2026-11-20T09:00:00Z' })
        window.__fakeTouch('s3_documents')
        window.__fakeDb.doc_check_requests.find((r) => r.id === 'dcr-2').larix_url = 'cpm.su10.larix.ru/later'
        window.__fakeTouch('doc_check_requests')
      })
      await tab(v, 'Общая').click()
      await win(v).locator('.dcr-doc-chip', { hasText: 'Пришёл позже.pdf' }).waitFor({ timeout: 5000 })
      await win(v).locator('.dc-larix-link a', { hasText: 'larix.ru/later' }).waitFor({ timeout: 5000 })
    })
  })

  it('сообщения под просмотром файла прочитанными не становятся — только когда переписка снова видна', async () => {
    await run(DP, '&asUser=user-1&dcTalkSince=0&dcComments=2', async (v) => {
      await gate(v, 'talk')
      await v.page.evaluate(() => {
        window.__fakeDb.s3_documents.push({ id: 't-scan', owner_type: 'doc_check_request', owner_id: 'dcr-3', doc_category: null,
          file_name: 'Скан.pdf', s3_key: 'doc-check/dcr-3/scan.pdf', created_at: '2026-11-20T09:00:00Z' })
        window.__fakeTouch('s3_documents')
        window.__fakeHold = (q) => (q.table === 'doc_check_request_comments' && q.op === 'select' ? { wait: window.__gates.talk } : {})
      })
      await open(v, 'dcr-3')
      await win(v).getByRole('button', { name: 'Просмотр Скан.pdf' }).click()
      await v.page.locator('.s3-doc-preview').waitFor()
      await release(v, 'talk')
      await win(v).locator('.dc-talk-msg').first().waitFor()
      await v.page.waitForTimeout(400)
      const seen = () => v.page.evaluate(() => window.__fakeDb.doc_check_talk_reads['user-1']?.seen['dcr-3'] || 0)
      assert.equal(await seen(), 0, 'под просмотром')
      await v.page.keyboard.press('Escape')
      await v.page.waitForFunction(() => window.__fakeDb.doc_check_talk_reads['user-1']?.seen['dcr-3'] > 0)
    })
  })

  it('заявка пропала из списка, пока открыта форма: окно под ней закрывается, фокус остаётся в форме', async () => {
    await run(DP, '', async (v) => {
      await open(v, 'dcr-2')
      await win(v).locator('.dc-detail-actions').getByRole('button', { name: 'Изменить' }).click()
      const form = v.page.locator('.dc-form-modal')
      const note = form.getByRole('textbox', { name: /Примечание/ })
      await note.fill('Набрано')
      // Тихое перечитывание — по возвращении на вкладку не чаще раза в полминуты: «проматываем» часы.
      await v.page.evaluate(() => {
        const now = Date.now
        Date.now = () => now() + 60000
        window.__fakeDb.doc_check_requests = window.__fakeDb.doc_check_requests.filter((r) => r.id !== 'dcr-2')
        window.__fakeTouch('doc_check_requests')
        window.dispatchEvent(new Event('focus'))
      })
      await gone(v)
      await v.page.waitForTimeout(150)
      assert.ok(await note.evaluate((el) => el === document.activeElement), 'фокус — там же, в форме')
    })
  })

  it('Escape, погашенный самим элементом окна (defaultPrevented), окно не закрывает', async () => {
    await run(DP, '', async (v) => {
      await open(v, 'dcr-2')
      const button = win(v).locator('.modal-close')
      await button.evaluate((el) => el.addEventListener('keydown', (e) => { if (e.key === 'Escape') e.preventDefault() }))
      await button.focus()
      await v.page.keyboard.press('Escape')
      await stays(v, 'Escape погашен элементом')
      await win(v).locator('.dc-detail-head h3').click()
      await v.page.keyboard.press('Escape')
      await gone(v)
    })
  })

  for (const [what, failing] of [['прежние строки', false], ['прежний отказ', true]]) {
    it(`«История»: поздний ответ прежнего чтения не берётся (${what})`, async () => {
      await run(DP, '', async (v) => {
        await gate(v, 'first')
        await gate(v, 'write')
        await v.page.evaluate((fail) => {
          const db = window.__fakeDb
          db.doc_check_request_audit_log = db.doc_check_request_audit_log.filter((r) => r.request_id !== 'dcr-2')
          let first = true
          window.__fakeHold = (q) => {
            if (q.table === 'doc_check_requests' && q.op === 'update') return { wait: window.__gates.write }
            if (q.table !== 'doc_check_request_audit_log' || q.op !== 'select' || !first) return {}
            first = false
            return fail ? { wait: window.__gates.first, error: { message: 'сбой' } } : { wait: window.__gates.first, stale: true }
          }
          if (fail) return
          const previous = window.__fakeAfter.doc_check_requests
          window.__fakeAfter.doc_check_requests = (op, row, old) => {
            previous?.(op, row, old)
            db.doc_check_request_audit_log.push({ id: 'h-new', request_id: row.id, event_type: 'registry_party_kept', description: 'Ссылка Larix добавлена',
              changed_by_name: 'Тестов', changed_by_role: 'admin', changed_at: '2026-12-01T10:00:00Z' })
            window.__fakeTouch('doc_check_request_audit_log')
          }
        }, failing)
        await open(v, 'dcr-2')
        const field = win(v).getByRole('textbox', { name: 'Ссылка Larix' })
        await field.fill('cpm.su10.larix.ru/contract/9')
        await field.press('Enter')
        await tab(v, 'История').click()
        await win(v).getByText('Загрузка…').waitFor()
        await release(v, 'write')
        const fresh = failing ? win(v).getByText('Изменений пока нет') : win(v).locator('.dc-history li', { hasText: 'Ссылка Larix добавлена' })
        await fresh.waitFor()
        await release(v, 'first')
        await v.page.waitForTimeout(300)
        assert.equal(await fresh.count(), 1, 'свежее на месте')
        assert.equal(await win(v).getByText('Не удалось загрузить.').count(), 0)
      })
    })
  }
})
