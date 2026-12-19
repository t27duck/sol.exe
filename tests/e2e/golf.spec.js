import { expect, test } from '@playwright/test'
import { cardPoint, dragTo, drawCard, openMenuItem, pilePoint } from './helpers.js'

/** @param {import('@playwright/test').Page} page @param {string} name */
async function playGame(page, name) {
  await page.getByRole('menuitem', { name: 'Game', exact: true }).click()
  await page.getByRole('menuitemradio', { name }).click()
  await page.waitForTimeout(200)
}

/**
 * Puts known cards on the waste and at the foot of the first columns, trading places with
 * whatever was there so the pack stays whole.
 * @param {import('@playwright/test').Page} page
 * @param {string} waste
 * @param {string[]} feet
 */
async function arrange(page, waste, feet) {
  await page.evaluate(
    ({ top, last }) => {
      const { state } = globalThis.solitaire
      const piles = () => [state.stock, state.waste, ...state.tableau]
      /** @param {string} id @param {any[]} into @param {number} at */
      const put = (id, into, at) => {
        const home = piles().find((pile) => pile.some((card) => card.id === id))
        const card = home.find((c) => c.id === id)
        const swap = into[at]
        home[home.indexOf(card)] = swap
        swap.faceUp = home !== state.stock
        card.faceUp = true
        into[at] = card
      }
      put(top, state.waste, state.waste.length - 1)
      last.forEach((id, column) => put(id, state.tableau[column], state.tableau[column].length - 1))
      globalThis.solitaire.refresh()
    },
    { top: waste, last: feet },
  )
  await page.waitForTimeout(250)
}

const wasteTop = (page) => page.evaluate(() => globalThis.solitaire.state.waste.at(-1).id)

test.beforeEach(async ({ page }) => {
  await page.goto('/')
  await playGame(page, 'Golf')
})

test('deals seven columns of five, a card to start the waste, and counts the stock', async ({ page }) => {
  await expect(page.locator('.titlebar__text').first()).toHaveText('Golf')
  await expect(page.locator('.card')).toHaveCount(52)
  await expect(page.locator('.card:not(.card--down)')).toHaveCount(36)
  await expect(page.locator('.board__panel')).toHaveText('16')
})

test('tapping a column\'s last card one away from the waste plays it', async ({ page }) => {
  await arrange(page, '5S', ['6H', '9C'])
  let at = await cardPoint(page, '9C')
  await page.mouse.click(at.x, at.y)
  expect(await wasteTop(page)).toBe('5S')
  at = await cardPoint(page, '6H')
  await page.mouse.click(at.x, at.y)
  await expect.poll(() => wasteTop(page)).toBe('6H')
  await expect(page.locator('.statusbar')).toContainText('Score: 34')
})

test('a card can be dragged onto the waste', async ({ page }) => {
  await arrange(page, '5S', ['4D'])
  await dragTo(page, await cardPoint(page, '4D'), await pilePoint(page, 'waste'))
  await expect.poll(() => wasteTop(page)).toBe('4D')
})

test('turning the stock counts down and undo counts back up', async ({ page }) => {
  await drawCard(page)
  await expect(page.locator('.board__panel')).toHaveText('15')
  await page.keyboard.press('Control+z')
  await expect(page.locator('.board__panel')).toHaveText('16')
})

test('the wrap option lets an Ace go on a King', async ({ page }) => {
  await openMenuItem(page, 'Game', 'Options…')
  await page.getByLabel('Wrap King and Ace').check()
  await page.getByRole('button', { name: 'OK' }).click()
  await page.waitForTimeout(200)
  expect(await page.evaluate(() => globalThis.solitaire.state.wrap)).toBe(true)

  await arrange(page, 'KS', ['AH'])
  const at = await cardPoint(page, 'AH')
  await page.mouse.click(at.x, at.y)
  await expect.poll(() => wasteTop(page)).toBe('AH')
})

test('with Kings blocking, a Queen will not go on a King', async ({ page }) => {
  await openMenuItem(page, 'Game', 'Options…')
  await page.getByLabel('Nothing plays on a King').check()
  await page.getByRole('button', { name: 'OK' }).click()
  await page.waitForTimeout(200)
  expect(await page.evaluate(() => globalThis.solitaire.state.kingsBlock)).toBe(true)

  await arrange(page, 'KS', ['QH'])
  const at = await cardPoint(page, 'QH')
  await page.mouse.click(at.x, at.y)
  await page.waitForTimeout(250)
  expect(await wasteTop(page)).toBe('KS')
})

test('a win sweeps every card away and offers another deal', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.locator('#board').focus()
  for (const key of ['ArrowUp', 'ArrowUp', 'ArrowDown', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ArrowLeft', 'ArrowRight', 'b', 'a']) {
    await page.keyboard.press(key)
  }
  await expect(page.getByRole('dialog')).toContainText('You cleared every column')
})
