# CARDS.DLL

Card games for the web, built to play the way the Windows versions did. Nine games share the
same cards, the eight original card backs, and the bouncing-card cascade when you win:

- **Klondike**: draw one or three, Standard and Vegas scoring, and a timed game with the
  end-of-game bonus.
- **Spider**: one, two or four suits, laid out like Windows 98's.
- **Pyramid**: clear pairs that add up to 13, laid out like the Windows 3.1 Tut's Tomb.
- **TriPeaks**: clear three peaks in runs, with the classic Windows scoring.
- **Golf**: clear seven columns onto the waste, scored like golf, laid out like the Windows
  Entertainment Pack's.
- **FreeCell**: every card dealt face up, with four free cells to work through. Game numbers
  deal the same games Windows FreeCell did.
- **Cruel**: build twelve stacks up onto the Aces, dealing them again without a shuffle when
  stuck, laid out like the Windows Entertainment Pack's.
- **Hearts**: not a solitaire. Pass, play tricks and dodge the Queen of Spades
  against Pauline, Michele and Ben. Once anyone reaches 100, the lowest score wins.
- **Crazy Eights**: match the last card by suit or rank, and call a new suit with an eight. The
  same three opponents, and the first to 200 wins.

The name is the file that held the card faces and backs Windows' own card games shared. This one was
called SOL.EXE while it was only solitaire.

It installs to a device as a web app and, once loaded, works with no network at all. The same
board plays on a desktop, and on a phone held either way up.

## Requirements

- **Node.js 22.12 or newer** (any current LTS). Check with `node --version`.
- npm, which ships with Node.

## Getting started

```sh
npm install     # install dependencies
npm run dev     # start the dev server, then open the URL it prints
```

## Building

```sh
npm run build    # production build into dist/
npm run preview  # serve dist/ locally to check the built app
```

`dist/` is a static site — copy it to any web host. The service worker needs the site to be
served over HTTPS (or from `localhost`) for the app to be installable and work offline.

## Testing

```sh
npm test         # unit tests for the game engine (vitest)
npm run test:e2e # browser tests on desktop, mobile portrait and mobile landscape (Playwright)
npm run typecheck # check the JSDoc types
```

The first `npm run test:e2e` needs browsers: `npx playwright install chromium`. The e2e suite
builds the app and serves it on port 4173 itself, so no server needs to be running first.

Browser tests run on all three screens unless tagged `@once`, which is for those that check
something the screen has no bearing on, such as saving or statistics.

All three run in GitHub Actions on every push and pull request (`.github/workflows/ci.yml`),
across Node 22 and the current LTS.

## How it is put together

The code is plain ES modules — no framework, no compile step. Types are written as JSDoc
comments and checked on demand by `npm run typecheck`.

```
src/engine/   the rules, scoring and undo. No DOM, no browser APIs; this is what the unit
              tests exercise.
src/help/     the text of the Help window, by game, and the topics they share.
src/ui/       rendering, pointer handling, menus and dialogs.
src/state/    local storage: options, statistics, and the game in progress.
src/assets/   the card art (see below).
```

Every change to a game goes through `apply()` in `src/ui/app.js`, which is the single place
that saves, redraws and checks for a win.

### More than one game

Each game is a *variant* (`src/games/`), described by the interface in
`src/games/variant.js`: its piles, rules, board layout, keyboard navigation, save format and
scoring. The UI only ever talks to the current variant, so adding a game means writing its rules
in `src/engine/`, its Help in `src/help/` and a variant in `src/games/`, then listing it in
`src/games/index.js`. Each game keeps its own save and statistics, so switching from the Play
menu never loses a hand.

- **Klondike** — `src/engine/game.js`, `src/games/klondike.js`
- **Spider** — `src/engine/spider.js`, `src/games/spider.js`: one, two or four suits, chosen in
  Options
- **Pyramid** — `src/engine/pyramid.js`, `src/games/pyramid.js`: pairs that add up to 13, Kings
  on their own; draw one or three, and once, three times or unlimited through the deck, chosen
  in Options
- **TriPeaks** — `src/engine/tripeaks.js`, `src/games/tripeaks.js`: play cards one above or below
  the waste, King and Ace wrapping round
- **Golf** — `src/engine/golf.js`, `src/games/golf.js`: play a column's last card one above or
  below the waste; King and Ace wrapping round, Kings blocking, and once, three times or unlimited through the
  deck, chosen in Options. Its score is golf's, so the statistics keep the lowest
- **FreeCell** — `src/engine/freecell.js`, `src/games/freecell.js`: dealt with Microsoft's own
  shuffle, so the numbered games match Windows'; sends spare cards home by itself unless
  turned off in Options
- **Cruel** — `src/engine/cruel.js`, `src/games/cruel.js`: build down in suit, one card at a
  time, and deal the stacks again as often as you like. Its score is the cards left, so the
  statistics keep the lowest
- **Hearts** — `src/engine/hearts.js`, `src/engine/hearts-players.js`, `src/games/hearts.js`: the
  three computer players choose only from what they could see at a real table, and the same game
  number always plays out the same way. A variant with `turns` is one where the app keeps stepping
  the game until it is the player's move; such a game can also be `lost`, and shows a score sheet
- **Crazy Eights** — `src/engine/eights.js`, `src/engine/eights-players.js`,
  `src/games/eights.js`: `turns` again, with a `choice` the app puts to the player in a dialog when
  an eight needs a suit. Reshuffles are seeded as deals are, so the same play always meets the same
  cards. What it shares with Hearts at the table is in `src/games/players.js`

### Card art

`src/assets/` is the source of truth for the artwork. It is committed, and nothing in the build
regenerates it — edit an SVG there and the change ships.

- **Faces** (`src/assets/cards/`), one file per card, were split out of a public-domain sheet of
  54 cards laid out 9 across and 6 down, in the order spades A–K, hearts, clubs, diamonds, then
  two unused jokers. Each occupies a 750×1050 box and is drawn entirely in paths, with no text
  and no fonts, so a card file is self-contained.
- **Large-print faces** (`src/assets/cards-large/`) are the same cards with the rank and suit about
  twice the size, made from the ordinary faces' own shapes. `src/ui/board.js` swaps them in when the
  cards are small, as on a phone held upright.
- **Backs** (`src/assets/backs/`) are the eight original designs. Each is a 71×96 grid of flat
  colour, redrawn as one SVG path per colour so it scales to any size without blurring rather
  than being an upscaled bitmap.
- **Icons** (`src/assets/icon.svg`, `public/icons/`) come from the original 24×31 pixel icon the
  same way. The PNG sizes the web app manifest needs are whole-number scales of it, which is
  what keeps the pixels square.
- **`src/assets/ui/`** holds the two hand-drawn marks: the arrow on the empty deck, and the
  crossed circle for a Vegas game that has run out of passes.

The one-off tools that originally produced these files are no longer in the tree — they needed
reference art that was never committed, so they could not be run from a clone. They are still in
the history if the derivation is ever wanted: `git log --diff-filter=D -- scripts/`.

## Playing

Choose the game from the **Play** menu. Each game keeps its own hand in progress
and its own statistics, so switching never loses a game.

- **Drag** a card or a run of cards where you want it.
- **Double-click** or **right-click** a card to send it to a foundation.
- **Tap** a card and then tap where it should go — the way to play on a touch screen.
- Click the deck to turn cards; click the empty deck to turn the waste back over.
- On a phone or tablet, **Undo** and **New Game** have buttons within reach of a thumb.
- `F1` opens Help, `F2` deals a new game, `Ctrl+Z` takes a move back.
- `F4` is the boss key: it hides the game behind a spreadsheet and pauses it. `F4` again, or the
  spreadsheet's close button, brings it back. The minimise button works too. The cells can be
  edited, and your statistics are in there under other names.

How each game differs:

- **Spider**: clicking the deck deals a card onto every column, which needs every column
  filled. A finished run of King down to Ace is put away by itself.
- **Pyramid**: select two uncovered cards that add up to 13 to clear them, or a King on its
  own. A card may be paired with the one covering it when that is the only card in its way.
- **TriPeaks**: tap an uncovered card one above or below the top of the waste to play it; King
  and Ace count as neighbours. A run scores 1, 2, 3 and on, and turning the deck starts it
  again.
- **Golf**: tap the last card of a column one above or below the top of the waste to play it.
  The score is the cards left in the columns, so lower is better; clear them all and each card
  still in the stock takes one off. A redeal turns the waste back over, all but its top card.
- **FreeCell**: build columns down in alternating colours; any card may go in an empty column.
  A run moves together if there are enough free cells and empty columns to walk it over a card
  at a time. Double-click or right-click a card to send it home or, if it cannot go yet, to a
  free cell. Cards nothing else can need go home by themselves, and one undo takes them back
  along with the move before them. Cards that are home stay there.
- **Cruel**: only the top card of each stack moves, onto the next card up in its own suit or home
  to its foundation. The Deal button on the board gathers the stacks in order and lays them out
  again in fours, unshuffled, as often as you like. The score is the cards left, so lower is
  better.
- **Hearts**: click three cards and then the Pass button; after that, one click plays a card.
  Follow suit if you can. Each Heart taken costs a point and the Queen of Spades 13, unless you
  take them all, which costs everybody else 26. `F9` shows the score sheet. There is no undo.
- **Crazy Eights**: click a card that matches the last one by suit or rank, or an eight, which goes
  on anything and lets you call the suit. With nothing to play, click the stock, up to three times;
  if that does not help you pass. Going out scores what the others still hold, 50 for each eight.
  `F9` shows the score sheet. There is no undo.

### Keyboard

- **Arrow keys** move a cursor around the board. Left and right step along a row; up and down
  switch between the top row and the columns, and inside a column reach up through the face-up
  cards to choose how many to pick up.
- **Space** or **Enter** picks up the cards under the cursor and puts them down again, or turns
  the deck.
- **F** sends the card under the cursor to a foundation, as a double-click would.
- **Escape** puts picked-up cards back.
- **F10** or **Alt** opens the menus; the arrow keys walk them and Escape returns to the board.

The cursor appears at the first key press and goes away when the board is clicked or tapped.
Mouse and keyboard share one selection, so cards picked up with one can be put down with the
other. Every move is read out to screen readers, along with undo, the game finishing itself and
the win. With the system's reduced-motion setting on, a win skips the bouncing-card cascade.

In Klondike, once no face-down cards remain, the game plays the rest out for you. Turn off
**Auto-finish** in the Options dialog to play those last cards yourself.

### Menus

**Game** — Deal, Undo, Select Game (deal a specific numbered game again), Deck (choose one of the
eight card backs), Options, Statistics, Boss Key (`F4`) and, in Hearts and Crazy Eights, Score Sheet.
**Play** — the nine games to switch between.
**Help** — Contents (`F1`), How to Play, Keyboard and About. The Help window can stay open beside the
game; on a phone it fills the screen. Each game has topics of its own, beside
the ones they share.

Options covers the current game's settings and a few shared ones:

- **Klondike**: draw one or three; Standard, Vegas or no scoring; carrying the Vegas balance
  between games; and auto-finish.
- **Spider**: one, two or four suits.
- **Pyramid**: draw one or three, and once, three times or unlimited through the deck.
- **Golf**: once, three times or unlimited through the deck, whether King and Ace wrap, and
  whether nothing may be played on a King.
- **FreeCell**: whether spare cards go home by themselves.
- **Hearts** and **Crazy Eights**: how fast the others play.
- **Every game**: the timed game, the status bar, and dragging an outline instead of the cards.

Everything is remembered in local storage, along with your statistics and the game you are in
the middle of.
