# Smoky Aces: design

How the game works, and why it is built this way. For how to run it, see the [README](../README.md).

- [Goals](#goals)
- [The parts](#the-parts)
- [One turn, from click to animation](#one-turn-from-click-to-animation)
- [The poker engine](#the-poker-engine)
- [Randomness](#randomness)
- [The room](#the-room)
- [Threads and locking](#threads-and-locking)
- [The protocol](#the-protocol)
- [The client](#the-client)
- [What each player is allowed to know](#what-each-player-is-allowed-to-know)
- [When things go wrong](#when-things-go-wrong)
- [Tests](#tests)
- [Known limits](#known-limits)

## Goals

1. **The server decides everything.** It holds the deck, the turns, the chips and the clock. A browser sends what its
   player wants to do and draws what the server says happened.
2. **Everyone sees the same thing in the same order.** Dealing, betting and chip movement play as one shared sequence.
3. **No player's browser receives a card that player should not see.**
4. **The rules stand alone.** The poker engine has no network, timers or UI, so it can be tested quickly.

Not goals: real money, user accounts, saved games, or more than one server.

## The parts

```mermaid
flowchart LR
    subgraph Browser
        UI["Blazor components<br/>menu, lobby, HUD, chat"]
        GC["GameClient<br/>connection, frame queue, state"]
        TS["TableStage<br/>JS interop"]
        JS["poker.js<br/>Babylon.js table, WebAudio"]
        UI <--> GC --> TS --> JS
    end
    subgraph Server
        HUB["GameHub<br/>SignalR endpoint"]
        DIR["RoomDirectory<br/>codes, connections, sweeping"]
        ROOM["Room<br/>game loop, views, outbox"]
        ENG["PokerTable + HandEvaluator<br/>rules"]
        BOT["BotBrain, ChatBanter"]
        HUB --> DIR
        HUB --> ROOM --> ENG
        ROOM --> BOT
    end
    GC -- "actions, chat" --> HUB
    ROOM -- "frames, chat, errors" --> GC
```

| Project | Holds | Depends on |
| --- | --- | --- |
| `SmokyAces.Contracts` | Messages, hub method names, limits, card encoding | nothing |
| `SmokyAces.Engine` | `PokerTable`, `HandEvaluator`, `BotBrain` | Contracts |
| `SmokyAces.Server` | `GameHub`, `RoomDirectory`, `Room`, `ChatBanter`. Also serves the client's files | all three others |
| `SmokyAces.Client` | Blazor WebAssembly UI, and the 3D table in `wwwroot/js` | Contracts, Engine |

The client uses the engine for one thing: `HandEvaluator` names the hand you hold ("You have a Pair of Kings"). It
never decides a result.

All state is in the server's memory. There is no database.

## One turn, from click to animation

```mermaid
sequenceDiagram
    actor P as Player
    participant C as GameClient
    participant H as GameHub
    participant R as Room loop
    participant T as PokerTable
    participant O as Outbox
    R->>R: wait for the acting seat (30 s)
    P->>C: clicks Raise
    C->>H: Act(Raise, 120)
    H->>R: Submit(seat, Raise, 120)
    R->>T: Apply(seat, Raise, 120), under the lock
    T-->>R: events: bet, collect, board ...
    R->>O: one frame per player, each with that player's view
    O->>C: FrameReceived
    C->>C: play the events one by one, then show the new state
    R->>R: wait until the animations are over, then the next turn
```

The hub takes the seat from the connection, never from the message, so a client cannot act for another seat.

An action counts only while the room is waiting for that seat. One that arrives earlier, while the last frame is still
playing, is ignored. The UI avoids this by showing the buttons only after its own playback ends.

## The poker engine

`PokerTable` is a state machine for one table of four seats. `BeginHand` and `Apply` change it, and both return the
`GameEvent`s they caused.

```mermaid
stateDiagram-v2
    [*] --> Idle
    Idle --> Preflop: BeginHand
    Preflop --> Flop: betting done
    Flop --> Turn: betting done
    Turn --> River: betting done
    River --> Done: showdown
    Preflop --> Done: one player left
    Flop --> Done: one player left
    Turn --> Done: one player left
    River --> Done: one player left
    Done --> Preflop: BeginHand
```

**Starting a hand.** `BeginHand` moves the button to the next seat with chips, shuffles, deals two cards each one at a
time from the small blind, and posts the blinds. With two players the button posts the small blind and acts first
before the flop.

**Betting.** `Apply` refuses a move out of turn, an unknown action, a check facing a bet, or a raise that is too
small. Raise amounts are
"raise to" totals for the round. An amount above the player's stack becomes an all-in, and an all-in may be smaller than
the minimum raise. `Apply` returns either events or an error, and an error leaves the table unchanged.

**Moving on.** After every action `Advance` does one of three things: gives the pot to the last player left, passes the
turn to the next player who owes an action, or ends the round and deals the next street. When nobody can bet any more it
keeps dealing to the river, so an all-in produces one long frame. A card is burned before the flop, turn and river.

**Showdown and side pots.** Each seat records what it put in over the hand (`TotalIn`). The distinct totals of the
players still in split the money into layers, and each layer goes to the best hand among those who paid for it in full.
Folded players' chips stay in the layers they reached. Odd chips go to the winners nearest the left of the button.

**Ranking hands.** `HandEvaluator` tries all 21 five-card hands out of seven. Each becomes one number: the category in
the high bits, then five ranks of four bits each. A bigger number is a better hand, and equal numbers split.

**Bots.** `BotBrain` estimates its chance of winning by playing out 220 random deals from its own cards and the board.
It compares that with the pot odds, adjusted by an aggression and a looseness picked when the bot sits down, with an
occasional bluff. It reads only its own hole cards, never the deck or another player's.

## Randomness

| Used for | Source | Why |
| --- | --- | --- |
| Shuffling the deck | `RandomNumberGenerator.Shuffle` | Cards must not be predictable |
| Invite codes | `RandomNumberGenerator.GetInt32` | Codes should not be guessable from earlier ones |
| Bot decisions, delays, names and chat | `Random.Shared` | Only has to look varied, and must be safe across threads |
| Card wear, chip scatter and sounds | `Math.random` and a small seeded generator in the browser | Looks only |

**The shuffle.** Every hand starts from a full, ordered deck of 52 and shuffles it with the operating system's
cryptographic generator. `System.Random` would not do: it is not built to resist prediction, so someone who sees enough
of its output may be able to work out what comes next. The cryptographic shuffle is also unbiased, so every order is
equally likely.

**Kept apart from everything else.** The shuffle shares no generator with bots or chat, so nothing they do gives
information about the cards.

**Tests.** `PokerTable` takes an optional shuffle function so that a test can repeat a deck. The server never passes
one. There is no way to hand the table a `Random` by accident, and leaving the argument out gives the secure shuffle.

A cryptographic shuffle is needed for real-money play but is far from enough. That also takes certified and audited
randomness, a permanent record of every hand, accounts, collusion checks and a licence. This project has none of those.

## The room

A `Room` is one table and everything around it: members, bots, chat, log, timers and the game loop.

```mermaid
stateDiagram-v2
    [*] --> Lobby
    Lobby --> Playing: host starts, 2 or more seated
    Playing --> GameOver: one player has all the chips
    GameOver --> Playing: host picks Play Again
```

**Joining.** Creating a table makes a six-digit code. Up to three others join with it while the room is in the lobby. A
solo game fills the other seats with three bots and starts at once. Each member gets a random token, which is what lets
them return to the seat later.

**The loop.** `RunAsync` begins a hand, then repeats "choose, apply, send, wait" until the hand is over, and stops when
one player has everything. `Step` applies a change under the lock, sends the frame, and waits for the sum of the event
durations plus 150 ms.

**Choosing.** A bot waits 0.9 to 2.2 s and then decides. For a person the loop waits on a `TaskCompletionSource` that
`Submit` completes. When time runs out the player checks if that is free and folds if not. The 30 seconds start when the
frame's animations should have ended.

**Leaving.** In the lobby the seat is freed. During a game a bot takes over the stack, so the others can carry on. If
the host leaves, the first remaining player becomes host.

**Cleaning up.** `RoomDirectory` checks every minute and removes rooms with nobody connected, once 10 minutes have
passed since the room was made or since anyone last dropped or reconnected, whichever is later.

## Threads and locking

Several things touch a room at once: hub calls from each player, the game loop, bot chat replies and the sweeper.

- **One lock per room** (`_gate`) guards the table, members, chat and log. The loop applies every move under it. Joining,
  leaving, adding bots and Play Again also change seats, under the same lock.
- **The lock is never held across an `await`.** Waiting for animations, players and the network happens outside it.
- **One outbox per room.** Frames and chat are written to a channel while the lock is held, and a single task sends
  them. That keeps the order the same for everyone, and a slow connection never holds the lock.
- **No shared `Random`.** Bot delays and chat replies run outside the lock, and `Random` is not thread-safe. They use
  `Random.Shared`, which is. The shuffle's static generator is thread-safe too.
- **Directory maps** are `ConcurrentDictionary`, because calls for different rooms arrive together.

A few single-value reads happen outside the lock, such as the loop checking whether the acting seat is a bot. If a
player leaves at that exact moment, the loop treats the seat as disconnected and moves on after about four seconds.

## The protocol

One SignalR hub at `/pokerhub`. Names are in `HubNames`.

| Client to server | Does |
| --- | --- |
| `CreateRoom`, `JoinRoom` | Take a seat. Return a `JoinResult` with the code, token and seat, or an error |
| `Rejoin(code, token)` | Return to a seat after a reload or a dropped connection |
| `StartGame`, `PlayAgain` | Host only |
| `Act(kind, amount)` | Fold, check, call or raise |
| `SendChat(text)` | Up to 200 characters |
| `LeaveRoom` | Give up the seat |

| Server to client | Carries |
| --- | --- |
| `FrameReceived` | A `Frame`: what happened, and the state afterwards |
| `ChatReceived` | One chat message |
| `ErrorReceived` | A message for one player, such as a raise that is too small |

**Frames.** A frame has a sequence number, a list of events and a full `TableView`. Sending the whole state each time
costs a little bandwidth, but a client can always recover from the latest frame alone. A frame sent to someone who has
just reconnected also carries the recent log (up to 150 lines) and chat (up to 60 messages).

**Events.** `button`, `shuffle`, `deal`, `bet`, `fold`, `check`, `collect`, `pause`, `board`, `reveal`, `payout` and
`banner`. Each has a duration in milliseconds, which the engine sets, so pacing is decided in one place. Blinds are sent
as `bet`.

**Cards** are numbers from 0 to 51: `rank = c % 13 + 2` and `suit = c / 13`, in the order clubs, diamonds, hearts,
spades. `-1` is a face-down card.

## The client

**Playing frames.** `GameClient` queues each frame, plays its events in order on the 3D table, and only then swaps in
the new state. That is why the pot and chip counts change after the chips land. With three or more frames waiting,
playback runs at six times the speed until it catches up.

**Two ways to draw.** `playEvent` animates a change. `sync` then compares the table with the state and corrects anything
that differs. A missed or failed animation therefore fixes itself at the end of the frame, and a page reload needs no
special code: it gets a state with no events.

**The 3D table.** Blazor talks to `poker.js` through the thin `TableStage` wrapper.

| Script | Does |
| --- | --- |
| `poker.js` | Cards, chips, dealer button, turn marker, event playback, `sync` |
| `scene.js` | Room, table, lamp, props, smoke, lighting and colour |
| `layout.js` | Where everything sits. The local player is always slot 0, at the front |
| `cards.js`, `textures.js` | Draw every card, chip and surface on canvases |
| `chips.js` | Turns an amount into stacks of chips |
| `audio.js` | Synthesises every sound |

Tweens run on time, not frame counts, and have a timer as a backup, so a hidden tab still finishes its animations.

**Browser storage.** The name is kept in `localStorage`. The room code and token are in `sessionStorage`, so a reload
returns to the seat, and another tab can take a different one.

## What each player is allowed to know

`Room` builds a separate `TableView` for every player:

- Your own cards are always included until you fold.
- An opponent's cards are sent as `-1` until the showdown reveals them. This applies to the state and to `deal` events.
- Folded hands are never sent, and neither are the cards of someone who wins because everyone else folded.
- The deck and the burned cards never leave the engine.

Reading the network traffic or the browser's memory therefore shows nothing extra.

## When things go wrong

| What happens | Result |
| --- | --- |
| A connection drops | SignalR retries after 0, 1, 3, 6 and 10 s, then `Rejoin` restores the seat, log and chat |
| It is a disconnected player's turn | About 4 s, then check or fold |
| A player drops during their own turn | The turn runs to its normal deadline |
| The page is reloaded | The saved token returns the player to the seat |
| A move is not allowed | Only that player sees the error, and the turn and its deadline stay the same |
| A tab falls behind | Playback speeds up |
| WebGL is off or the 3D scene fails | A plain message says so |
| The game loop throws | The error goes to the server's error output and that table stops. Other rooms carry on |
| The server restarts | Every game is lost |

## Tests

`dotnet test` runs the engine tests:

- **Hand ranking:** order of the categories, the A-5 straight, kickers, and names.
- **Rules:** blinds, two-player order, folding, acting out of turn, unknown actions, and side pots.
- **Random play:** 200 seeded games of up to 30 hands. After every action the chips must add up, and every hand must end.
- **Shuffle:** each hand shuffles a full deck of 52 and deals from the top. The secure shuffle deals every card about
  equally often over 26,000 hands, and never the same card twice in a hand.
- **Bots:** complete hands using only legal moves.

The server and the browser client have no automated tests.

## Known limits

**Rules**
- After an all-in smaller than a full raise, a player who has already acted may raise again. Many card rooms allow only
  a call or fold there.
- If the big blind cannot cover the full amount, the others only have to match what was posted.
- The button moves to the next player with chips. There is no "dead button" rule.

**Timing**
- Clients start a frame when it arrives, not at a shared time, so screens can differ by the network delay.
- The browser does not wait out `pause` and `banner` events, so the pause before all-in cards is not seen on screen. The
  server still waits for it.
- The countdown on screen is measured by the browser and can differ a little from the server's.

**Running it**
- One server process only. Rooms live in memory, so more servers would need players routed to the right one.
- Nothing limits how many rooms one visitor creates or how many codes they try.
- It serves plain HTTP. Put HTTPS in front before using it outside a trusted network.
