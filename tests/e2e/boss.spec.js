import { expect, test } from '@playwright/test'
import { drawCard, gameState, openMenuItem } from './helpers.js'

const boss = (page) => page.locator('.boss')
const cell = (page, address) => page.locator(`#boss-${address}`)

test.beforeEach(async ({ page }) => {
  await page.goto('/')
  await expect(page.locator('.card')).toHaveCount(52)
})

test('F4 covers the game with a spreadsheet and brings it back', async ({ page }) => {
  const icon = () => page.locator('link[rel="icon"]').getAttribute('href')
  const before = await icon()

  await page.keyboard.press('F4')
  await expect(boss(page)).toBeVisible()
  await expect(page).toHaveTitle('Q3_BUDGET.XLS')
  expect(await icon()).toContain('spreadsheet')
  expect(await boss(page).boundingBox()).toEqual({ x: 0, y: 0, ...page.viewportSize() })

  // Escape is the panicked player's next key, and must not give the game away.
  await page.keyboard.press('Escape')
  await page.keyboard.press('Escape')
  await expect(boss(page)).toBeVisible()

  await page.keyboard.press('F4')
  await expect(boss(page)).toHaveCount(0)
  await expect(page).toHaveTitle('Solitaire')
  expect(new URL(String(await icon()), page.url()).pathname).toBe(
    new URL(String(before), page.url()).pathname,
  )
})

test('the menu opens it, and its close button works without a keyboard', async ({ page }) => {
  await openMenuItem(page, 'Game', 'Boss Key')
  await expect(boss(page)).toBeVisible()
  await boss(page).getByRole('button', { name: 'Close' }).click()
  await expect(boss(page)).toHaveCount(0)
})

test('the minimise button opens it, and leaves the keyboard on the board', async ({ page }, { project }) => {
  // A phone on its side has no title bar, so the menu is the way in.
  if (project.name === 'mobile-landscape') {
    await expect(page.locator('#minimise')).toBeHidden()
    await openMenuItem(page, 'Game', 'Boss Key')
  } else {
    await page.locator('#minimise').click()
  }
  await expect(boss(page)).toBeVisible()
  await page.keyboard.press('F4')
  await page.keyboard.press('ArrowRight')
  await expect(boss(page)).toHaveCount(0)
  await expect(page.locator('.card--cursor')).toHaveCount(1)
})

test('covers a dialog, which is still there afterwards', async ({ page }) => {
  await openMenuItem(page, 'Game', 'Options…')
  await page.keyboard.press('F4')
  const covered = await page.evaluate(
    () => document.elementFromPoint(innerWidth / 2, innerHeight / 2)?.closest('dialog')?.className,
  )
  expect(covered).toBe('boss')
  await page.keyboard.press('F4')
  await expect(page.locator('.dialog')).toContainText('Options')
})

test('game keys do not reach the game', { tag: '@once' }, async ({ page }) => {
  await drawCard(page)
  const before = await gameState(page)
  await page.keyboard.press('F4')
  for (const key of ['F2', 'Escape', 'Control+z', 'F1', 'F10', 'ArrowDown', 'Space']) {
    await page.keyboard.press(key)
  }
  await page.keyboard.press('F4')
  expect(await gameState(page)).toEqual(before)
  await expect(page.locator('.help')).toBeHidden()
  await expect(page.locator('.menu')).toHaveCount(0)
})

test('cells can be edited, and totals follow', { tag: '@once' }, async ({ page }) => {
  await page.keyboard.press('F4')
  await cell(page, 'B5').click()
  await page.keyboard.type('200000')
  await page.keyboard.press('Enter')
  await expect(cell(page, 'B5')).toHaveText('200,000')
  await expect(cell(page, 'E5')).toHaveText('576,050')
  await expect(cell(page, 'B6')).toHaveAttribute('aria-selected', 'true')

  await page.keyboard.type('junk')
  await page.keyboard.press('Escape')
  await expect(cell(page, 'B6')).toHaveText('22,400')
})

test('the clock stops while it is up', { tag: '@once' }, async ({ page }) => {
  await page.clock.install()
  await page.reload()
  await drawCard(page)
  await page.clock.runFor(2000)
  const before = (await gameState(page)).elapsed
  expect(before).toBeGreaterThan(0)
  await page.keyboard.press('F4')
  await page.clock.runFor(5000)
  expect((await gameState(page)).elapsed).toBe(before)
  await page.keyboard.press('F4')
  await page.clock.runFor(2000)
  expect((await gameState(page)).elapsed).toBeGreaterThan(before)
})

test('the other players wait for it to go', { tag: '@once' }, async ({ page }) => {
  await page.getByRole('menuitem', { name: 'Play', exact: true }).click()
  await page.getByRole('menuitemradio', { name: 'Crazy Eights' }).click()
  const played = () => page.evaluate(() => JSON.stringify(globalThis.solitaire.state))
  await page.evaluate(() => {
    const solitaire = globalThis.solitaire
    solitaire.state.turn = 1
    solitaire.refresh()
  })
  await page.keyboard.press('F4')
  const before = await played()
  await page.waitForTimeout(2500)
  expect(await played()).toBe(before)
  await page.keyboard.press('F4')
  await expect.poll(played).not.toBe(before)
})

test('the win waits behind it', { tag: '@once' }, async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await page.evaluate(() => {
    const solitaire = globalThis.solitaire
    solitaire.variant.forceWin(solitaire.state)
    solitaire.refresh()
  })
  await expect(page.locator('.board--cascading')).toHaveCount(1)
  await page.keyboard.press('F4')
  await expect(boss(page)).toBeVisible()
  await page.waitForTimeout(500)
  await expect(page.locator('.dialog')).toHaveCount(0)
  await page.keyboard.press('F4')
  await expect(page.locator('.board--cascading')).toHaveCount(1)
  await page.keyboard.press('Escape')
  await expect(page.locator('.dialog')).toContainText('You win')
})
