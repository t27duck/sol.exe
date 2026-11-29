import { expect, test } from '@playwright/test'
import { boxOf, gameState, selectGame } from './helpers.js'

/** A deal with an opening column-to-column move and all four aces still in the stock. */
const OPENING_GAME = 1

const cursor = (page) => page.locator('.card--cursor, .pile--cursor')

/** Presses a key `times` times. */
async function press(page, key, times = 1) {
  for (let i = 0; i < times; i++) await page.keyboard.press(key)
}

test.beforeEach(async ({ page }) => {
  await page.goto('/')
  await expect(page.locator('.card')).toHaveCount(52)
  await selectGame(page, OPENING_GAME)
})

test('the first arrow key brings the cursor out on the first column', async ({ page }) => {
  await expect(cursor(page)).toHaveCount(0)

  await press(page, 'ArrowRight')
  const top = (await gameState(page)).tableau[0].at(-1)?.id
  await expect(cursor(page)).toHaveAttribute('data-card', String(top))
  await expect(page.locator('#announcer')).toContainText('Column 1')

  await press(page, 'ArrowRight')
  await expect(cursor(page)).toHaveAttribute('data-pile', 't1')
  await expect(page.locator('#announcer')).toContainText('Column 2')
})

test('touching the board puts the cursor away', async ({ page }) => {
  await press(page, 'ArrowRight')
  await expect(cursor(page)).toHaveCount(1)

  const board = await boxOf(page, '#board')
  await page.mouse.click(board.x + board.width / 2, board.y + board.height - 5)
  await expect(cursor(page)).toHaveCount(0)
})

test('Space on the stock turns a card', async ({ page }) => {
  await press(page, 'ArrowUp') // out
  await press(page, 'ArrowUp') // up from the first column to the stock
  await expect(cursor(page)).toHaveAttribute('data-pile', 'stock')

  await press(page, ' ')
  const state = await gameState(page)
  expect(state.waste).toHaveLength(1)
  expect(state.stock).toBe(23)
  await expect(page.locator('#announcer')).toContainText('Stock, 23 cards')
})

test('picks a card up with Enter and puts it down on another column', async ({ page }) => {
  const plan = await page.evaluate(() => {
    const { state } = globalThis.solitaire
    const red = (card) => card.suit === 'H' || card.suit === 'D'
    for (let from = 0; from < 7; from++) {
      const card = state.tableau[from].at(-1)
      for (let to = 0; to < 7; to++) {
        const target = state.tableau[to].at(-1)
        if (from === to || !card || !target) continue
        if (red(card) !== red(target) && card.rank === target.rank - 1) return { card: card.id, from, to }
      }
    }
    return null
  })
  test.skip(plan === null, 'this deal has no opening column-to-column move')
  if (!plan) return

  await press(page, 'ArrowRight') // out, on the first column
  await press(page, 'ArrowRight', plan.from)
  await press(page, 'Enter')
  await expect(page.locator(`.card[data-card="${plan.card}"]`)).toHaveClass(/card--selected/)
  await expect(page.locator('#announcer')).toContainText('Holding')

  const steps = plan.to - plan.from
  await press(page, steps > 0 ? 'ArrowRight' : 'ArrowLeft', Math.abs(steps))
  await press(page, 'Enter')

  const state = await gameState(page)
  expect(state.tableau[plan.to].at(-1)?.id).toBe(plan.card)
  await expect(page.locator('.card--selected')).toHaveCount(0)
  // The cursor follows the card it just put down.
  await expect(cursor(page)).toHaveAttribute('data-card', plan.card)
})

test('Escape puts the picked-up cards back', async ({ page }) => {
  await press(page, 'ArrowRight')
  await press(page, 'Enter')
  await expect(page.locator('.card--selected')).toHaveCount(1)

  await press(page, 'Escape')
  await expect(page.locator('.card--selected')).toHaveCount(0)
})

test('F sends the card under the cursor to a foundation', async ({ page }) => {
  const ace = await page.evaluate(() => {
    const { state, refresh } = globalThis.solitaire
    const piles = [state.stock, state.waste, ...state.tableau]
    const pile = /** @type {any[]} */ (piles.find((cards) => cards.some((c) => c.rank === 1)))
    const card = pile.splice(pile.findIndex((c) => c.rank === 1), 1)[0]
    card.faceUp = true
    state.tableau[0].push(card)
    refresh()
    return card.id
  })

  await press(page, 'ArrowRight')
  await expect(cursor(page)).toHaveAttribute('data-card', ace)
  await press(page, 'f')

  expect((await gameState(page)).foundations.flat()).toContain(ace)
})

test('F10 opens the menu, the arrows walk it and Escape hands focus back', async ({ page }) => {
  await press(page, 'ArrowRight')
  await press(page, 'F10')

  await expect(page.getByRole('menu', { name: 'Game' })).toBeVisible()
  await expect(page.getByRole('menuitem', { name: 'Deal' })).toBeFocused()

  // The board ignores the arrows while a menu is open.
  await press(page, 'ArrowRight')
  await expect(page.getByRole('menu', { name: 'Help' })).toBeVisible()
  await expect(cursor(page)).toHaveAttribute('data-pile', 't0')

  await press(page, 'Escape')
  await expect(page.getByRole('menu')).toHaveCount(0)
  await expect(page.locator('#board')).toBeFocused()
})

test('choosing a menu item from the keyboard runs it', async ({ page }) => {
  await press(page, 'F10')
  await press(page, 'ArrowDown') // past Deal, onto Undo
  await press(page, 'ArrowUp')
  await press(page, 'Enter')

  await expect(page.getByRole('menu')).toHaveCount(0)
  expect((await gameState(page)).gameNumber).not.toBe(OPENING_GAME)
})

test('Alt on its own opens the menu, but not as part of a shortcut', async ({ page }) => {
  await page.keyboard.down('Alt')
  await page.keyboard.press('z')
  await page.keyboard.up('Alt')
  await expect(page.getByRole('menu')).toHaveCount(0)

  await press(page, 'Alt')
  await expect(page.getByRole('menu', { name: 'Game' })).toBeVisible()
  await press(page, 'Alt')
  await expect(page.getByRole('menu')).toHaveCount(0)
})

test('undo is announced', async ({ page }) => {
  await press(page, 'ArrowUp', 2) // onto the stock
  await press(page, ' ')
  await page.keyboard.press('Control+z')
  await expect(page.locator('#announcer')).toHaveText('Move undone')
})

test('the cursor is drawn over the cards, around the whole run it would pick up', async ({ page }) => {
  // Turn the top three cards of the last column face up, so there is a run to reach into.
  const run = await page.evaluate(() => {
    const { state, refresh } = globalThis.solitaire
    const column = state.tableau[6]
    column.forEach((card, index) => (card.faceUp = index >= 4))
    refresh()
    return column.slice(4).map((card) => card.id)
  })

  await press(page, 'ArrowLeft') // out, on the first column
  await press(page, 'ArrowLeft') // round to the last
  await press(page, 'ArrowUp', 2)
  await expect(cursor(page)).toHaveAttribute('data-card', run[0])
  await page.waitForTimeout(250) // let the ring finish sliding

  const ring = await boxOf(page, '.board__cursor')
  const first = await boxOf(page, `.card[data-card="${run[0]}"]`)
  const last = await boxOf(page, `.card[data-card="${run[2]}"]`)
  expect(Math.abs(ring.y - first.y)).toBeLessThan(1)
  expect(Math.abs(ring.y + ring.height - (last.y + last.height))).toBeLessThan(1)

  // It stacks above the cards covering the one it starts from.
  const stacking = await page.evaluate((ids) => {
    const z = (element) => Number(getComputedStyle(element).zIndex)
    const ring = /** @type {Element} */ (document.querySelector('.board__cursor'))
    const cards = ids.map((id) => /** @type {Element} */ (document.querySelector(`[data-card="${id}"]`)))
    return { ring: z(ring), cards: Math.max(...cards.map(z)) }
  }, run)
  expect(stacking.ring).toBeGreaterThan(stacking.cards)

  // An empty pile gets its outline ringed instead.
  await press(page, 'ArrowUp') // up to the foundation above
  await expect(page.locator('.pile--cursor')).toHaveAttribute('data-pile', 'f3')
  await expect(page.locator('.board__cursor')).toBeVisible()
})
