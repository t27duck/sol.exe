import { expect, test } from '@playwright/test'
import { cardPoint, dragTo, drawCard } from './helpers.js'

/** @param {import('@playwright/test').Page} page @param {string} name */
async function playGame(page, name) {
  await page.getByRole('menuitem', { name: 'Game', exact: true }).click()
  await page.getByRole('menuitemradio', { name }).click()
  await page.waitForTimeout(200)
}

/**
 * Puts known cards on the waste and the first places of the base row, trading places with
 * whatever was there so the pack stays whole.
 * @param {import('@playwright/test').Page} page
 * @param {string} waste
 * @param {string[]} base
 */
async function arrange(page, waste, base) {
  await page.evaluate(
    ({ top, row }) => {
      const { state } = globalThis.solitaire
      const piles = () => [state.stock, state.waste, ...state.peaks]
      /** @param {string} id @param {any[]} into @param {number} at */
      const put = (id, into, at) => {
        const home = piles().find((pile) => pile.some((card) => card.id === id))
        const card = home.find((c) => c.id === id)
        const swap = into[at]
        home[home.indexOf(card)] = swap
        swap.faceUp = home === state.waste || state.peaks.indexOf(home) >= 18
        card.faceUp = true
        into[at] = card
      }
      put(top, state.waste, state.waste.length - 1)
      row.forEach((id, place) => put(id, state.peaks[18 + place], 0))
      globalThis.solitaire.refresh()
    },
    { top: waste, row: base },
  )
  await page.waitForTimeout(250)
}

const wasteTop = (page) => page.evaluate(() => globalThis.solitaire.state.waste.at(-1).id)

test.beforeEach(async ({ page }) => {
  await page.goto('/')
  await playGame(page, 'TriPeaks')
})

test('deals three peaks over a base of ten, and a card to start the waste', async ({ page }) => {
  await expect(page.locator('.titlebar__text').first()).toHaveText('TriPeaks')
  await expect(page.locator('.card')).toHaveCount(52)
  await expect(page.locator('.card:not(.card--down)')).toHaveCount(11)
})

test('tapping a card one away from the waste plays it', async ({ page }) => {
  await arrange(page, '5S', ['6H', '9C'])
  const at = await cardPoint(page, '6H')
  await page.mouse.click(at.x, at.y)
  await expect.poll(() => wasteTop(page)).toBe('6H')
  await expect(page.locator('.board__panel')).toContainText('Score:1')
})

test('a card that is not one away stays put', async ({ page }) => {
  await arrange(page, '5S', ['9C'])
  const at = await cardPoint(page, '9C')
  await page.mouse.click(at.x, at.y)
  await page.waitForTimeout(200)
  expect(await wasteTop(page)).toBe('5S')
})

test('a King plays on an Ace', async ({ page }) => {
  await arrange(page, 'AS', ['KH'])
  const at = await cardPoint(page, 'KH')
  await page.mouse.click(at.x, at.y)
  await expect.poll(() => wasteTop(page)).toBe('KH')
})

test('dragging a card onto the waste plays it', async ({ page }) => {
  await arrange(page, '5S', ['4D'])
  await dragTo(page, await cardPoint(page, '4D'), await cardPoint(page, '5S'))
  await expect.poll(() => wasteTop(page)).toBe('4D')
})

test('the stock turns a card onto the waste and ends the run', async ({ page }) => {
  await arrange(page, '5S', ['6H'])
  const at = await cardPoint(page, '6H')
  await page.mouse.click(at.x, at.y)
  await drawCard(page)
  const state = await page.evaluate(() => {
    const { state } = globalThis.solitaire
    return { stock: state.stock.length, run: state.run }
  })
  expect(state).toEqual({ stock: 22, run: 0 })
  // One for the card played, five off for the turn of the stock.
  await expect(page.locator('.board__panel')).toContainText('Score:-4')
  await expect(page.locator('.board__panel')).toContainText('Cards left:22')
  await page.keyboard.press('Control+z')
  await expect(page.locator('.board__panel')).toContainText('Score:1')
  await expect(page.locator('.board__panel')).toContainText('Cards left:23')
  expect(await page.evaluate(() => globalThis.solitaire.state.run)).toBe(1)
})

test('the keyboard plays a card with Enter', async ({ page }) => {
  await arrange(page, '5S', ['6H'])
  await page.locator('#board').focus()
  await page.keyboard.press('ArrowRight') // brings the cursor out on the base's first card
  await expect(page.locator('#announcer')).toContainText('6 of Hearts, Row 4, card 1')
  await page.keyboard.press('Enter')
  await expect.poll(() => wasteTop(page)).toBe('6H')
})

test('a win sweeps every card onto the waste and offers another deal', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.locator('#board').focus()
  for (const key of ['ArrowUp', 'ArrowUp', 'ArrowDown', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ArrowLeft', 'ArrowRight', 'b', 'a']) {
    await page.keyboard.press(key)
  }
  await expect(page.getByRole('dialog')).toContainText('You cleared all three peaks')
})
