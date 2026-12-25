# Preflop Trainer: handoff for Claude Code

Build a phone-first website that trains one person's 6-max No-Limit Hold'em preflop decisions. Working name: "Preflop Trainer". Make the name a single constant so it can change.

`starter-charts.json` comes with this file. Copy it to `data/starter-charts.json`. It is the only source of poker answers. **Do not invent, "fix" or extend ranges from your own knowledge.** If a chart is missing or looks wrong, tell the owner.

## 1. Who it is for

- One user, the owner: an experienced developer who is new to poker strategy.
- He plays online 1c/2c 6-max and wants to win consistently.
- He uses it mostly on his phone, one-handed, in 5-10 minute sessions. Desktop should work but comes second.
- The URL is public, but nobody else is expected to use it.

**Out of scope:** accounts, sign-up, payments, landing page, analytics, multi-user data, postflop play, real-money play, native apps, range-painting drills and maths drills.

## 2. Decisions already made

| Area | Decision |
|---|---|
| Framework | Next.js (App Router), TypeScript strict |
| Database | Neon Postgres. **No Supabase.** |
| Drills | Single-decision spots, and full preflop hands |
| Answers | Simplified charts by default, imported solver ranges as a switchable mode |
| Solver data | Import format only. Ship with none. |
| Opponents in full hands | Typical micro-stakes players, with adjusted correct answers |
| Question choice | Weak spots, borderline hands, Elo-matched difficulty |
| Feedback | Instant right/wrong, short reason, full range grid, end-of-session review |

Defaults you can use unless the owner objects: Drizzle ORM, Neon's serverless driver, Tailwind, Vitest, Playwright, Vercel hosting. Check current docs for versions and setup.

## 3. Access

A public URL with an open write API would let any bot corrupt the training history, so use one shared passcode and no user system:

- Env vars: `DATABASE_URL`, `APP_PASSCODE`, `SESSION_SECRET`.
- `/unlock` takes the passcode and sets a signed, HTTP-only, secure, same-site cookie lasting one year. The phone should only need it once.
- Every other page and every write or read endpoint requires the cookie. Verify it on the server in each handler, not only in middleware.
- Rate-limit failed attempts with a small Neon table. Compare the passcode in constant time.
- Add `noindex`.

## 4. Core screens

1. **Home:** current Elo, a large "Train" button that starts the last-used mode, a mode switch (Spots / Full hands), and the three weakest areas.
2. **Table:** the drill itself.
3. **Session review:** score, Elo change, every mistake, and "Replay mistakes".
4. **Stats:** Elo over time, accuracy by scenario and by position, most-missed hands.
5. **Charts:** browse any chart as a 13x13 grid.
6. **Settings:** simplified/solver mode, session length (default 20 decisions), solver import, JSON export of all data.

### Table screen on a phone

- Design at 390x844 first and support 360px width. No page scrolling during a decision.
- Six seats with position, stack, chips bet and player type. Always show who acted and for how much, in bb.
- Hero's two cards are large, near the bottom. Use a four-colour deck.
- Action buttons sit in the bottom thumb zone, at least 48px high, with exact sizes ("Raise to 8bb"). Keep Fold, Call/Check, Raise in fixed positions so muscle memory builds.
- Offer one raise size per spot. This trains hand selection, not sizing.
- Hide a button when the action is not legal. Never hide a legal action just because it is wrong for the spot, since that leaks the answer.
- Respect safe-area insets and prevent double-tap zoom. Add a web manifest so it installs to the home screen.
- On desktop, support keys F, C, R and Space for next.

### Feedback

- **Correct:** brief confirmation, then advance after about 700ms. A tap pauses it and opens the explanation.
- **Wrong:** stay until tapped. Show the correct action, a one- or two-sentence reason, and the 13x13 grid coloured by action with the played hand outlined.
- The grid must fit 360px without horizontal scrolling. Do not rely on colour alone to tell actions apart.
- Build reasons from deterministic templates using node, position, hand category and correct action. No LLM calls. For overrides, use the `reason` in the JSON.
- Reasons must be true for the hand shown. When no specific template fits, use a plain one ("KJo is outside the cutoff's range against a UTG open").

## 5. Chart data

- `spots[]` has the baseline charts. Each has a `node`, the possible `hero` and `villain` positions, and `actions` holding range strings. Hands not listed take `default`.
- `villain` is the player whose raise, or limp, hero is facing. Position order still applies, so ignore impossible pairings. For `facing_open_and_call` it is the original opener, and for `facing_open_and_3bet` it is the 3-bettor.
- `raiseTo` is hero's raise size: a number is a total in bb, `"2.7x"` multiplies the bet hero is facing, and `"allin"` is the full stack.
- `facing_limp` sizes assume one limper. Add 1bb for each extra limper.
- `overrides[]` replaces the baseline actions when hero faces a 3-bet, 4-bet or all-in from that `villainProfile`. The size still comes from the baseline chart.
- `profiles` defines how opponents play.
- `checkPct` is the expected percentage of all 1,326 combos. Use it to test your parser.
- `goldenTests` lists hands whose answers must match.

Range syntax: `55+` is 55 to AA. `ATs+` is ATs to AKs. `KTo+` is KTo to KQo. `JJ-66` and `A5s-A2s` are inclusive. Pairs have 6 combos, suited hands 4, offsuit hands 12.

**The charts are hand-built approximations and are not solver output or independently reviewed.** Show "Draft charts" in Settings until the owner marks them reviewed. Keep chart data out of the components so ranges can change without code changes.

### Solver import

Accept JSON with action frequencies for each hand:

```json
{
  "name": "My 100bb set",
  "stackBb": 100,
  "spots": [{
    "id": "rfi_BTN",
    "node": "unopened",
    "hero": ["BTN"],
    "villain": [],
    "raiseTo": 2.5,
    "hands": { "K9o": { "raise": 1 }, "K7o": { "raise": 0.4, "fold": 0.6 } }
  }]
}
```

- Validate with a schema. Frequencies must sum to 1 (tolerance 0.01), and missing hands count as a 100% fold (or check in `facing_limp` from the BB).
- Show errors with the spot and hand, and import nothing if any fail.
- Solver mode only uses spots present in the set. If there is no set, disable the mode and explain why.
- Grading: credit = frequency of the chosen action / highest frequency for that hand. At least 0.95 is "Best", 0.3 to 0.95 is "Acceptable", below 0.3 is "Mistake". Simplified mode is always 1 or 0.
- Micro-stakes overrides do not apply in solver mode. Full hands use simplified mode only in v1.

## 6. Game engine

Write the engine as pure TypeScript with no React or database imports, and with a seedable random generator. Everything is 100bb deep, blinds 0.5/1, no ante.

### Single-decision spots

1. Choose a baseline chart, then a legal hero/villain pairing.
2. Choose a hand class using section 7, then random matching suits.
3. Build the action history leading to the decision.
4. Hero's hand must be consistent with that history. For `facing_3bet`, only deal hands hero would have opened. For `facing_4bet`, only hands hero would have 3-bet. For `facing_jam`, only hands hero would have 4-bet.
5. Opponents are "Regular" in this mode and the overrides do not apply.

### Full preflop hands

1. Hero's position rotates every hand. Fill the other seats using `profiles[].seatWeight` and show each player's type, because the correct answer depends on it.
2. Deal all players from one real deck. Opponents act on their actual cards and their profile ranges, so blockers work naturally.
3. "Regular" opponents use the baseline charts. The other profiles use their own ranges: for each node, check the more aggressive range first, then the calling range, then fold. A missing or empty range means never taking that action.
4. Opponent sizes: opens 2.5bb (3bb from the SB), 3-bets and 4-bets from the matching baseline chart, limps 1bb.
5. Hero gets a graded decision whenever the action reaches them, then the hand continues.
6. If hero answers wrongly, show the feedback, then continue with the **correct** action so every later spot has a chart.
7. End when hero folds, everyone else folds, or preflop betting closes. Do not deal a flop. Give a one-line summary, such as "You 4-bet and took down 13.5bb". Do not grade by who would have won.
8. If a sequence reaches a hero decision with no chart (a limp and then a raise, several callers of a 3-bet, and so on), discard the hand before showing it and deal again. This needs simulating ahead with hero taking the correct actions. **Never guess an answer.** Log how often this happens.
9. Skip hands where hero would only make an obvious fold most of the time, so sessions stay dense. Keep about 10% of them.

## 7. Choosing what to ask

Define a **skill** as chart id plus hand category (pair, suited ace, offsuit ace, suited broadway, offsuit broadway, suited connector or gapper, other).

**Borderline distance:** lay the hands out on the usual 13x13 grid. A hand's distance is the fewest up/down/left/right steps to a hand with a different action in the same chart. Distance 1 is a borderline hand.

Aim for this mix within a session:

- About 70% distance 1, 25% distance 2, 5% further away.
- About 40% of questions from the weakest skills. Weakness = 1 - (correct + 2) / (attempts + 4), using the last 20 attempts.
- Prefer spots with a difficulty within 200 of the current Elo.
- A missed hand returns after 5-10 decisions, then in the next session, until it is answered correctly twice in a row.
- Never repeat the same chart and hand back to back.
- Keep the correct answers varied. No more than about 55% of a session should be folds.

If the targets conflict, relax the Elo match first. These numbers are starting guesses, so put them in one config file.

### Elo

- Start at 1000, editable in Settings. Keep one rating per mode.
- Difficulty by distance: 1 is 1500, 2 is 1250, 3 is 1000, 4 or more is 700.
- Adjust by node: unopened +0, facing a limp +50, facing an open +100, facing a 3-bet, 4-bet or all-in +200, squeeze or cold 4-bet +250.
- Expected score = 1 / (1 + 10^((difficulty - rating) / 400)). New rating = rating + K * (credit - expected).
- K is 32 for the first 30 decisions, then 16.
- Replayed mistakes do not change Elo.
- Say in the UI that this is a personal training score, not a real poker rating.

## 8. Data in Neon

- `decisions`: id (UUID made on the client), session_id, hand_id (nullable), created_at, mode, chart_set, chart_id, hand_class, hero_position, villain_position, villain_profile, chosen_action, correct_action, credit, distance, difficulty, elo_before, elo_after, response_ms, is_replay
- `sessions`: id, mode, started_at, ended_at
- `chart_sets`: id, name, kind, data (jsonb), created_at
- `settings`: one row
- `login_attempts`: for rate limiting

Stats and weak spots can be computed from `decisions`; do not build aggregate tables until they are needed. Commit migrations.

**Speed matters.** Grading happens on the client and must feel instant. Save in the background, in batches, with a queue in browser storage that retries. Client-made ids with "on conflict do nothing" make retries safe. A dropped connection or a Neon cold start must never block the next question or lose answers. On reconnect, the server recomputes Elo in `created_at` order.

## 9. Build order

Stop after each milestone so the owner can try it on his phone.

1. **Engine:** range parser, chart lookup, grid distance and single spots, with tests.
2. **Playable drill:** table screen, feedback and grid, using local state only. Deploy it.
3. **Persistence:** passcode, Neon, sessions, Elo, review and replay.
4. **Smart selection:** weak spots, borderline mix, repeats, stats screen.
5. **Full hands:** opponent profiles, overrides, look-ahead dealing.
6. **Solver mode:** import, frequency grading, mode switch, export.

## 10. Done when

- Every range parses with no hand in two actions, and matches `checkPct` within 0.1.
- Every entry in `goldenTests` passes.
- 100,000 simulated full hands finish with no missing chart, illegal action, duplicate card or negative stack.
- Bet sizes and pot totals are tested, including blinds left by players who folded.
- The selection mix is tested over a simulated 1,000 decisions.
- A Playwright test at 390x844 completes a 20-decision session, goes offline midway, reconnects, and loses nothing.
- Without the cookie, no page or endpoint returns data or accepts writes.

## 11. Ask the owner

Ask these when they become relevant. Do not block milestone 1 on them.

- Which site he plays on, and its rake. This affects how tight the charts should be.
- What usual open size he sees at his tables. The charts assume 2.5bb.
- The final name and domain.

## First message to paste into Claude Code

> Read HANDOFF.md and starter-charts.json. Summarise the plan in ten lines, list anything contradictory or unclear, then build milestone 1 only, with tests. Don't change any poker ranges.