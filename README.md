# Krillion — The Daily Dive

A retro pixel-art ocean trivia game. Seven open-ended prompts, 25 seconds each; rarer answers sink your shrimp deeper (max 700 pts / 7,000 m).

## Run
Static files only — no build server or API needed.

```bash
python3 -m http.server 8765
```
then open http://localhost:8765 (opening `index.html` directly also works).

## Layout
- `index.html`, `css/style.css` — UI
- `js/game.js` — modes (Daily, Multiplayer, Unlimited, Themed Packs, Archive), timers, scoring, persistence (localStorage), results, stats
- `js/net.js` — live match state over public MQTT relays (nicknames, answers and scores; no server)
- `js/ocean.js` — pixel-art canvas ocean: zones, creatures, parallax, shrimp, descent camera
- `js/art.js` — sprites and boat traced from the mockups
- `js/match.js` — answer normalisation + fuzzy matching (shared with Node tools)
- `js/sound.js` — synthesized WebAudio sound effects
- `data/questions/*.js` — question sources; `data/questions.bundle.js` is generated
- `data/pool.js` — the 1,000 prompts in play; the rest of the bank only serves past dailies and old dive logs
- `fonts/vt323.ttf` — VT323 (SIL Open Font License, `fonts/OFL.txt`)

## Question format
```js
{id:"geo-0001", q:"Name a country beginning with S.", cat:"Geography", diff:"easy", pack:"geography",
 a:["Spain|10", "Suriname|85", "São Tomé and Príncipe|100|Sao Tome|STP"]}
```
Each answer is `Canonical|score|alias|alias…`, score ∈ {10, 15, 30, 60, 85, 100}. Rarity is a curated estimate, not player statistics.

## Tools
```bash
node tools/validate.js   # schema, duplicate questions/answers/aliases, score values
node tools/build.js      # regenerate data/questions.bundle.js after editing data
node tools/test.js       # every answer + alias matches itself; normalisation probes
```

## Multiplayer
A 4-digit match code plus a round number seeds the prompt draw, so everyone with the code gets the same dives with no server. Up to 6 players dive together: each prompt waits until everyone has locked in or the 25 seconds are up, then every answer sinks side by side. There is no host; every device applies the same rules to the state it hears. Messages are retained for 7 days on two public relays. Changing the question set changes what existing codes draw; players on different versions are told to refresh.

## Results curve
"Better than N%" starts from an expected spread of scores that counts as 30 dives, and every real Daily score from that day (shared anonymously over the relay) is added on top. Other modes only use the expected spread.
