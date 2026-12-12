import { expect, test } from '@playwright/test'
import { cardPoint, dragTo, drawCard, openMenuItem } from './helpers.js'

/** @param {import('@playwright/test').Page} page @param {string} name */
async function playGame(page, name) {
  await page.getByRole('menuitem', { name: 'Game', exact: true }).click()
  await page.getByRole('menuitemradio', { name }).click()
  await page.waitForTimeout(200)
}

/** @param {import('@playwright/test').Page} page */
const spiderState = (page) =>
  page.evaluate(() => {
    const { state, variant } = globalThis.solitaire
    return {
      game: variant.id,
      gameNumber: state.gameNumber,
      score: state.score,
      stock: state.stock.length,
      tableau: state.tableau.map((column) => column.map((card) => ({ id: card.id, faceUp: card.faceUp }))),
    }
  })

test.beforeEach(async ({ page }) => {
  await page.goto('/')
  await playGame(page, 'Spider')
})

test('deals Spider: ten columns, a stock of fifty and a new title', async ({ page }) => {
  await expect(page.locator('.titlebar__text').first()).toHaveText('Spider Solitaire')
  await expect(page).toHaveTitle('Spider Solitaire')
  await expect(page.locator('.pile--tableau')).toHaveCount(10)
  await expect(page.locator('.pile--foundation')).toHaveCount(8)
  await expect(page.locator('.card')).toHaveCount(104)

  const state = await spiderState(page)
  expect(state.game).toBe('spider')
  expect(state.stock).toBe(50)
  expect(state.tableau.map((column) => column.length)).toEqual([6, 6, 6, 6, 5, 5, 5, 5, 5, 5])
  await expect(page.locator('.board__panel')).toContainText('Score:500')
  await expect(page.locator('.board__panel')).toContainText('Moves:0')
  await expect(page.locator('#status-score')).toBeHidden()
})

test('clicking the stock deals a card onto every column', async ({ page }) => {
  await drawCard(page)
  const state = await spiderState(page)
  expect(state.stock).toBe(40)
  expect(state.tableau.every((column) => column.at(-1)?.faceUp)).toBe(true)
  await expect(page.locator('.board__panel')).toContainText('Score:499')
  await expect(page.locator('.board__panel')).toContainText('Moves:1')
})

test('drags a card onto one a rank higher', async ({ page }) => {
  // Find a legal move on whatever was dealt, and play it with the mouse.
  const found = await page.evaluate(() => {
    const { state, variant } = globalThis.solitaire
    for (let from = 0; from < 10; from++) {
      for (let to = 0; to < 10; to++) {
        if (variant.canMove(state, `t${from}`, `t${to}`, 1)) {
          return { from: `t${from}`, to: `t${to}`, card: state.tableau[from].at(-1).id }
        }
      }
    }
    return null
  })
  test.skip(!found, 'this deal opens with no move')
  if (!found) return

  const target = await page.evaluate((to) => globalThis.solitaire.state.tableau[Number(to.slice(1))].at(-1).id, found.to)
  await dragTo(page, await cardPoint(page, found.card), await cardPoint(page, target))

  const state = await spiderState(page)
  expect(state.tableau[Number(found.to.slice(1))].at(-1)?.id).toBe(found.card)
  await expect(page.locator('.board__panel')).toContainText('Score:499')
})

test('will not deal while a column is empty, and says why', async ({ page }) => {
  await page.evaluate(() => {
    const { state } = globalThis.solitaire
    // Clear a column, as though its cards had been played away.
    state.tableau[9].length = 0
    globalThis.solitaire.refresh()
  })
  await drawCard(page)
  await expect(page.locator('#status-message')).toHaveText(/Fill every column/)
  expect((await spiderState(page)).stock).toBe(50)
})

test('switching games keeps each hand where it was left', async ({ page }) => {
  await drawCard(page)
  const spider = await spiderState(page)

  await playGame(page, 'Klondike')
  await expect(page.locator('.titlebar__text').first()).toHaveText('Solitaire')
  await expect(page.locator('.card')).toHaveCount(52)
  const klondikeNumber = await page.evaluate(() => globalThis.solitaire.state.gameNumber)
  await drawCard(page)

  await playGame(page, 'Spider')
  expect(await spiderState(page)).toEqual(spider)

  await page.reload()
  expect(await spiderState(page)).toEqual(spider)

  await playGame(page, 'Klondike')
  expect(await page.evaluate(() => globalThis.solitaire.state.gameNumber)).toBe(klondikeNumber)
  expect(await page.evaluate(() => globalThis.solitaire.state.waste.length)).toBe(1)
})

test('the difficulty is chosen in Options and deals a new game', async ({ page }) => {
  await openMenuItem(page, 'Game', 'Options…')
  await page.getByLabel('Four suits (hard)').check()
  await page.getByRole('button', { name: 'OK' }).click()

  // The dialog answers asynchronously, so wait for the new deal rather than reading straight away.
  await expect
    .poll(() =>
      page.evaluate(() => {
        const { state } = globalThis.solitaire
        return new Set([...state.stock, ...state.tableau.flat()].map((card) => card.suit)).size
      }),
    )
    .toBe(4)
  expect(await page.evaluate(() => globalThis.solitaire.state.suits)).toBe(4)
})

test('Spider keeps its own statistics', async ({ page }) => {
  await drawCard(page)
  await page.keyboard.press('F2')
  await openMenuItem(page, 'Game', 'Statistics…')
  await expect(page.getByRole('row', { name: /Games played/ })).toContainText('1')
  await page.getByRole('button', { name: 'OK' }).click()

  await playGame(page, 'Klondike')
  await openMenuItem(page, 'Game', 'Statistics…')
  await expect(page.getByRole('row', { name: /Games played/ })).toContainText('0')
})

test('the Konami code wins Spider and plays the cascade', async ({ page }) => {
  await page.locator('#board').focus()
  for (const key of ['ArrowUp', 'ArrowUp', 'ArrowDown', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ArrowLeft', 'ArrowRight', 'b', 'a']) {
    await page.keyboard.press(key)
  }
  await expect(page.locator('.board--cascading')).toHaveCount(1)
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toContainText('You win')
})

test('the keyboard cursor walks all ten columns', async ({ page }) => {
  await page.locator('#board').focus()
  await page.keyboard.press('ArrowRight')
  for (let i = 0; i < 9; i++) await page.keyboard.press('ArrowRight')
  await expect(page.locator('#announcer')).toContainText('Column 10')
  // The stock is under the last column, as in Windows: down off the bottom of it.
  await page.keyboard.press('ArrowDown')
  await expect(page.locator('#announcer')).toContainText('Stock, 50 cards')
  await page.keyboard.press('ArrowUp')
  await expect(page.locator('#announcer')).toContainText('Column 10')
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Enter')
  expect((await spiderState(page)).stock).toBe(40)
})

test('the stock shows a stack per deal left, and any of them deals', async ({ page }) => {
  const stacks = () =>
    page.evaluate(() => {
      const xs = globalThis.solitaire.state.stock.map((card) => {
        const element = /** @type {HTMLElement|null} */ (document.querySelector(`.card[data-card="${card.id}"]`))
        return element?.style.getPropertyValue('--x')
      })
      return new Set(xs).size
    })
  expect(await stacks()).toBe(5)

  // Click the leftmost stack, well clear of the stock's own outline.
  const first = await page.evaluate(() => globalThis.solitaire.state.stock[0].id)
  const box = await page.locator(`.card[data-card="${first}"]`).boundingBox()
  if (!box) throw new Error('no stock card')
  await page.mouse.click(box.x + 3, box.y + box.height / 2)
  await expect.poll(stacks).toBe(4)
})

test('the finished suits and the stock sit under the columns', async ({ page }) => {
  const top = async (selector) => (await page.locator(selector).boundingBox())?.y ?? 0
  const columns = await top('.pile[data-pile="t0"]')
  expect(await top('.pile[data-pile="stock"]')).toBeGreaterThan(columns)
  expect(await top('.pile[data-pile="f0"]')).toBeGreaterThan(columns)
  expect(await top('.board__panel')).toBeGreaterThan(columns)
})

test('a win lifts the finished suits into a row across the top', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.locator('#board').focus()
  for (const key of ['ArrowUp', 'ArrowUp', 'ArrowDown', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ArrowLeft', 'ArrowRight', 'b', 'a']) {
    await page.keyboard.press(key)
  }
  await expect(page.getByRole('dialog')).toContainText('You win')

  const box = async (pile) => page.locator(`.pile[data-pile="${pile}"]`).boundingBox()
  const columnTop = (await box('t0'))?.y
  for (let i = 0; i < 8; i++) {
    const suit = await box(`f${i}`)
    const column = await box(`t${i + 1}`)
    expect(suit?.y).toBe(columnTop)
    expect(suit?.x).toBe(column?.x)
  }
})
