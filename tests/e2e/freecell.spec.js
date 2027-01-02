import { expect, test } from '@playwright/test'
import { cardPoint, dragTo, openMenuItem, pilePoint, selectGame } from './helpers.js'

const table = (page) =>
  page.evaluate(() => {
    const { state } = globalThis.solitaire
    const ids = (piles) => piles.map((pile) => pile.map((card) => card.id))
    return { cells: ids(state.cells), foundations: ids(state.foundations), tableau: ids(state.tableau) }
  })

/** Lays out a position: the named cards where they are asked for, and the rest already home. */
async function arrange(page, columns, homes) {
  await page.evaluate(
    ({ columns, homes }) => {
      const { state, variant } = globalThis.solitaire
      const cards = new Map(variant.allCards(state).map((card) => [card.id, card]))
      const pick = (id) => cards.get(id)
      state.cells = [[], [], [], []]
      state.tableau = Array.from({ length: 8 }, (_, i) => (columns[i] ?? []).map(pick))
      const codes = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K']
      state.foundations = ['S', 'H', 'C', 'D'].map((suit) => codes.slice(0, homes[suit] ?? 0).map((c) => pick(c + suit)))
      globalThis.solitaire.refresh()
    },
    { columns, homes },
  )
  await page.waitForTimeout(250)
}

test.beforeEach(async ({ page }) => {
  await page.goto('/')
  await page.getByRole('menuitem', { name: 'Play', exact: true }).click()
  await page.getByRole('menuitemradio', { name: 'FreeCell' }).click()
  await selectGame(page, 1)
})

test('deals the Windows game with every card showing', async ({ page }) => {
  await expect(page).toHaveTitle('FreeCell')
  await expect(page.locator('.pile--cell')).toHaveCount(4)
  await expect(page.locator('.pile--foundation')).toHaveCount(4)
  await expect(page.locator('.card:not(.card--down)')).toHaveCount(52)
  await expect(page.locator('#status-score')).toHaveText('Cards left: 52')
  expect((await table(page)).tableau.map((column) => column[0])).toEqual([
    'JD', '2D', '9H', 'JC', '5D', '7H', '7C', '5H',
  ])
})

test('drags a card to a free cell, and it survives a reload', async ({ page }) => {
  await dragTo(page, await cardPoint(page, '6S'), await pilePoint(page, 'c2'))
  expect((await table(page)).cells).toEqual([[], [], ['6S'], []])
  await page.reload()
  expect((await table(page)).cells).toEqual([[], [], ['6S'], []])
})

test('taps a card, then a free cell', async ({ page }) => {
  const from = await cardPoint(page, '6S')
  await page.mouse.click(from.x, from.y)
  const to = await pilePoint(page, 'c0')
  await page.mouse.click(to.x, to.y)
  expect((await table(page)).cells[0]).toEqual(['6S'])
})

test('double-click sends a card that cannot go home to a free cell', async ({ page }) => {
  const at = await cardPoint(page, '6S')
  await page.mouse.dblclick(at.x, at.y)
  expect((await table(page)).cells[0]).toEqual(['6S'])
})

test('spare cards follow a move home, and undo brings them all back', async ({ page }) => {
  await arrange(page, [['2S', 'AS', '9C'], ['KH']], { S: 0 })
  const before = await table(page)
  const at = await cardPoint(page, '9C')
  await page.mouse.dblclick(at.x, at.y)
  await expect.poll(async () => (await table(page)).foundations[0]).toEqual(['AS', '2S'])

  await page.keyboard.press('Control+z')
  await page.waitForTimeout(400)
  expect(await table(page)).toEqual(before)
})

test('spare cards wait while the player holds a card', async ({ page }) => {
  await arrange(page, [['2S', 'AS', '9C'], ['KH']], { S: 0 })
  const nine = await cardPoint(page, '9C')
  const king = await cardPoint(page, 'KH')
  await page.mouse.dblclick(nine.x, nine.y)
  await page.mouse.move(king.x, king.y)
  await page.mouse.down()
  const held = (await table(page)).foundations
  await page.waitForTimeout(400)
  expect((await table(page)).foundations).toEqual(held)
  await page.mouse.up()
  // Letting go without moving leaves the King selected; Escape puts it down.
  await page.keyboard.press('Escape')
  await expect.poll(async () => (await table(page)).foundations[0]).toEqual(['AS', '2S'])
})

test('spare cards stay put when that is turned off', { tag: '@once' }, async ({ page }) => {
  await openMenuItem(page, 'Game', 'Options…')
  await page.getByLabel('Send spare cards home').uncheck()
  await page.getByRole('button', { name: 'OK' }).click()
  await arrange(page, [['2S', 'AS', '9C'], ['KH']], { S: 0 })
  const at = await cardPoint(page, '9C')
  await page.mouse.dblclick(at.x, at.y)
  await page.waitForTimeout(400)
  expect(await table(page)).toMatchObject({ cells: [['9C'], [], [], []], foundations: [[], [], [], []] })
})

test('plays the last cards out to a win', { tag: '@once' }, async ({ page }) => {
  await arrange(page, [['KS', 'QH'], ['KH', 'QS'], ['KC', 'QD'], ['KD', 'QC']], { S: 11, H: 11, C: 11, D: 11 })
  const at = await cardPoint(page, 'QH')
  await page.mouse.dblclick(at.x, at.y)
  await expect(page.locator('.board--cascading')).toHaveCount(1)
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toContainText('You win')
})

test('the keyboard reaches the cells and foundations', { tag: '@once' }, async ({ page }) => {
  await page.locator('#board').focus()
  await page.keyboard.press('ArrowDown')
  await expect(page.locator('#announcer')).toContainText('Column 1')
  for (let i = 0; i < 8; i++) await page.keyboard.press('ArrowUp')
  await expect(page.locator('#announcer')).toContainText('Free cell 1, empty')
  await page.keyboard.press('ArrowLeft')
  await expect(page.locator('#announcer')).toContainText('Foundation 4, empty')
  await page.keyboard.press('ArrowDown')
  await expect(page.locator('#announcer')).toContainText('Column 8')
})

test('every menu fits on the screen without scrolling', async ({ page }) => {
  await page.getByRole('menuitem', { name: 'Play', exact: true }).click()
  await expect(page.getByRole('menuitemradio', { name: 'FreeCell' })).toBeInViewport({ ratio: 1 })
  // With one menu open, sliding along the bar is enough to open the next.
  await page.getByRole('menuitem', { name: 'Game', exact: true }).hover()
  await expect(page.getByRole('menuitem', { name: 'Statistics…' })).toBeInViewport({ ratio: 1 })
})

test('explains a run too long to move', async ({ page }) => {
  await arrange(page, [['KS', 'QH'], ['KH', 'QS'], ['KC'], ['KD'], ['QC'], ['QD'], ['JS'], ['JH']], { S: 10, H: 10, C: 11, D: 11 })
  await page.evaluate(() => {
    const { state } = globalThis.solitaire
    state.cells = [state.tableau[2].splice(0), state.tableau[3].splice(0), state.tableau[4].splice(0), state.tableau[5].splice(0)]
    globalThis.solitaire.refresh()
  })
  await page.waitForTimeout(250)
  const from = await cardPoint(page, 'KS')
  const empty = await pilePoint(page, 't2')
  // Four empty columns: sixteen cards may move, so fill all but one.
  await page.evaluate(() => {
    const { state } = globalThis.solitaire
    state.tableau[3] = state.foundations[0].splice(9)
    state.tableau[4] = state.foundations[1].splice(9)
    state.tableau[5] = state.foundations[2].splice(10)
    globalThis.solitaire.refresh()
  })
  await page.waitForTimeout(250)
  await dragTo(page, from, empty)
  await expect(page.locator('#status-message')).toHaveText('Only room to move 1 card to an empty column, not 2.')
  await page.mouse.click(from.x, from.y)
  await page.mouse.click(empty.x, empty.y)
  await expect(page.locator('#status-message')).toHaveText('Only room to move 1 card to an empty column, not 2.')
})

test('statistics leave out what FreeCell does not keep', { tag: '@once' }, async ({ page }) => {
  await openMenuItem(page, 'Game', 'Statistics…')
  const dialog = page.getByRole('dialog')
  await expect(dialog).toContainText('Best time')
  await expect(dialog).not.toContainText('Best score')
  await expect(dialog).not.toContainText('Vegas balance')
})
