import { expect, test } from '@playwright/test'
import { boxOf, cardPoint, dragTo, openMenuItem, pilePoint, selectGame } from './helpers.js'

const table = (page) =>
  page.evaluate(() => {
    const { state } = globalThis.solitaire
    const ids = (piles) => piles.map((pile) => pile.map((card) => card.id))
    const { phase, turn, marked, status, round } = state
    return { phase, turn, marked, status, round, hands: ids(state.hands), trick: ids(state.trick), taken: ids(state.taken) }
  })

/** The corner of a card in the hand, which the next card leaves showing. */
async function corner(page, id) {
  const { x, y } = await cardPoint(page, id)
  const { width } = await boxOf(page, `.card[data-card="${id}"]`)
  return { x: x - width / 2 + 6, y: y + 6 }
}

async function clickCard(page, id) {
  const at = await corner(page, id)
  await page.mouse.click(at.x, at.y)
}

async function pressButton(page) {
  const at = await pilePoint(page, 'stock')
  await page.mouse.click(at.x, at.y)
}

/**
 * Sets up the last trick of a hand, Ben to win it, with the points so far as given.
 * @param {number[]} [before]
 */
async function lastTrick(page, before) {
  await page.evaluate((before) => {
    const { state, variant } = globalThis.solitaire
    const cards = variant.allCards(state)
    const pick = (id) => cards.find((card) => card.id === id)
    const held = ['3D', '4D', '5D', 'AD'].map(pick)
    for (const card of cards) card.faceUp = false
    held[0].faceUp = true
    Object.assign(state, {
      phase: 'playing',
      hands: held.map((card) => [card]),
      trick: [[], [], [], []],
      taken: [[], cards.filter((card) => !held.includes(card) && card.id !== 'QS'), [], [pick('QS')]],
      marked: [],
      leader: 0,
      turn: 0,
      broken: true,
      started: true,
      sheet: before ? [before] : [],
    })
    globalThis.solitaire.refresh()
  }, before)
}

test.beforeEach(async ({ page }) => {
  // The others need not dawdle.
  await page.addInitScript(() => {
    if (!localStorage.getItem('solexe.settings')) {
      localStorage.setItem('solexe.settings', JSON.stringify({ game: 'hearts', heartsSpeed: 'fast' }))
    }
  })
  await page.goto('/')
  await selectGame(page, 1)
})

test('deals four hands and asks for three cards', async ({ page }) => {
  await expect(page).toHaveTitle('Hearts')
  expect((await table(page)).hands.map((hand) => hand.length)).toEqual([13, 13, 13, 13])
  await expect(page.locator('.card:not(.card--down)')).toHaveCount(13)
  await expect(page.locator('.board__label')).toHaveText(['You', 'Pauline', 'Michele', 'Ben'])
  await expect(page.locator('#status-message')).toHaveText('Choose three cards to pass to Pauline.')
  await expect(page.locator('.pile--button')).toHaveText('Pass Left')
  await expect(page.locator('.pile--button')).toHaveAttribute('aria-disabled', 'true')
})

test('passes three cards, takes three, and plays', async ({ page }) => {
  await pressButton(page)
  await expect(page.locator('#status-message')).toHaveText('Choose three cards to pass first.')

  const hand = (await table(page)).hands[0]
  for (const id of [hand[0], hand[5], hand[12]]) await clickCard(page, id)
  expect((await table(page)).marked).toEqual([hand[0], hand[5], hand[12]])
  await clickCard(page, hand[7])
  await expect(page.locator('#status-message')).toContainText('chosen three cards')

  await pressButton(page)
  const received = await table(page)
  expect(received.phase).toBe('received')
  expect(received.hands[1]).toEqual(expect.arrayContaining([hand[0], hand[5], hand[12]]))
  await expect(page.locator('.pile--button')).toHaveText('OK')

  await page.waitForTimeout(300)
  await pressButton(page)
  await expect(page.locator('.pile--button')).toBeHidden()
  // The others play by themselves until it is the player's turn.
  await expect.poll(async () => (await table(page)).turn).toBe(0)
})

test('every word the button can say fits on it', async ({ page }) => {
  for (const [round, label] of [[0, 'Pass Left'], [1, 'Pass Right'], [2, 'Pass Across']]) {
    await page.evaluate((round) => {
      globalThis.solitaire.state.round = round
      globalThis.solitaire.refresh()
    }, round)
    const button = page.locator('.pile--button')
    await expect(button).toHaveText(String(label))
    const room = await button.evaluate((element) => {
      const range = document.createRange()
      range.selectNodeContents(element)
      const words = range.getBoundingClientRect()
      return { across: element.clientWidth - words.width, lines: range.getClientRects().length }
    })
    expect(room.lines).toBe(1)
    expect(room.across, String(label)).toBeGreaterThan(8)
  }
})

test('a hand in progress survives a reload', { tag: '@once' }, async ({ page }) => {
  const hand = (await table(page)).hands[0]
  for (const id of hand.slice(0, 3)) await clickCard(page, id)
  await pressButton(page)
  const before = await table(page)
  await page.reload()
  expect(await table(page)).toEqual(before)
})

test('says why a card cannot be played, and leaves it', async ({ page }) => {
  await page.evaluate(() => {
    const { state } = globalThis.solitaire
    // Everyone's cards as dealt, with the player to lead and Hearts unbroken.
    const all = state.hands.flat()
    const two = all.find((card) => card.id === '2C')
    const heart = all.find((card) => card.suit === 'H')
    const rest = all.filter((card) => card !== two && card !== heart)
    state.hands = [[two, heart, ...rest.splice(0, 11)], rest.splice(0, 13), rest.splice(0, 13), rest]
    state.hands.forEach((cards, seat) => cards.forEach((card) => (card.faceUp = seat === 0)))
    Object.assign(state, { phase: 'playing', leader: 0, turn: 0 })
    globalThis.solitaire.refresh()
  })
  await expect(page.locator('#status-message')).toHaveText('You start. Play the 2 of Clubs.')
  const heart = (await table(page)).hands[0][1]
  await clickCard(page, heart)
  await expect(page.locator('#status-message')).toHaveText('You must lead the 2 of Clubs.')
  expect((await table(page)).hands[0]).toHaveLength(13)

  await dragTo(page, await corner(page, '2C'), await pilePoint(page, 'p0'))
  expect((await table(page)).hands[0]).toHaveLength(12)
})

test('a card played slides in at the depth it comes to rest', async ({ page }) => {
  await lastTrick(page)
  // Every order the trick's cards are seen stacked in, from the player's card to the last.
  const orders = await page.evaluate(async () => {
    const solitaire = globalThis.solitaire
    const seen = new Set()
    solitaire.variant.tapPlay(solitaire.state, 't0')
    solitaire.refresh()
    const until = performance.now() + 1100
    while (performance.now() < until && solitaire.state.phase === 'playing') {
      const depth = (id) => Number(getComputedStyle(/** @type {Element} */ (document.querySelector(`.card[data-card="${id}"]`))).zIndex)
      const played = solitaire.state.trick.flat().map((card) => card.id)
      if (played.length === 4) seen.add(played.sort((a, b) => depth(a) - depth(b)).join(' '))
      else if (played.includes('5D')) seen.add(depth('5D') < depth('3D') ? 'Michele under' : 'Michele over')
      await new Promise(requestAnimationFrame)
    }
    return [...seen]
  })
  expect(orders).toEqual(['Michele under', '4D 5D 3D AD'])
})

test('the score sheet closes a hand and deals the next', async ({ page }) => {
  await lastTrick(page)
  await clickCard(page, '3D')
  const dialog = page.getByRole('dialog', { includeHidden: false }).filter({ hasText: 'Score Sheet' })
  await expect(dialog).toBeVisible()
  await expect(dialog.locator('.sheet__total')).toHaveText(/Total\s*0\s*13\s*0\s*13/)
  await dialog.getByRole('button', { name: 'OK' }).click()
  await expect(page.locator('.pile--button')).toHaveText('Pass Right')
  expect((await table(page)).round).toBe(1)
})

test('F9 shows the scores without disturbing the hand', { tag: '@once' }, async ({ page }) => {
  const before = await table(page)
  await page.keyboard.press('F9')
  await expect(page.locator('dialog[open]')).toContainText('Total')
  await page.keyboard.press('Escape')
  expect(await table(page)).toEqual(before)
})

test('the lowest score at 100 wins, with the cascade', { tag: '@once' }, async ({ page }) => {
  await lastTrick(page, [10, 95, 30, 40])
  await clickCard(page, '3D')
  await page.locator('dialog[open]').getByRole('button', { name: 'OK' }).click()
  await expect(page.locator('.board--cascading')).toHaveCount(1)
  await page.keyboard.press('Escape')
  await expect(page.locator('dialog[open]')).toContainText('You win with 10 points!')
})

test('anything else loses, and counts as a loss', { tag: '@once' }, async ({ page }) => {
  await lastTrick(page, [50, 95, 30, 40])
  await clickCard(page, '3D')
  await page.locator('dialog[open]').getByRole('button', { name: 'OK' }).click()
  await expect(page.locator('dialog[open]')).toContainText('Michele wins with 30 points. You have 50.')
  await page.keyboard.press('Escape')
  await openMenuItem(page, 'Game', 'Statistics…')
  await expect(page.getByRole('row', { name: /Games played/ })).toContainText('1')
  await expect(page.getByRole('row', { name: /Games won/ })).toContainText('0')
})

test('the keyboard passes cards', { tag: '@once' }, async ({ page }) => {
  await page.locator('#board').focus()
  await page.keyboard.press('ArrowRight')
  await expect(page.locator('#announcer')).toContainText('your hand')
  await page.keyboard.press('Enter')
  await expect(page.locator('#announcer')).toContainText('chosen to pass')
  for (let i = 0; i < 2; i++) {
    await page.keyboard.press('ArrowRight')
    await page.keyboard.press('Enter')
  }
  expect((await table(page)).marked).toHaveLength(3)
  await page.keyboard.press('ArrowUp')
  await expect(page.locator('#announcer')).toContainText('Pass Left button')
  await page.keyboard.press('Enter')
  expect((await table(page)).phase).toBe('received')
})

test('switching away stops the table, and switching back picks it up', { tag: '@once' }, async ({ page }) => {
  const hand = (await table(page)).hands[0]
  for (const id of hand.slice(0, 3)) await clickCard(page, id)
  await pressButton(page)
  await page.waitForTimeout(300)
  await pressButton(page)
  await page.getByRole('menuitem', { name: 'Play', exact: true }).click()
  await page.getByRole('menuitemradio', { name: 'Golf' }).click()
  await page.waitForTimeout(500)
  await expect(page).toHaveTitle('Golf')
  await page.getByRole('menuitem', { name: 'Play', exact: true }).click()
  await page.getByRole('menuitemradio', { name: 'Hearts' }).click()
  await expect.poll(async () => (await table(page)).turn).toBe(0)
})
