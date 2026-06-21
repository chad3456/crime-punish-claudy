# SHƎSHN — Digital Edition

A faithful, fully-playable **browser adaptation** of the political strategy board
game **Shashn**. Build a four-headed political platform, bankroll voters with four
kinds of capital, and seize **majorities across 9 zones** — gerrymandering rivals,
dodging volatile headlines, and slipping in conspiracies along the way.

Runs entirely in the browser — **no build step, no dependencies, no server**.
Just open `index.html`.

> 📖 Full rules: **[HOW_TO_PLAY.md](HOW_TO_PLAY.md)**

---

## ▶️ Run it

```bash
# Simplest — just open the file
open index.html            # macOS
xdg-open index.html        # Linux

# Or serve it locally
python3 -m http.server 8000   # then visit http://localhost:8000
```

Add 2–5 candidates (mark any as 🤖 bots), optionally set a seed for a repeatable
game, and hit **Begin election**. Or press **Simulate** to watch an all-bot match.

---

## 🎯 The game in one minute

- **4 ideologues**, each tied to one resource coin:

  | Ideologue | Resource | Coin |
  |-----------|----------|------|
  | The Capitalist | Campaign Funds | 🟢 ◆ |
  | The Supremo | Clout on the Street | 🔴 ✊ |
  | The Showstopper | Media Attention | 🔵 👁 |
  | The Idealist | People's Trust | 🟡 ★ |

- **Answer ideology questions** to level up your ideologues. You only ever see the
  *question and two answers* — the rewards and ideologue are **hidden until you
  choose** (the blind-answer mechanic). Every **2 cards** under an ideologue pays you
  **+1 of its resource each round**. Levels **3 & 5** unlock persona powers.
- **Buy voter cards** (sizes 1/2/3) by paying their resource cost. All voters from a
  card go into **one zone**, blank-side up.
- **Form a majority** in a zone (reach its `majority/total` threshold) → those voters
  flip to your party side, lock in, and **score** you that many points.
- **Gerrymander** once per turn: shove voters between adjacent zones (you need a clear
  lead in the source zone; locked majority/volatile voters can't be moved).
- **Volatile areas** (11 on the map) drop a **headline** — usually bad news — and
  permanently anchor the voter who stepped in.
- **Conspiracy cards** (cost 4–5) bend the rules in your favour.
- The election ends when the **voter supply runs out** (or every zone is decided).
  **Most majority points wins.**

---

## 🏛️ Persona powers (levels 3 & 5)

| Ideologue | L3 | L5 |
|-----------|----|----|
| Capitalist | **Prospecting** — trade 1 → 2 | **Breaking Ground** — evict 3 voters |
| Supremo | **Donations** — snatch 2 resources | **Payback** — discard 2 rival voters |
| Showstopper | **Going Viral** — +1 voter per card | **Election Fever** — gerrymander twice |
| Idealist | **Helping Hands** — voters cost 2 less | **Tough Love** — convert 2 rival voters |

Passive powers apply automatically; active ones (★ buttons on your platform) are used
once per turn.

---

## 📁 Project layout

```
index.html        Entry point — loads the scripts below
css/styles.css    Premium "war-room / parchment-map" theme
js/data.js        All static content (resources, ideologues, 9-zone map, decks)
js/engine.js      Pure, deterministic game-state machine (no DOM)
js/ai.js          Bot brain (AI players + the simulator)
js/ui.js          Rendering & interaction (vanilla DOM, event-delegated)
HOW_TO_PLAY.md    Full rulebook
```

The engine is **seedable** — set a *Seed* on setup to replay an identical game.
The same engine drives both human play and the all-bot simulator.

---

## 🔧 Digital adaptation notes

A few tabletop rules are streamlined for solo-device play against AI:

- Each turn grants **3 action points** (answer a question, buy a voter, trade, buy a
  conspiracy…); gerrymander is free, once per turn.
- The **blind-answer** mechanic is preserved by hiding an answer's reward and ideologue
  until you commit.
- The 9 zones sit on a **3×3 grid**; orthogonal neighbours are adjacent for
  gerrymandering (central zones touch the most neighbours — "bigger zone, more reach").
- Resource **trading** is done against the public reserve (no free donations, per the
  rules). Conspiracies are played on your turn.
- The election **ends when voters run out** if not every zone can reach a majority —
  the candidate with the most majority points wins.
