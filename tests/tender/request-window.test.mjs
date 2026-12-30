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

  it('Escape в окне-оповещении поверх окна заявки его не закрывает', async () => {
    // Роль, которую о назначениях спрашивают на каждое возвращение на вкладку.
    await run(DP, '&dcDpc=1&dpAlert=1&dpRecipient=0&asRole=lawyer&asUser=lawyer-1&asName=Тестов%20Тест', async (v) => {
      await open(v, 'dcr-2')
      await win(v).locator('.dcr-doc-chip').first().waitFor()
      await v.page.evaluate(() => { window.__addAssigned('dcr-1', 'assignee'); document.dispatchEvent(new Event('visibilitychange')) })
      const alert = v.page.locator('.dpa-dialog')
      await alert.waitFor()
      await v.page.keyboard.press('Escape')
      await tabStays(v, '.dpa-dialog', 4)
      await stays(v, 'Escape в оповещении')
      assert.equal(await alert.count(), 1)
    })
  })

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
    await run(DS, '', async (v) => {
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
    })
  })
})
