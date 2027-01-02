import { expect, test } from '@playwright/test'
import { boxOf, cardPoint, dragTo, openMenuItem, pilePoint, selectGame } from './helpers.js'

const table = (page) =>
  page.evaluate(() => {
    const { state } = globalThis.solitaire
    const ids = (piles) => piles.map((pile) => pile.map((card) => card.id))
    return { foundations: ids(state.foundations), tableau: ids(state.tableau) }
  })

/** Puts the named cards in the stacks, bottom to top, and leaves the rest on the foundations. */
async function arrange(page, stacks) {
  await page.evaluate((stacks) => {
    const { state, variant } = globalThis.solitaire
    const all = variant.allCards(state)
    const placed = new Set(stacks.flat())
    state.tableau = Array.from({ length: 12 }, (_, i) =>
      (stacks[i] ?? []).map((id) => all.find((card) => card.id === id)),
    )
    state.foundations = ['C', 'D', 'H', 'S'].map((suit) =>
      all.filter((card) => card.suit === suit && !placed.has(card.id)).sort((a, b) => a.rank - b.rank),
    )
    globalThis.solitaire.refresh()
  }, stacks)
  await page.waitForTimeout(250)
}

async function pressDeal(page) {
  const at = await pilePoint(page, 'stock')
  await page.mouse.click(at.x, at.y)
  await page.waitForTimeout(250)
}

test.beforeEach(async ({ page }) => {
  await page.goto('/')
  await page.getByRole('menuitem', { name: 'Play', exact: true }).click()
  await page.getByRole('menuitemradio', { name: 'Cruel' }).click()
  await selectGame(page, 1)
})

test('deals the Aces up and twelve stacks of four', async ({ page }) => {
  await expect(page).toHaveTitle('Cruel')
  const { foundations, tableau } = await table(page)
  expect(foundations).toEqual([['AC'], ['AD'], ['AH'], ['AS']])
  expect(tableau.map((stack) => stack.length)).toEqual(Array(12).fill(4))
  await expect(page.locator('.card:not(.card--down)')).toHaveCount(52)
  await expect(page.locator('#status-score')).toHaveText('Score: 48')
  await expect(page.locator('.pile--button')).toHaveText('Deal')
})

test('drags a card onto another stack, and it survives a reload', async ({ page }) => {
  await arrange(page, [['KS', 'QH'], ['QS', 'KH']])
  await dragTo(page, await cardPoint(page, 'QH'), await cardPoint(page, 'KH'))
  const after = await table(page)
  expect(after.tableau.slice(0, 2)).toEqual([['KS'], ['QS', 'KH', 'QH']])
  await page.reload()
  expect(await table(page)).toEqual(after)
})

test('double-click sends a card home', async ({ page }) => {
  await arrange(page, [['KS', 'QH'], ['QS', 'KH']])
  const at = await cardPoint(page, 'QH')
  await page.mouse.dblclick(at.x, at.y)
  expect((await table(page)).foundations[2]).toHaveLength(12)
  await expect(page.locator('#status-score')).toHaveText('Score: 3')
})

test('the Deal button closes the stacks up, and undo opens them again', async ({ page }) => {
  await arrange(page, [['KS', 'QH'], ['QS', 'KH'], ['KD']])
  const before = await table(page)
  await pressDeal(page)
  expect((await table(page)).tableau.slice(0, 3)).toEqual([['KS', 'QH', 'QS', 'KH'], ['KD'], []])
  await page.keyboard.press('Control+z')
  expect(await table(page)).toEqual(before)
})

test('the Deal button says when it has nothing to do', async ({ page }) => {
  const before = await table(page)
  await pressDeal(page)
  expect(await table(page)).toEqual(before)
  await expect(page.locator('#status-message')).toHaveText('Dealing now would not change the stacks.')
})

test('only the button itself deals, not the felt under it', async ({ page }) => {
  await arrange(page, [['KS', 'QH'], ['QS', 'KH']])
  const before = await table(page)
  const box = await boxOf(page, '.pile[data-pile="stock"]')
  await page.mouse.click(box.x + box.width / 2, box.y + box.height + 4)
  expect(await table(page)).toEqual(before)
})

test('explains that an empty stack stays empty', async ({ page }) => {
  await arrange(page, [['KS', 'QH'], ['QS', 'KH']])
  await dragTo(page, await cardPoint(page, 'KH'), await pilePoint(page, 't2'))
  await expect(page.locator('#status-message')).toHaveText('Nothing can go on an empty stack.')
})

test('the keyboard plays a card and presses Deal', { tag: '@once' }, async ({ page }) => {
  await arrange(page, [['KS', 'QH'], ['QS', 'KH'], ['KD']])
  await page.locator('#board').focus()
  await page.keyboard.press('ArrowRight')
  await expect(page.locator('#announcer')).toContainText('Stack')
  for (let i = 0; i < 2; i++) await page.keyboard.press('ArrowUp')
  while (!(await page.locator('#announcer').textContent())?.includes('Deal button')) {
    await page.keyboard.press('ArrowRight')
  }
  await expect(page.locator('#announcer')).toHaveText(/^Deal button\s*$/)
  await page.keyboard.press('Enter')
  expect((await table(page)).tableau[0]).toEqual(['KS', 'QH', 'QS', 'KH'])
})

test('plays the last card to a win', { tag: '@once' }, async ({ page }) => {
  await arrange(page, [['KS']])
  const at = await cardPoint(page, 'KS')
  await page.mouse.dblclick(at.x, at.y)
  await expect(page.locator('.board--cascading')).toHaveCount(1)
  await page.keyboard.press('Escape')
  await expect(page.locator('.board--cascading')).toHaveCount(0)
  await expect(page.getByRole('dialog')).toContainText('You win')
})

test('statistics keep the fewest cards left', { tag: '@once' }, async ({ page }) => {
  await arrange(page, [['KS', 'QH'], ['QS', 'KH']])
  const at = await cardPoint(page, 'QH')
  await page.mouse.dblclick(at.x, at.y)
  await page.keyboard.press('F2')
  await openMenuItem(page, 'Game', 'Statistics…')
  await expect(page.getByRole('row', { name: /Best score/ })).toContainText('3')
})
