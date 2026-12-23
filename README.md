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
- `js/match.js` — answer normalisation, strict matching and spelling suggestions (shared with Node tools)
- `js/learn.js` — turns players' answers into small score changes
- `js/sound.js` — synthesized WebAudio sound effects
- `data/questions/*.js` — question sources; `data/questions.bundle.js` (prompts) and `data/answers.bundle.js` (answers, loaded in the background) are generated
- `data/pool.js` — the prompts in play and the 12 themed packs; the rest of the bank only serves past dailies and old dive logs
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
node tools/build.js      # regenerate both data bundles after editing data
node tools/test.js       # every answer + alias matches itself; normalisation probes
```

## Multiplayer
Players meet under a 4-digit match code, with no server. The host's device draws each round's 7 prompts, avoiding what anyone in the room has already seen, and shares them with the others. Up to 10 players dive together: each prompt waits until everyone has answered or the 25 seconds are up, then every answer sinks side by side. The player who made the match is the host: only they start a round, move everyone to the next prompt, or start the next round. If the host drops out for more than a few seconds, the earliest player to join stands in. Messages are retained for 7 days on two public relays. Players on different versions are told to refresh.

## No repeats
`randomIds()` in `js/game.js` remembers every prompt you have been shown. Unseen prompts always come first, then the ones seen longest ago; topics that are nearly used up are drawn less often, look-alike prompts are kept apart, and the next week's Daily prompts are held back.

## Scores that learn
Each accepted answer is a vote, shared over the relays under a random id (no name). `js/learn.js` compares how often an answer is given with what its tier predicts and moves its points by up to 4 while few people have answered a prompt, and gradually further with a real crowd. A dive's scores are settled when it starts; in a match everyone uses the host's. The site and local copies count separately.

## Results curve
"Better than N%" starts from an expected spread of scores that counts as 30 dives, and every real Daily score from that day (shared anonymously over the relay) is added on top. Other modes only use the expected spread.
