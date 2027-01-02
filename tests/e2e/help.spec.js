import { expect, test } from '@playwright/test'
import { boxOf, drawCard, gameState, openMenuItem } from './helpers.js'

const help = (page) => page.locator('.help')
const heading = (page) => page.locator('.help h2')
const go = (page, name) => page.locator('.help').getByRole('button', { name, exact: true })

/** Browses on by one topic. Returns false, having pressed nothing, at the last. */
async function nextTopic(page) {
  const button = go(page, 'Next topic')
  if ((await button.getAttribute('aria-disabled')) === 'true') return false
  await button.click()
  return true
}

test.beforeEach(async ({ page }) => {
  await page.goto('/')
  await expect(page.locator('.card')).toHaveCount(52)
})

test('F1 opens the contents and Escape closes it', { tag: '@once' }, async ({ page }) => {
  await page.keyboard.press('F1')
  await expect(help(page)).toBeVisible()
  await expect(heading(page)).toHaveText('Contents')
  await page.keyboard.press('Escape')
  await expect(help(page)).toBeHidden()
})

test('links, Back and the browse buttons move between topics', { tag: '@once' }, async ({ page }) => {
  await openMenuItem(page, 'Help', 'Contents')
  await expect(go(page, 'Back')).toHaveAttribute('aria-disabled', 'true')

  await help(page).getByRole('link', { name: 'Rules', exact: true }).click()
  await expect(heading(page)).toHaveText('Rules')
  await go(page, 'Next topic').click()
  await expect(heading(page)).toHaveText('Scoring')
  await go(page, 'Previous topic').click()
  await go(page, 'Back').click()
  await expect(heading(page)).toHaveText('Scoring')
  await go(page, 'Contents').click()
  await expect(heading(page)).toHaveText('Contents')
  await go(page, 'Close Help').click()
  await expect(help(page)).toBeHidden()
})

test('pressing a toolbar button does not change its size', async ({ page }) => {
  await openMenuItem(page, 'Help', 'How to Play')
  for (const name of ['contents', 'back', 'previous', 'next']) {
    const selector = `.help [data-go="${name}"]`
    if ((await page.locator(selector).getAttribute('aria-disabled')) === 'true') continue
    const before = await boxOf(page, selector)
    await page.mouse.move(before.x + before.width / 2, before.y + before.height / 2)
    await page.mouse.down()
    const pressed = await boxOf(page, selector)
    // Let go elsewhere, so the press is not a click.
    await page.mouse.move(before.x, before.y + 200)
    await page.mouse.up()
    expect(pressed.width, name).toBeCloseTo(before.width, 1)
    expect(pressed.height, name).toBeCloseTo(before.height, 1)
  }
})

test('a dotted word pops up its definition, inside the window', async ({ page }) => {
  await openMenuItem(page, 'Help', 'How to Play')
  await help(page).getByRole('button', { name: 'waste', exact: true }).click()
  const popup = page.locator('.help__popup')
  await expect(popup).toContainText('beside the stock')

  const inner = await boxOf(page, '.help__popup')
  const outer = await boxOf(page, '.help__pane')
  expect(inner.x).toBeGreaterThanOrEqual(outer.x)
  expect(inner.x + inner.width).toBeLessThanOrEqual(outer.x + outer.width)
  expect(inner.y + inner.height).toBeLessThanOrEqual(outer.y + outer.height)

  // The first Escape is the popup's, and only the second is the window's.
  await page.keyboard.press('Escape')
  await expect(popup).toHaveCount(0)
  await expect(help(page)).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(help(page)).toBeHidden()
})

test('keys pressed in Help stay out of the game', { tag: '@once' }, async ({ page }) => {
  await drawCard(page)
  const before = await gameState(page)
  await page.keyboard.press('F1')
  // Clicking plain text must not hand the keyboard back.
  await heading(page).click()
  await page.keyboard.press('F2')
  await page.keyboard.press('Control+z')
  // Pressing on to the last topic leaves focus on a button with nowhere further to go.
  while (await nextTopic(page)) continue
  await expect(go(page, 'Next topic')).toBeFocused()
  await page.keyboard.press('F2')

  const after = await gameState(page)
  expect(after.gameNumber).toBe(before.gameNumber)
  expect(after.waste).toEqual(before.waste)
})

test('F1 does nothing behind a dialog', { tag: '@once' }, async ({ page }) => {
  await openMenuItem(page, 'Game', 'Statistics…')
  await page.keyboard.press('F1')
  await expect(help(page)).toBeHidden()
})

test('fills a phone, and sits beside the game on a desktop', async ({ page, isMobile }) => {
  await page.keyboard.press('F1')
  const box = await boxOf(page, '.help')
  const size = /** @type {{ width: number, height: number }} */ (page.viewportSize())
  // No topic may need scrolling sideways.
  do {
    const spare = await page
      .locator('.help__content')
      .evaluate((element) => element.scrollWidth - element.clientWidth)
    expect(spare, String(await heading(page).textContent())).toBeLessThanOrEqual(0)
  } while (await nextTopic(page))
  if (isMobile) {
    expect(box).toEqual({ x: 0, y: 0, width: size.width, height: size.height })
    return
  }

  // The game is still there to be played.
  await drawCard(page)
  expect((await gameState(page)).waste).toHaveLength(1)
  await expect(help(page)).toBeVisible()

  // Another game brings its own Help.
  await page.getByRole('menuitem', { name: 'Play', exact: true }).click()
  await page.getByRole('menuitemradio', { name: 'Golf' }).click()
  await expect(page.locator('#help-title')).toHaveText('Golf Help')
})

test('the window can be dragged and resized on a desktop', async ({ page, isMobile }) => {
  test.skip(isMobile, 'it fills the screen on a phone')
  await page.keyboard.press('F1')
  const start = await boxOf(page, '.help')

  await page.mouse.move(start.x + 60, start.y + 10)
  await page.mouse.down()
  await page.mouse.move(start.x - 140, start.y + 60, { steps: 5 })
  await page.mouse.up()
  const moved = await boxOf(page, '.help')
  expect(moved.x).toBeCloseTo(start.x - 200, 0)
  expect(moved.y).toBeCloseTo(start.y + 50, 0)

  const corner = { x: moved.x + moved.width - 5, y: moved.y + moved.height - 5 }
  await page.mouse.move(corner.x, corner.y)
  await page.mouse.down()
  await page.mouse.move(corner.x + 60, corner.y - 40, { steps: 5 })
  await page.mouse.up()
  const resized = await boxOf(page, '.help')
  expect(resized.width).toBeCloseTo(moved.width + 60, 0)
  expect(resized.height).toBeCloseTo(moved.height - 40, 0)

  // Thrown off the edge, it keeps enough on screen to be caught by.
  await page.mouse.move(resized.x + 60, resized.y + 10)
  await page.mouse.down()
  await page.mouse.move(-500, -500, { steps: 5 })
  await page.mouse.up()
  const thrown = await boxOf(page, '.help')
  expect(thrown.y).toBe(0)
  expect(thrown.x + thrown.width).toBeGreaterThan(50)
})

/** Every game but Klondike, whose Help the tests above read through. */
const OTHER_GAMES = ['spider', 'pyramid', 'tripeaks', 'golf', 'freecell', 'cruel', 'hearts', 'eights']

test('no game is missing from the list of those whose Help is checked', { tag: '@once' }, async ({ page }) => {
  await page.getByRole('menuitem', { name: 'Play', exact: true }).click()
  await expect(page.getByRole('menuitemradio')).toHaveCount(OTHER_GAMES.length + 1)
})

for (const id of OTHER_GAMES) {
  test(`${id} has its own topics, and none needs scrolling sideways`, async ({ page }) => {
    await page.evaluate((game) => globalThis.solitaire.switchGame(game), id)
    await openMenuItem(page, 'Help', 'How to Play')
    await expect(heading(page)).toHaveText('How to Play')
    await go(page, 'Contents').click()
    do {
      const spare = await page
        .locator('.help__content')
        .evaluate((element) => element.scrollWidth - element.clientWidth)
      expect(spare, String(await heading(page).textContent())).toBeLessThanOrEqual(0)
    } while (await nextTopic(page))
  })
}
