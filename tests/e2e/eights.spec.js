import { expect, test } from '@playwright/test'
import { boxOf, cardPoint, dragTo, openMenuItem, pilePoint, selectGame } from './helpers.js'

const table = (page) =>
  page.evaluate(() => {
    const { state } = globalThis.solitaire
    const ids = (cards) => cards.map((card) => card.id)
    const { phase, turn, called, status, round, drawn } = state
    return { phase, turn, called, status, round, drawn, hands: state.hands.map(ids), waste: ids(state.waste), stock: state.stock.length }
  })

/** The corner of a card in the hand, which the next card leaves showing. */
async function corner(page, id) {
  const { x, y } = await cardPoint(page, id)
  const { width } = await boxOf(page, `.card[data-card="${id}"]`)
  return { x: x - width / 2 + 6, y }
}

async function clickCard(page, id) {
  const at = await corner(page, id)
  await page.mouse.click(at.x, at.y)
}

async function clickStock(page) {
  const at = await pilePoint(page, 'stock')
  await page.mouse.click(at.x, at.y)
}

/**
 * Sets the table: hands by card id, the discard to match, and the next cards to be drawn, first
 * one first. The rest of the pack goes under the stock.
 * @param {import('@playwright/test').Page} page
 * @param {{ hands: string[][], waste: string, next?: string[], [more: string]: any }} named
 */
async function setTable(page, { hands, waste, next = [], ...rest }) {
  await page.evaluate(
    ({ hands, waste, next, rest }) => {
      const { state, variant } = globalThis.solitaire
      const cards = variant.allCards(state)
      const pick = (id) => cards.find((card) => card.id === id)
      const named = [...hands.flat(), waste, ...next]
      for (const card of cards) card.faceUp = card.id === waste || hands[0].includes(card.id)
      Object.assign(state, {
        phase: 'playing',
        hands: hands.map((hand) => hand.map(pick)),
        waste: [pick(waste)],
        stock: [...cards.filter((card) => !named.includes(card.id)), ...next.map(pick).reverse()],
        called: null,
        drawn: [],
        turn: 0,
        started: true,
        ...rest,
      })
      globalThis.solitaire.refresh()
    },
    { hands, waste, next, rest },
  )
}

const OTHERS = [['2S', '3S', '4S'], ['5S', '6S', '7S'], ['2C', '3C', '4C']]

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    if (!localStorage.getItem('solexe.settings')) {
      localStorage.setItem('solexe.settings', JSON.stringify({ game: 'eights', eightsSpeed: 'fast' }))
    }
  })
  await page.goto('/')
  await selectGame(page, 1)
})

test('deals five cards each and a card to match', async ({ page }) => {
  await expect(page).toHaveTitle('Crazy Eights')
  await expect(page.locator('.card:not(.card--down)')).toHaveCount(6)
  await expect(page.locator('.board__label')).toHaveText(['You: 5', 'Pauline: 5', 'Michele: 5', 'Ben: 5'])
})

test('plays a card that matches, says why another does not, and comes back round', async ({ page }) => {
  await setTable(page, { hands: [['3H', '4D', '5D'], ...OTHERS], waste: '9H' })
  await expect(page.locator('#status-message')).toHaveText('Your turn. Play a Heart, a 9 or an 8.')
  await clickCard(page, '4D')
  await expect(page.locator('#status-message')).toHaveText('Play a Heart, a 9 or an 8.')
  await clickStock(page)
  await expect(page.locator('#status-message')).toContainText('only draw when')
  expect((await table(page)).hands[0]).toHaveLength(3)

  await clickCard(page, '3H')
  expect((await table(page)).waste).toEqual(['9H', '3H'])
  await expect.poll(async () => (await table(page)).turn, { timeout: 15000 }).toBe(0)
})

test('a card can be dragged to the discards', async ({ page }) => {
  await setTable(page, { hands: [['3H', '4D', '5D'], ...OTHERS], waste: '9H' })
  await dragTo(page, await corner(page, '3H'), await pilePoint(page, 'waste'))
  expect((await table(page)).waste.slice(0, 2)).toEqual(['9H', '3H'])
})

test('an eight asks for a suit, and can be taken back', async ({ page }) => {
  await setTable(page, { hands: [['4D', '5D', '8C'], ...OTHERS], waste: '9H' })
  await clickCard(page, '8C')
  const dialog = page.locator('dialog[open]')
  await expect(dialog).toContainText('Which suit do you call?')
  await expect(dialog.getByRole('button', { name: /Diamonds/ })).toContainText('you hold 2')
  await dialog.getByRole('button', { name: 'Take Back' }).click()
  await expect.poll(async () => (await table(page)).hands[0]).toEqual(['4D', '5D', '8C'])

  await clickCard(page, '8C')
  await dialog.getByRole('button', { name: /Diamonds/ }).click()
  await expect(dialog).toHaveCount(0)
  await expect(page.locator('.board__label--plaque')).toContainText('Diamonds')
})

test('the question about the suit survives a reload', { tag: '@once' }, async ({ page }) => {
  await setTable(page, { hands: [['4D', '5D', '8C'], ...OTHERS], waste: '9H' })
  await clickCard(page, '8C')
  await expect(page.locator('dialog[open]')).toBeVisible()
  await page.reload()
  await page.locator('dialog[open]').getByRole('button', { name: /Diamonds/ }).click()
  await expect(page.locator('.board__label--plaque')).toContainText('Diamonds')
})

test('draws three cards, then passes', async ({ page }) => {
  await setTable(page, { hands: [['4D', '5D'], ...OTHERS], waste: '9H', next: ['JC', 'QC', 'KC'] })
  await expect(page.locator('#status-message')).toHaveText('You have nothing to play. Click the stock to draw.')
  await clickStock(page)
  await expect(page.locator('#status-message')).toHaveText('You drew the Jack of Clubs. Draw again.')
  await clickStock(page)
  await clickStock(page)
  await expect(page.locator('#status-message')).toHaveText('You drew the King of Clubs. You cannot play, so you pass.')
  await expect.poll(async () => (await table(page)).turn).not.toBe(0)
  expect((await table(page)).hands[0]).toHaveLength(5)
})

test('going out shows the cards, scores them and deals again', async ({ page }) => {
  await setTable(page, { hands: [['3H'], ['8S'], ['KD'], ['AC']], waste: '9H' })
  await clickCard(page, '3H')
  await expect(page.locator('#status-message')).toHaveText('You are out of cards.')
  const dialog = page.locator('dialog[open]')
  await expect(dialog).toContainText('You go out and score 61.')
  await expect(dialog.locator('.sheet__leader')).toHaveText('61')
  await dialog.getByRole('button', { name: 'OK' }).click()
  await expect.poll(async () => (await table(page)).round).toBe(1)
})

test('the highest score at 200 wins, with the cascade', { tag: '@once' }, async ({ page }) => {
  await setTable(page, { hands: [['3H'], ['8S'], ['KD'], ['AC']], waste: '9H', sheet: [[150, 20, 0, 0]] })
  await clickCard(page, '3H')
  await page.locator('dialog[open]').getByRole('button', { name: 'OK' }).click()
  await expect(page.locator('.board--cascading')).toHaveCount(1)
  await page.keyboard.press('Escape')
  await expect(page.locator('dialog[open]')).toContainText('You win with 211 points!')
})

test('somebody else getting there is a loss', { tag: '@once' }, async ({ page }) => {
  await setTable(page, { hands: [['3D'], ['3H'], ['KD'], ['AC']], waste: '9H', turn: 1, sheet: [[50, 190, 0, 0]] })
  await page.locator('dialog[open]').getByRole('button', { name: 'OK' }).click()
  await expect(page.locator('dialog[open]')).toContainText('Pauline wins with 204 points. You have 50.')
  await page.keyboard.press('Escape')
  await openMenuItem(page, 'Game', 'Statistics…')
  await expect(page.getByRole('row', { name: /Games played/ })).toContainText('1')
  await expect(page.getByRole('row', { name: /Games won/ })).toContainText('0')
})

test('the keyboard plays an eight and calls a suit', { tag: '@once' }, async ({ page }) => {
  await setTable(page, { hands: [['8C', '4D', '5D'], ...OTHERS], waste: '9H' })
  await page.locator('#board').focus()
  await page.keyboard.press('ArrowRight')
  await expect(page.locator('#announcer')).toContainText('your hand')
  while ((await page.locator('.card--cursor').getAttribute('data-card')) !== '8C') await page.keyboard.press('ArrowRight')
  await page.keyboard.press('Enter')
  await expect(page.locator('dialog[open]').getByRole('button', { name: /Spades/ })).toBeFocused()
  await page.keyboard.press('Tab')
  await page.keyboard.press('Enter')
  await expect(page.locator('.board__label--plaque')).toContainText('Hearts')
})

test('a long hand can still be played from', async ({ page }) => {
  const hand = ['AC', '5C', '6C', '7C', '9C', '10C', 'AD', '2D', '3D', '4D', '5D', '6D', '7D', 'AS', '9S', '10S', 'JS', 'QS', '3H', '4H']
  await setTable(page, { hands: [hand, ...OTHERS], waste: 'KC' })
  // From either end, and either row where there are two.
  for (const id of ['4H', 'AS', 'AD', 'AC']) {
    await clickCard(page, id)
    if (id !== 'AC') await expect(page.locator('#status-message')).toHaveText('Play a Club, a King or an 8.')
  }
  expect((await table(page)).waste.slice(0, 2)).toEqual(['KC', 'AC'])
})

test('the longest message fits the status bar of a phone held upright', { tag: '@once' }, async ({ page }) => {
  await page.setViewportSize({ width: 411, height: 870 })
  const message = page.locator('#status-message')
  const before = await page.locator('#board').boundingBox()
  const fits = await message.evaluate((node) => {
    node.textContent = 'You can only draw when you have nothing to play. Play a Diamond, a Queen or an 8.'
    return node.scrollHeight <= node.clientHeight && node.scrollWidth <= node.clientWidth
  })
  expect(fits).toBe(true)
  expect(await page.locator('#board').boundingBox()).toEqual(before)
})
