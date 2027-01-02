import { expect, test } from '@playwright/test'
import { drawCard, gameState, openMenuItem } from './helpers.js'

/**
 * Ticks or clears controls in the Options dialog and accepts it, agreeing to the new deal if
 * the change is one that needs one and a game is already under way.
 */
async function setOptions(page, changes) {
  await openMenuItem(page, 'Game', 'Options…')
  for (const [label, value] of Object.entries(changes)) {
    const control = page.getByLabel(label, { exact: true })
    if (value) await control.check()
    else await control.uncheck()
  }
  await page.getByRole('button', { name: 'OK' }).click()

  const confirm = page.getByRole('button', { name: 'Start new game' })
  await page.waitForTimeout(100)
  if (await confirm.count()) await confirm.click()
  await page.waitForTimeout(250)
}

test.beforeEach(async ({ page }) => {
  await page.goto('/')
  await expect(page.locator('.card')).toHaveCount(52)
})

test('draw three turns three cards and fans them', async ({ page }) => {
  await drawCard(page)
  await setOptions(page, { 'Draw three': true })

  expect((await gameState(page)).drawCount).toBe(3)

  await drawCard(page)
  const state = await gameState(page)
  expect(state.waste).toHaveLength(3)

  // Let the three cards finish sliding across before measuring where they landed.
  await page.waitForTimeout(300)
  const positions = await page
    .locator('.card[data-pile="waste"]')
    .evaluateAll((nodes) => nodes.map((node) => Math.round(node.getBoundingClientRect().x)))
  expect(new Set(positions).size).toBe(3)
})

test('vegas scoring stakes 52 dollars up front', { tag: '@once' }, async ({ page }) => {
  await setOptions(page, { Vegas: true })
  expect((await gameState(page)).score).toBe(-52)
  await expect(page.locator('#status-score')).toHaveText('Score: $-52')
})

test('a timed, scored game still shows the game number, and runs a clock', async ({ page }) => {
  await setOptions(page, { 'Timed game': true })
  const { gameNumber } = await gameState(page)

  await expect(page.locator('#status-score')).toHaveText('Score: 0')
  await expect(page.locator('#status-time')).toHaveText('Time: 0:00')
  await expect(page.locator('#status-game')).toHaveText(`Game #${gameNumber}`)
  await expect(page.locator('#status-game')).toBeVisible()

  await drawCard(page)
  await expect(page.locator('#status-time')).not.toHaveText('Time: 0:00', { timeout: 3000 })
})

test('small cards are in large print unless it is turned off', { tag: '@once' }, async ({ page }) => {
  const face = page.locator('.card__face').first()
  const ordinary = await face.evaluate((/** @type {HTMLImageElement} */ node) => node.src)

  await page.setViewportSize({ width: 411, height: 870 })
  await expect.poll(() => face.evaluate((/** @type {HTMLImageElement} */ node) => node.naturalWidth)).toBe(750)
  const large = await face.evaluate((/** @type {HTMLImageElement} */ node) => node.src)

  await setOptions(page, { 'Large print on small cards': false })
  const off = await face.evaluate((/** @type {HTMLImageElement} */ node) => node.src)
  expect(off).not.toBe(large)

  // A big board never uses it, whatever the option says.
  await setOptions(page, { 'Large print on small cards': true })
  await expect(face).toHaveAttribute('src', new RegExp(large.split('/').pop() ?? ''))
  await page.setViewportSize({ width: 1280, height: 800 })
  await expect.poll(() => face.evaluate((/** @type {HTMLImageElement} */ node) => node.src)).toBe(off)
  if (ordinary !== large) expect(ordinary).toBe(off)
})

test('with scoring and the clock off, the game number shows on every screen', async ({ page }) => {
  await setOptions(page, { None: true })
  const { gameNumber } = await gameState(page)

  await expect(page.locator('#status-score')).toBeHidden()
  await expect(page.locator('#status-time')).toBeHidden()
  await expect(page.locator('#status-game')).toBeVisible()
  await expect(page.locator('#status-game')).toHaveText(`Game #${gameNumber}`)
})

test('the status bar can be turned off', async ({ page }) => {
  await expect(page.locator('#statusbar')).toBeVisible()
  await setOptions(page, { 'Status bar': false })
  await expect(page.locator('#statusbar')).toBeHidden()
})

test('options and the chosen deck survive a reload', { tag: '@once' }, async ({ page }) => {
  await setOptions(page, { 'Draw three': true, Vegas: true })

  await openMenuItem(page, 'Game', 'Deck…')
  await page.getByRole('radio', { name: 'Robot' }).click()
  await page.getByRole('button', { name: 'OK' }).click()

  const backBefore = await page.locator('#board').evaluate((node) =>
    getComputedStyle(node).getPropertyValue('--card-back'),
  )
  expect(backBefore).toContain('robot')

  await page.reload()
  await expect(page.locator('.card')).toHaveCount(52)

  expect((await gameState(page)).drawCount).toBe(3)
  await expect(page.locator('#status-score')).toContainText('$')
  const backAfter = await page.locator('#board').evaluate((node) =>
    getComputedStyle(node).getPropertyValue('--card-back'),
  )
  expect(backAfter).toBe(backBefore)
})

test('a game ended by changing the rules is scored by the rules it was played under', { tag: '@once' }, async ({
  page,
}) => {
  // A Standard game with points on the board...
  await page.evaluate(() => {
    const { state, refresh } = globalThis.solitaire
    state.score = 100
    state.started = true
    refresh()
  })

  // ...abandoned by switching to Vegas with the balance carried over.
  await setOptions(page, { Vegas: true, 'Keep score (Vegas)': true })
  expect((await gameState(page)).score).toBe(-52)

  await openMenuItem(page, 'Game', 'Statistics…')
  const stats = page.locator('dialog[open]')
  await expect(stats.locator('tr', { hasText: 'Games played' })).toContainText('1')
  // Its points count as a Standard score and never reach the Vegas balance.
  await expect(stats.locator('tr', { hasText: 'Best score' })).toContainText('100')
  await expect(stats.locator('tr', { hasText: 'Vegas balance' })).toContainText('$0')
})
