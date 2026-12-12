import { expect, test } from '@playwright/test'
import { cardPoint, dragTo, drawCard, openMenuItem } from './helpers.js'

/** @param {import('@playwright/test').Page} page @param {string} name */
async function playGame(page, name) {
  await page.getByRole('menuitem', { name: 'Game', exact: true }).click()
  await page.getByRole('menuitemradio', { name }).click()
  await page.waitForTimeout(200)
}

/**
 * Sets up a known position on the base row and hands it back to the app: the base row is free
 * from the start, so these cards can all be played.
 * @param {import('@playwright/test').Page} page
 * @param {string[]} ids card ids for the base row, left to right; the rest of the row is left as dealt
 */
async function baseRow(page, ids) {
  await page.evaluate((wanted) => {
    const { state } = globalThis.solitaire
    const everywhere = [state.stock, state.waste, state.discard, ...state.pyramid]
    wanted.forEach((id, place) => {
      const home = everywhere.find((pile) => pile.some((card) => card.id === id))
      const card = home.find((c) => c.id === id)
      const swap = state.pyramid[21 + place][0]
      // Trade places, so the pack stays whole.
      home[home.indexOf(card)] = swap
      swap.faceUp = home !== state.stock ? true : false
      card.faceUp = true
      state.pyramid[21 + place] = [card]
    })
    globalThis.solitaire.refresh()
  }, ids)
  await page.waitForTimeout(250)
}

const discard = (page) => page.evaluate(() => globalThis.solitaire.state.discard.map((card) => card.id))

test.beforeEach(async ({ page }) => {
  await page.goto('/')
  await playGame(page, 'Pyramid')
})

test('deals a pyramid of 28 over a stock of 24', async ({ page }) => {
  await expect(page.locator('.titlebar__text').first()).toHaveText('Pyramid')
  await expect(page.locator('.card')).toHaveCount(52)
  const shape = await page.evaluate(() => {
    const { state } = globalThis.solitaire
    return { pyramid: state.pyramid.filter((pile) => pile.length === 1).length, stock: state.stock.length }
  })
  expect(shape).toEqual({ pyramid: 28, stock: 24 })
})

test('tapping a free King removes it', async ({ page }) => {
  await baseRow(page, ['KS'])
  const at = await cardPoint(page, 'KS')
  await page.mouse.click(at.x, at.y)
  await expect.poll(() => discard(page)).toEqual(['KS'])
  await expect(page.locator('#status-score')).toHaveText('Score: 13')
})

test('tapping two cards that make 13 removes them both', async ({ page }) => {
  await baseRow(page, ['6S', '7H'])
  for (const id of ['6S', '7H']) {
    const at = await cardPoint(page, id)
    await page.mouse.click(at.x, at.y)
  }
  await expect.poll(() => discard(page)).toEqual(['6S', '7H'])
})

test('dragging one card onto its partner removes the pair', async ({ page }) => {
  await baseRow(page, ['QD', 'AC'])
  await dragTo(page, await cardPoint(page, 'QD'), await cardPoint(page, 'AC'))
  await expect.poll(() => discard(page)).toEqual(['QD', 'AC'])
})

test('cards that do not make 13 stay where they are', async ({ page }) => {
  await baseRow(page, ['6S', '8H'])
  for (const id of ['6S', '8H']) {
    const at = await cardPoint(page, id)
    await page.mouse.click(at.x, at.y)
  }
  expect(await discard(page)).toEqual([])
})

test('the stock turns three onto the waste, and Ctrl+Z takes them back', async ({ page }) => {
  await drawCard(page)
  expect(await page.evaluate(() => globalThis.solitaire.state.waste.length)).toBe(3)
  await expect(page.locator('#status-score')).toHaveText('Score: -3')
  await page.keyboard.press('Control+z')
  expect(await page.evaluate(() => globalThis.solitaire.state.waste.length)).toBe(0)
  await expect(page.locator('#status-score')).toHaveText('Score: 0')
})

test('draw one is chosen in Options', async ({ page }) => {
  await openMenuItem(page, 'Game', 'Options…')
  await expect(page.getByLabel('Draw three')).toBeChecked()
  await page.getByLabel('Draw one').check()
  await page.getByRole('button', { name: 'OK' }).click()
  await expect.poll(() => page.evaluate(() => globalThis.solitaire.state.drawCount)).toBe(1)
  await drawCard(page)
  expect(await page.evaluate(() => globalThis.solitaire.state.waste.length)).toBe(1)
})

test('the number of passes is chosen in Options', async ({ page }) => {
  await openMenuItem(page, 'Game', 'Options…')
  await expect(page.getByLabel('Unlimited')).toBeChecked()
  await page.getByLabel('Three times').check()
  await page.getByRole('button', { name: 'OK' }).click()
  await expect.poll(() => page.evaluate(() => globalThis.solitaire.state.maxPasses)).toBe(3)
})

test('the keyboard picks a pair from the base row', async ({ page }) => {
  await baseRow(page, ['6S', '7H'])
  await page.locator('#board').focus()
  await page.keyboard.press('ArrowRight') // brings the cursor out on the base row's first card
  await expect(page.locator('#announcer')).toContainText('6 of Spades, Row 7, card 1')
  await page.keyboard.press('Enter')
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('Enter')
  await expect.poll(() => discard(page)).toEqual(['6S', '7H'])
})

test('a win sweeps everything to the discard pile and offers another deal', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.locator('#board').focus()
  for (const key of ['ArrowUp', 'ArrowUp', 'ArrowDown', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ArrowLeft', 'ArrowRight', 'b', 'a']) {
    await page.keyboard.press(key)
  }
  await expect(page.getByRole('dialog')).toContainText('You cleared the pyramid')
  expect(await discard(page)).toHaveLength(52)
})

test('a selected card pairs with the card behind it once nothing else covers that card', async ({ page }) => {
  // 7H on the base row at 21, and 6S above it at 15. Of the two cards over 15, clear 22 away
  // to the stock, so 21 is all that still covers it.
  await page.evaluate(() => {
    const { state } = globalThis.solitaire
    const everywhere = [state.stock, ...state.pyramid]
    for (const [id, position] of [['7H', 21], ['6S', 15]]) {
      const home = everywhere.find((pile) => pile.some((card) => card.id === id))
      const card = home.find((c) => c.id === id)
      const swap = state.pyramid[position][0]
      home[home.indexOf(card)] = swap
      swap.faceUp = home !== state.stock
      card.faceUp = true
      state.pyramid[position] = [card]
    }
    const gone = state.pyramid[22].pop()
    gone.faceUp = false
    state.stock.push(gone)
    globalThis.solitaire.refresh()
  })
  await page.waitForTimeout(250)

  const behind = page.locator('.card[data-card="6S"]')
  // Covered, it cannot be picked up, so the pointer does not offer it...
  await expect(behind).not.toHaveClass(/card--playable/)

  const front = await cardPoint(page, '7H')
  await page.mouse.click(front.x, front.y)
  // ...until the card it can pair with is held.
  await expect(behind).toHaveClass(/card--playable/)

  const at = await cardPoint(page, '6S')
  await page.mouse.click(at.x, at.y)
  await expect.poll(() => discard(page)).toEqual(['7H', '6S'])
})
