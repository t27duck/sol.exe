import { expect, test } from '@playwright/test'
import { drawCard, gameState, openMenuItem, selectGame } from './helpers.js'

/** Where the game in progress is saved; see src/state/storage.js. */
const GAME_KEY = 'solexe.game'

test('a game in progress is picked up again after a reload', { tag: '@once' }, async ({ page }) => {
  await page.goto('/')
  await expect(page.locator('.card')).toHaveCount(52)

  await selectGame(page, 4242)
  await drawCard(page)
  await drawCard(page)
  const before = await gameState(page)
  expect(before.gameNumber).toBe(4242)

  await page.reload()
  await expect(page.locator('.card')).toHaveCount(52)

  const after = await gameState(page)
  expect(after.gameNumber).toBe(4242)
  expect(after.waste).toEqual(before.waste)
  expect(after.stock).toBe(before.stock)
  expect(after.tableau).toEqual(before.tableau)
})

test('abandoning a game counts it as a loss in the statistics', { tag: '@once' }, async ({ page }) => {
  await page.goto('/')
  await expect(page.locator('.card')).toHaveCount(52)

  await drawCard(page)
  await page.keyboard.press('F2')
  await page.waitForTimeout(200)

  await openMenuItem(page, 'Game', 'Statistics…')
  const dialog = page.locator('dialog[open]')
  await expect(dialog).toContainText('Games played')
  await expect(dialog.locator('tr', { hasText: 'Games played' })).toContainText('1')
  await expect(dialog.locator('tr', { hasText: 'Games won' })).toContainText('0')
})

test('a corrupt save is discarded rather than breaking the game', { tag: '@once' }, async ({ page }) => {
  await page.goto('/')
  await expect(page.locator('.card')).toHaveCount(52)

  await page.evaluate(() => {
    localStorage.setItem('solexe.game', '{"version":1,"tableau":"nonsense"}')
  })
  await page.reload()

  await expect(page.locator('.card')).toHaveCount(52)
  const state = await gameState(page)
  expect(state.tableau.map((column) => column.length)).toEqual([1, 2, 3, 4, 5, 6, 7])
})

/** Tells the page it has been hidden or shown, the way switching tabs or apps does. */
function setHidden(page, hidden) {
  return page.evaluate((value) => {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => value })
    document.dispatchEvent(new Event('visibilitychange'))
  }, hidden)
}

test('the clock stops while the game is hidden', { tag: '@once' }, async ({ page }) => {
  await page.clock.install()
  await page.goto('/')
  await expect(page.locator('.card')).toHaveCount(52)

  await drawCard(page)
  await page.clock.runFor(2000)
  expect((await gameState(page)).elapsed).toBeGreaterThan(0)

  await setHidden(page, true)
  const away = (await gameState(page)).elapsed
  await page.clock.runFor(5000)
  expect((await gameState(page)).elapsed).toBe(away)

  await setHidden(page, false)
  await page.clock.runFor(2000)
  expect((await gameState(page)).elapsed).toBeGreaterThan(away)
})

test('leaving the page saves the game', { tag: '@once' }, async ({ page }) => {
  await page.goto('/')
  await expect(page.locator('.card')).toHaveCount(52)
  await selectGame(page, 4242)

  // A change nothing else has saved yet, read straight back out of storage: a reload would fire
  // `beforeunload`, which saves too, and hide whether pagehide did.
  const saved = await page.evaluate((key) => {
    globalThis.solitaire.state.elapsed = 77
    window.dispatchEvent(new Event('pagehide'))
    return JSON.parse(localStorage.getItem(key) ?? 'null')?.elapsed
  }, GAME_KEY)
  expect(saved).toBe(77)
})
