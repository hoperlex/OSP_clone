// Расчёт места карточки доски (src/shared/ui/board/place.js) без браузера. Жесты и разметка — shared-board.test.mjs.
import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { dropPlace } from '../../src/shared/ui/board/place.js'

const column = (size) => Array.from({ length: size }, (_, i) => `c${i + 1}`)
// Бросок карточки «x» из другой колонки под последнюю показанную.
const under = (targetIds, limit) => dropPlace({
  dropped: { column: 'to', beforeId: null }, from: 'from', fromIds: ['x'], targetIds, draggedId: 'x', limit, byDate: false, canPlace: true,
})

describe('Доска: место карточки при броске под последнюю показанную', () => {
  it('из другой колонки карточка остаётся на виду при любом числе карточек около порции', () => {
    for (const limit of [20, 40]) {
      for (const size of [0, 1, limit - 1, limit, limit + 1, limit * 2]) {
        const ids = column(size)
        const { beforeId, reveal } = under(ids, limit)
        const after = [...ids]
        after.splice(beforeId === null ? size : ids.indexOf(beforeId), 0, 'x')
        const at = `${size} из ${limit}`
        assert.ok(after.indexOf('x') < limit + (reveal ? 1 : 0), `${at}: карточка скрыта`)
        assert.equal(reveal, size >= limit, `${at}: лишняя карточка на виду`)
        assert.equal(beforeId, ids[limit] ?? null, `${at}: место`)
      }
    }
  })

  it('без «Показать ещё» показаны все — добавлять нечего', () => {
    assert.deepEqual(under(column(45), Infinity), { beforeId: null, reveal: false })
  })

  it('переложенная другим человеком за порцию, пока её несли, остаётся на виду', () => {
    // Карточка «x» уже в колонке броска, на месте at из 45 остальных.
    const drop = (at, beforeId = null, rest = column(45)) => {
      const ids = [...rest.slice(0, at), 'x', ...rest.slice(at)]
      return dropPlace({
        dropped: { column: 'to', beforeId }, from: 'to', fromIds: ids, targetIds: ids, draggedId: 'x', limit: 20,
        byDate: false, canPlace: true,
      })
    }
    assert.deepEqual(drop(45), { beforeId: 'c21', reveal: true }, 'в конец колонки')
    assert.deepEqual(drop(30), { beforeId: 'c21', reveal: true }, 'в середину скрытых')
    // Первой скрытой она уже стоит там, куда её бросили: записывать нечего, но показать надо.
    assert.deepEqual(drop(20), { same: true, reveal: true }, 'первой скрытой')
    assert.deepEqual(drop(20, null, column(20)), { same: true, reveal: true }, 'первой скрытой и последней в колонке')
    assert.deepEqual(drop(3), { beforeId: 'c20', reveal: false }, 'была среди показанных')
    assert.deepEqual(drop(45, 'c3'), { beforeId: 'c3', reveal: false }, 'брошена между показанными')
  })

  it('в своей колонке лишнюю не показывают', () => {
    for (const size of [19, 20, 21]) {
      const ids = column(size)
      const result = dropPlace({
        dropped: { column: 'to', beforeId: null }, from: 'to', fromIds: ids, targetIds: ids, draggedId: 'c1', limit: 20,
        byDate: false, canPlace: true,
      })
      assert.equal(result.reveal, false, `${size}`)
    }
  })
})
