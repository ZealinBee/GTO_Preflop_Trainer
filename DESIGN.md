# Preflop Trainer: design spec

Status: approved by the owner, 25 December 2026.

This covers how the app looks, reads and behaves. [HANDOFF.md](HANDOFF.md) still decides what it does, and the chart file still decides every poker answer. Where this spec narrows or changes something in the handoff, section 11 says so.

The mockups are real HTML at real phone sizes: open [design/mockups.html](design/mockups.html), or look at [design/screens](design/screens). Scores and accuracy figures in them are sample data. The ranges are copied from the chart file.

![All screens](design/screens/overview.png)

## 1. What you chose

| Question | Decision |
|---|---|
| Mood | Quiet instrument: near-black, almost no decoration |
| Table | Oval, like the online client |
| Wrong answer | A sheet rises over the table |
| Motion | Subtle and silent |
| Cards | Light faces, four-colour suits |
| Actions | Own palette: raise amber, call teal, fold empty |
| Rating | Hidden while playing, shown in the review |
| Theme | Dark only |

## 2. The idea

**Light means "look here".** The interface is dark and low-contrast on purpose. Only four things are off-white: your cards, your seat's outline, the right answer, and the one button that moves you forward. In play you look at the cards, decide, and the right button lights up.

Three rules follow, and they settle most later questions:

1. **Each colour has one meaning.** Suit colours appear only on card faces. Amber and teal appear only where a range is shown. Nothing else is coloured.
2. **Right and wrong never use red or green.** Those already mean hearts and clubs. Right is a lit button with a tick. Wrong is a sheet whose heading names the right action.
3. **The screen must not hint at the answer.** All legal action buttons look identical until you tap. Amber and teal stay off the buttons for this reason.

## 3. Colour

| Token | Hex | Used for |
|---|---|---|
| `ground` | `#0D100F` | Page background, fold cells |
| `surface` | `#161A19` | Table, sheet, control tracks |
| `raised` | `#222826` | Buttons, active seats |
| `line` | `#343C39` | Dividers, folded seats |
| `edge` | `#66716D` | Button outlines |
| `ink` | `#ECEBE5` | Main text |
| `muted` | `#A3ACA8` | Secondary text |
| `dim` | `#828C88` | Folded seats, fold cells. Not on `raised` |
| `light` | `#F3F1EA` | Cards, lit answer, main button |
| `on-light` | `#14181A` | Text on `light` and on amber |
| `raise` | `#D9962E` | Raise cells |
| `call` | `#007C86` | Call cells, with white text |
| `spade` | `#14181A` | Card faces only |
| `heart` | `#C62F28` | Card faces only |
| `diamond` | `#1D5FC4` | Card faces only |
| `club` | `#1B7A3D` | Card faces only |

The neutrals lean very slightly green, which is the only nod to felt.

**Checked:** every text pairing above is at least 4.5:1. Amber and teal stay clearly apart in simulated red-green and blue-yellow colour blindness. Hearts and clubs come close together for some colour-blind users, so the suit shape is always drawn beside the rank.

**Without colour:** raise is a bright cell with dark text, call is a mid-dark cell with white text, and fold is an empty cell with dim text. The three stay distinct in greyscale.

## 4. Type

One family, **Archivo**, self-hosted through `next/font`. It has a width axis, so seat labels and grid cells can be slightly condensed without a second font. Use tabular figures everywhere.

| Role | Size / weight | Width |
|---|---|---|
| Rating on Home | 72 / 600 | 92% |
| Card rank | 62, 54 or 44 / 700, by screen height | 90% |
| Review figures | 44 / 600 | 100% |
| Heading, pot | 22 / 650 | 100% |
| Main button | 18 / 650 | 100% |
| Action button | 17 / 650, amount 13 / 450 | 100% |
| Body | 15 to 16 / 400 | 100% |
| Secondary | 13 / 400 | 100% |
| Seat type | 12 / 400 | 88% |
| Grid cell | 12 / 500 to 700 | 84% |

Nothing is smaller than 12px. Use sentence case throughout. Do not use all-caps labels.

Draw suits as SVG, never as text characters, because phones can swap ♥ for an emoji.

## 5. Layout

- 16px side gutter and an 8px spacing step.
- Corner radius: 3px grid cells, 9px cards, 10px seats, 12px buttons, 18px sheet.
- No shadows. Depth comes from the three background tones and 1px lines.
- Size the page with `100dvh` plus safe-area insets.

**The real height is smaller than 844px.** Installed to the home screen, the app gets the full 390x844. In a browser tab, the toolbars take a large share of it. Design and test at all three sizes:

| Size | Stands for |
|---|---|
| 390x844 with 47 / 34 insets | Installed on an iPhone |
| 390x664 | The same phone in a browser tab |
| 360x560 | Smallest supported case |

When height is short, shrink the table first and then the cards. Never shrink the action buttons.

## 6. Table screen

![Decision](design/screens/decide-390x844.png)

Top to bottom: progress, table, your cards, one line of text, actions.

**Progress.** "7 of 20", a 2px progress line, and a close button. No score or rating. Closing ends the session and opens its review, because every answer so far is already saved.

**Seats.** You are always at the bottom centre. The other seats keep their real order clockwise, so the dealer button and positions move around you as they do online. Each seat is 92x44 and shows position, stack and player type.

| Seat state | Treatment |
|---|---|
| Waiting to act | `raised` fill, no outline |
| Bet or raised | `raised` fill, `edge` outline |
| Folded | No fill, `dim` text, "Folded" replaces the type |
| You | `light` outline |

Player type is always written out: Regular, Nit, Loose passive. It has no colour code, since a colour would need learning.

**Bets** sit inside the table next to their seat, as a chip dot and an amount in bb. Money from folded players stays visible but muted. The pot is in the centre and includes every bet on the table.

**The line** says what you are responding to: "UTG raised to 2.5bb. You are in the big blind." After a right answer the reason takes its place, so nothing moves.

**Actions.** Three equal columns, 64px high: Fold on the left, Call or Check in the middle, Raise on the right.

- Call shows what you add ("1.5bb"). Raise shows the total ("to 11bb"). An all-in raise reads "All-in, 100bb".
- If an action is illegal, its column stays empty. The others do not move or widen. Fold is also left empty when checking is free.
- Buttons work from the first frame. Never wait for an animation.

## 7. Feedback

### Right

![Right](design/screens/right-390x844.png)

Your button lights up with a tick, the others recede, and the line gives the reason. The next question arrives after 700ms. Tapping anywhere pauses it and opens the same sheet as below, with the heading "Fold is right".

### Wrong

![Wrong](design/screens/wrong-390x844.png)

The right button lights up for 200ms, then the sheet rises. The oval cannot fit above a readable grid on a phone, so it folds down into a strip: six positions in acting order, with what each one did.

The sheet holds, in order:

1. Heading: "Fold was right". Below it: "You called". Your cards sit at the right.
2. The reason, in one or two sentences.
3. The 13x13 grid, with your hand outlined in `light`.
4. A legend with percentages, and "Suited above the diagonal, offsuit below".
5. Next, in the thumb zone.

Next ignores taps for the first 300ms, so a fast second tap cannot skip the lesson. The sheet has no swipe to dismiss. On short screens it hides the top bar and the diagonal note, so the grid still fits in full.

### Range grid

- Cells show two characters ("A9"). Position above or below the diagonal gives suited or offsuit.
- Cells are as wide as the screen allows, about 24 to 26px, and flatten to 18.5px high when height is short.
- Where the default is check, as when the big blind faces a limp, the empty cells are labelled "Check" in the legend.
- In solver mode, a mixed hand fills its cell from left to right in proportion: raise, then call, then fold.

### Solver mode grades

| Grade | Treatment |
|---|---|
| Best | Same as right |
| Acceptable | Your button lights without a tick. The line reads "Acceptable. Fold is more common here." Advances like a right answer |
| Mistake | Same as wrong, with the frequency of each action in the sheet |

## 8. Other screens

**Home.** The rating is at the top, with "A personal training score, not a real poker rating." under it. The three weakest areas come next, and each opens its chart. The mode switch and Train sit in the thumb zone above the tab bar. Before there is any history, the weak-areas space reads: "Your weakest areas appear here after your first session."

**Tab bar.** Train, Stats, Charts and Settings, as text only. Hidden during a session and its review.

**Session review.** Score and rating change, then every mistake as cards, spot, what you did and what was right. Tapping a row opens the feedback sheet for it. The main button is "Replay 4 mistakes", and "Done" returns Home. With no mistakes, the space reads "No mistakes this session." and the main button is "Train again".

**Stats.** Rating line, accuracy by scenario, accuracy by position, most-missed hands. All marks are neutral, because amber and teal already mean actions. Scenarios with fewer than 5 answers show "Not enough yet" instead of a percentage.

**Charts.** Choose a scenario, then your position, then the opponent if there is one, and their type where the answer depends on it. Tapping a cell shows that hand and its action above the grid, so it stays on screen in a browser tab and out from under your finger.

**Settings.** One plain list. While the charts are unreviewed, "Draft charts, not yet reviewed" is the first row. Without a solver set, the solver option is disabled and reads "Import a solver set to use this mode."

**Solver import errors.** List each problem with its spot and hand, for example "rfi_BTN, K7o: frequencies add up to 0.9". End with "Nothing was imported."

**Unlock.** One passcode field and one button. A wrong code reads "That passcode is not right." After too many tries it says how long to wait.

**Full hands.** Same table. Junk that would only fold or check for free is mostly skipped, so sessions stay dense. Opponents act one at a time, 180ms each, and a tap skips to your turn. After a wrong answer, the sheet's button reads "Continue the hand". A finished hand ends with its one-line summary where the reason normally goes, and stays up until "Next hand" is tapped. A correct fold keeps its reason there instead, and tapping the table still opens the explanation. About 40% of hands are chosen so that you act at least twice, which is far more often than at a real table.

**Flops.** Added on 29 December 2026, after the owner asked to go past preflop. Mockups: [design/flop-mockups.html](design/flop-mockups.html).

- One matchup: the button raises, the big blind calls, 100bb deep. 25 solved flops, with the suits shuffled each time.
- Three kinds of question: the big blind facing a bet (60%), the button facing a check-raise (20%), and how often the button should bet a flop (20%). "Bet or check with this hand?" is not asked, because the solver values both almost the same.
- Only two seats are shown, so the board gets the space.
- Answers are graded by what they cost. Within 0.1bb of the best choice is right, up to 0.3bb is "Close", and more is a mistake. Two choices can both be right.
- At least a quarter of the questions about a hand have folding as the only right answer.
- The sheet shows what each choice is worth in place of the range grid, then how each type of hand plays this flop, with yours outlined. Amber is raise or bet, teal is call, empty is fold or check.
- Every number and sentence comes from the solver results. Nothing is written by hand for a flop.
- A right answer stays up for 1.4 seconds, because there is more to read.

**Saving and offline.** Never interrupt a session. If answers are waiting to sync, Home and the review show one quiet line: "6 answers saved on this phone, waiting to sync."

**Desktop, from 900px.** The table stays phone-shaped on the left. Feedback opens as a panel on the right instead of a sheet, so the full table stays visible. The buttons show their keys: F, C, R, and Space for next.

## 9. Motion

| Moment | Motion | Time |
|---|---|---|
| New hand | Cards rise 10px and fade in, 40ms apart | 160ms |
| Tap a button | Lights at once | 0ms |
| Bet placed | Chip moves from seat to table | 180ms |
| Wrong answer | Sheet rises, table folds into the strip | 240ms |
| Rating in the review | Counts from old to new, once | 400ms |

Use one easing curve: `cubic-bezier(.2, .8, .2, 1)`. No sound, vibration, confetti or streaks. With reduced motion turned on, use a 100ms fade in place of any movement. Response time is measured from when the cards appear.

## 10. Words and accessibility

- Use abbreviations on seats (UTG, HJ, CO, BTN, SB, BB). Use names in sentences: the hijack, the cutoff, the button, the small blind, the big blind. UTG stays UTG.
- Use the same verb everywhere: fold, check, call, raise. Say "right", not "correct" in one place and "right" in another.
- Reasons state facts from the chart. They never scold or congratulate.
- Read cards out in full ("Ace of spades"), and announce the result and reason to screen readers.
- Every grid cell has a label such as "A9 offsuit, fold".
- All touch targets are at least 44px, and actions are 64px. Chart cells are the exception: on the Charts screen, let a finger drag across the grid and update the hand above it.
- Keyboard focus is a 2px `light` outline.

## 11. Changes to the handoff, and decisions

**Changes this spec makes:**

- The feedback sheet covers the oval, so a strip of positions replaces it on phones.
- The screen must work at 390x664 and 360x560 as well as 390x844.
- The rating is hidden during a session.

**Decided by the owner:**

- **Fold is hidden when checking is free.** In the big blind against a limp, the Fold column stays empty. This is the one exception to never hiding a legal action.
- **Spots mode shows "Regular" on every opponent.**
- **Pairs are compared only with pairs** when measuring how borderline a hand is, and unpaired hands only with unpaired hands. The handoff's plain grid distance made QQ borderline because QJo sits beside it.
- **Spots starts at a rating of 1000**, as the handoff says.
- **Raise sizes from a multiplier round to the nearest 0.5bb**, which is one cent at 1c/2c. 21.6bb becomes 21.5bb.

**Still open:** the name and icon. The icon depends on the final name. Until then, use a plain off-white card on the `ground` colour.

## 12. Done when

- Each screen matches its mockup at 390x844, 390x664 and 360x560.
- No page scroll during a decision, and no sideways scroll anywhere.
- The feedback grid fits in full at all three sizes.
- Seats, bets, pot and cards never overlap, tested with the longest labels ("Loose passive", "100bb") and with all six players in the pot.
- Nothing on screen before you tap differs according to the right answer.
- Colours come from the tokens in section 3, defined once.
