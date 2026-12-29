# Smoky Aces: 3D Texas Hold 'Em

A playable, multiplayer, 1970s back-room Texas hold 'em game.

![A solo game on the flop: three house players around the avocado felt, the flop dealt, and the HUD waiting on Cool Hand Carl](docs/screenshot.jpg)

* **Babylon.js** draws the 3D table: walnut and orange-vinyl rail, avocado felt, a swirly carpet, a hanging lamp,
  a whiskey tumbler, and an amber ashtray with a lit cigarette. The cards are procedurally drawn and deliberately worn:
  creases, scuffed corners, drink rings and yellowed edges.
* **Blazor WebAssembly** runs the UI: menu, lobby, HUD, action bar, chat and event log.
* **ASP.NET Core + SignalR** is the authoritative server. It keeps the deck, the turns and the timers.
* **WebAudio** synthesises every sound (riffle shuffle, card flicks, chips clacking and stacking, check knocks and a
  "your turn" chime). There are no audio files.

## Run it

```bash
dotnet run --project src/SmokyAces.Server  # http://localhost:5200
dotnet run --project src/SmokyAces.Server --launch-profile lan   # reachable from other machines on your network
dotnet test                                # engine tests
```

Open http://localhost:5200 and:

| Button | What it does |
| --- | --- |
| **Play Solo** | Seats you with three house players and deals straight away. |
| **Create Table** | Opens a lobby with a **6-digit invite code**. Up to 3 more players can join (4 seats). The host presses *Deal 'em!* (2+ players). |
| **Join Table** | Enter a friend's 6-digit code. |

Everyone starts with **$1000**. Blinds are $10/$20, no-limit. A player is dealt out when they run out of chips, and the
last player with chips wins. The host can then press *Play Again*.

## How it works

The full design is in [docs/DESIGN.md](docs/DESIGN.md).

```
src/SmokyAces.Contracts   shared DTOs: hub names, TableView, GameEvent, Frame
src/SmokyAces.Engine      pure poker rules: hand evaluator, betting rounds, side pots, bot AI (no I/O, unit tested)
src/SmokyAces.Server      ASP.NET Core host, SignalR GameHub, Room (the per-table game loop), RoomDirectory
src/SmokyAces.Client      Blazor WASM UI + wwwroot/js (Babylon scene, cards, chips, audio)
tests/SmokyAces.Engine.Tests
```

**Turns.** The `Room` game loop is the only thing that changes table state. It sets `ActingSeat` and waits for the
acting player's `Act` call (30 s timer: auto-check, or fold if there's a bet). Bots think for about 1-2 s and decide by
Monte-Carlo equity vs pot odds. Every frame carries the table state, so each client shows whose turn it is (glowing
ring in 3D, highlighted panel, a "Your move" chime), and the action buttons only enable for the player to act.

**Synchronised animation.** Every change is sent as a `Frame`: an ordered list of `GameEvent`s (`shuffle`, `deal`,
`bet`, `collect`, `board`, `reveal`, `payout` ...), each with a duration, plus the resulting state. All clients play the
same events in the same order, and the server waits out the frame's total duration before producing the next one.
Players see the same dealing, betting and pot-sweeping at the same time. The table shown to each player is rotated so
they sit at the front, but the events are identical. A tab that falls behind fast-forwards until it catches up. A page
reload re-attaches to the same seat (a token is kept in `sessionStorage`) and rebuilds the table from a state snapshot.

**Private information.** The server builds each player's frame separately. Opponents' hole cards are sent as `-1` until
showdown, and cards of hands that were folded are never sent.

## Notes

* If a player leaves mid-game, a house player takes over their stack. If they merely disconnect, they auto-fold on their
  turn until they return.
* Rooms with nobody connected for 10 minutes are swept away.
* Babylon.js is vendored in `src/SmokyAces.Client/wwwroot/lib/babylon` (Apache-2.0).
