# SHƎSHN — Digital Edition

A fan-made, fully playable **digital adaptation** of [Shashn](https://www.shasnthegame.com/),
the political strategy board game where **2–5 players become politicians competing
in a national election**. Build a political persona, manage resources, influence
voters, play conspiracies, and outmaneuver your rivals to seize power.

It runs entirely in the browser — **no build step, no dependencies**.
The optional `node server.js` adds a tiny proxy so the **Live Campaigns**
feature can read real Reddit/Polymarket data without CORS issues.

---

## ▶️ How to run

```bash
# Recommended — serves the app AND proxies live data (Reddit/Polymarket)
node server.js
# then visit http://localhost:8000   (PORT=3000 node server.js to change port)

# Minimal — static only (Live Campaigns falls back to the offline model
# for Reddit, since the browser blocks it via CORS without the proxy)
python3 -m http.server 8000

# Or just open it (single-player works; live data uses the fallback model)
open index.html            # macOS
xdg-open index.html        # Linux
```

> **Live data + the proxy:** `server.js` exposes `/api/proxy?url=…`, locked to an
> allowlist of hosts (Reddit, Polymarket), so it isn't an open proxy. Running via
> `node server.js` lets the browser read **real Reddit** results same-origin.
> Note that some hosted/sandbox environments block outbound traffic with their own
> network egress policy — if you see `Host not in allowlist`, that's the
> *environment*, not this app; the game still runs on the fallback model.

---

## 🎴 Faithful component count

| Component        | Count | Role                                            |
|------------------|------:|-------------------------------------------------|
| **Ideology**     |  108  | Take a stand on an agenda / ideology            |
| **Resources**    |  120  | Build an arsenal for your agenda (5 × 24)       |
| **Voter cards**  |   60  | Influence the masses                            |
| **Conspiracy**   |   20  | Adapt and create problems                       |

- **Ideology (108):** 54 real-world policy topics, each with two opposing stances
  (e.g. *Healthcare → "Universal Public Care"* vs *"Private Insurance Market"*).
  Each stance pushes your persona along one of four political **axes** and rewards
  a resource.
- **Resources (120):** five levers of power — 💰 Funds, 📺 Media, 👥 Cadre,
  🕵️ Intel, 🎤 Charisma — 24 tokens each, held in a shared bank.
- **Voters (60):** voter blocs (Factory Workers, Tech Founders, Devout Faithful…)
  each with a political leaning and a vote weight. The closer your persona matches
  a bloc, the cheaper it is to win them over.
- **Conspiracy (20):** one-shot disruptions — Scandal Leak, Midnight Raid,
  Fake News Blitz, Defection, and more.

The four **political axes** every stance and bloc is measured on:

| Axis | Left pole | Right pole |
|------|-----------|------------|
| Economy    | State        | Market        |
| Society    | Progressive  | Conservative  |
| Governance | Liberty      | Authority     |
| Nation     | Globalist    | Nationalist   |

---

## 🕹️ How to play

### Setup
1. Add **2–5 candidates**, each picks a **color**. Toggle **Bot** for any
   AI-controlled candidate. *(You can add players at any time before starting.)*
2. **Vote for player 1** — every candidate votes for someone *else* (no self-votes;
   ties trigger a revote, exactly as in the physical game).
3. **Opening draft** — seat 1 takes **1** resource, seat 2 takes **2**, … seat *N*
   takes ***N*** resources, kept on their player mat.

### On your turn (3 actions)
- **🧭 Take a Stand** — play an ideology card to shape your persona and earn a
  resource bonus.
- **🗳️ Influence a Voter** — pay resources (any mix) to win a bloc from the market.
  Cost drops the more your persona aligns with that bloc. Winning a bloc also draws
  you a **conspiracy card**.
- **🗂️ Play a Conspiracy** — buff yourself or sabotage a rival (steal resources,
  scandalize them out of a bloc, seize a bloc for free, …).
- **⏭ End turn** — collect income at the start of your next turn (more controlled
  votes → more income).

### Winning
First to control a **majority of the votes in play** wins the election. If every
bloc is contested before then, the candidate with the **most votes** takes power.

> Want a quicker game? Lower the **"voter blocs in play"** slider on setup (the
> full deck is 60).

---

## 🌐 Live Campaigns — real-world consensus swings the voters

During a game you can **launch a campaign on any real topic** — type something like
*"Equal Rights for all"*, *"Tax the billionaires"*, or *"Stronger borders"* (or tap a
quick-chip). The app then:

1. **Classifies** the topic onto one of the four political axes and decides which
   side is the "for" side.
2. **Best-effort fetches live consensus** from **Polymarket** (prediction-market
   odds) and **Reddit** (top-post sentiment).
3. **Falls back** to a deterministic opinion model when a source is blocked or
   offline — so it always produces a reading. Each source is shown as a badge
   (● live · ○ unavailable · ◆ model) with a link.

The resulting consensus becomes a **public-mood swing**: it shifts every voter
bloc's effective leaning on that axis. Candidates whose persona matches the public
mood pay **less** to win blocs; those opposing it pay **more**. You'll see a
`🌊` badge on each voter card showing the live cost change, plus an *Electorate
mood* meter.

> ⚠️ **Heads-up on live data:** **Polymarket** is usually reachable directly from
> the browser, but **Reddit** blocks cross-origin requests (CORS). Running the app
> via **`node server.js`** routes Reddit through the built-in `/api/proxy` so it
> works same-origin. Without the proxy (e.g. `python3 -m http.server` or opening
> the file), Reddit shows as *unavailable* and the offline model fills in — the
> game stays fully playable either way.

## 🤖 Simulator

Open the **Simulator** (button on the setup screen) to:

- **Watch one game** — all-bot match, play-by-play, adjustable speed. The best way
  to *understand the rules in motion*.
- **Step turn** — advance one bot turn at a time.
- **Batch 200 games** — run hundreds of matches and see win-rate-by-seat,
  average game length, and average winning score, to gauge balance.

---

## 🗂️ Project structure

```
index.html        Entry point — loads the scripts below
server.js         Optional Node server: serves the app + CORS proxy for live data
css/styles.css    Styling / theme
js/data.js        All game content (108 / 120 / 60 / 20) + axes & helpers
js/engine.js      Pure game-state machine (rules, campaigns & public-mood swing)
js/live.js        Real-world consensus: topic classifier + Polymarket/Reddit + fallback
js/ai.js          Bot brain used by the simulator & live AI players
js/ui.js          Rendering & interaction (vanilla DOM, event-delegated)
```

The engine is **deterministic and seedable** — set a *Seed* on setup to replay the
exact same shuffle and draws. The same engine drives both the human table-top UI
and the simulator, so what you watch the bots do is precisely what the rules allow.

---

## ✅ Tested

The engine ships with invariant checks (run via Node): across 500 randomized
matches (2–5 players, 12–60 blocs) every game concludes with a winner, the
**120 resources are perfectly conserved**, votes never go negative, and all 20
conspiracy effects resolve. Every UI screen renders without error.

---

*This is an independent, non-commercial homage built for learning and fun. Shashn,
its name, and artwork belong to their respective creators —
[shasnthegame.com](https://www.shasnthegame.com/).*
