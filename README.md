# Pulse Arena — 60-Second Reflex Rush

A booth-ready reflex game built for the **Cloud9 x JetBrains Hackathon** (Event Mini Game category).
One run lasts 60 seconds: tap the blue pulses, chain combos to raise your multiplier,
grab rare gold pulses, and never touch the red decoys.

![Pulse Arena gameplay](screenshots/gameplay.png)

## Why it works at a booth

- **Understood in 5 seconds** — one verb (tap), three clearly colour-coded targets.
- **Instant hook** — 3-2-1-GO countdown under two seconds, targets on screen immediately.
- **Escalating drama** — spawn rate and decoys ramp up, a 9-second **Golden Rush** mid-run,
  and a **Sudden Death** final 10 seconds with double points.
- **Juice** — particles, shockwaves, screen shake, hit-stop, floating score text,
  combo banners, and fully procedural WebAudio sound (pitch rises with your streak).
- **Replay loop** — local booth leaderboard with player names, a "beat the booth best" target,
  a daily challenge score, and one-tap instant restart.
- **Attract mode** — after 14 idle seconds the arena demos itself behind the menu
  with a pulsing "TAP TO PLAY" banner to pull in passers-by.

## How to play

| Action | Input |
|---|---|
| Tap a pulse | Mouse click / touch tap |
| Keyboard play | Arrow keys move the crosshair, **Space** shoots |
| Pause | **P** or **Esc** (auto-pauses when the tab hides) |
| Mute | **M** or the speaker button |
| Start / play again | Button, **Space**, or **Enter** |

Scoring: pulse 100 pts (+ up to 60 speed bonus, +40 bullseye), gold pulse 300 pts,
decoy −150 pts and combo reset. Every 8-streak raises the multiplier (up to ×5).
Letting a pulse expire also breaks your streak. Final 10 seconds pay double.

## Run it

No build step, no dependencies, works offline after first load:

```bash
# any static server, e.g.
python3 -m http.server 8000
# then open http://localhost:8000
```

Or simply open `index.html` in a browser.

## Tech

- Vanilla HTML/CSS/JavaScript, Canvas 2D rendering at 60 fps, devicePixelRatio-aware.
- All artwork is drawn procedurally on canvas; all sound is synthesized with WebAudio.
  **No external assets, no copyrighted IP, no logos.**
- Leaderboard persists in `localStorage` on the booth machine.

## License

MIT — see [LICENSE](LICENSE).


## v2 tuning (24 Dec 2026)
Tiered daily targets (Bronze 6,000 / Silver 15,000 / Gold 28,000 / Legend 42,000, calibrated from real play), adaptive difficulty (target size/lifetime/speed/decoy rate follow your accuracy), moving targets, shield pickup that saves a streak once, chain-lightning bonus from gold pulses, wave announcer banners, and end-of-run rank titles (Rookie → Booth Legend) with points-to-next-rank.

## LIVE edition (online leaderboard)

This is the separate LIVE edition; the original offline booth version stays at
https://eliviafiaa-ai.github.io/pulse-arena/ untouched.

- Global leaderboard with no account and no server of ours: scores are signed
  Nostr kind-30078 events on public relays (`wss://relay.damus.io`,
  `wss://nos.lol`, `wss://relay.primal.net`), implemented in `js/nostr.js`
  (BIP-340 Schnorr, ephemeral per-device key in localStorage).
- No API key or secret is committed; the only identity is the player's own
  ephemeral device key, generated in their browser.
- Ghost rivals: the objective tracker shows the next live player to pass,
  passing someone triggers a toast/cheer, new scores feed in live, and
  `?challenge=Name:Score` links create async versus matches.
- Caveat: public relays are best-effort and scores are self-reported
  (casual booth play, not prize-grade anti-cheat).
