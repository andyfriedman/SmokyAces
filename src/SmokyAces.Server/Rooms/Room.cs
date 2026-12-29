using System.Threading.Channels;
using Microsoft.AspNetCore.SignalR;
using SmokyAces.Contracts;
using SmokyAces.Engine;
using SmokyAces.Server.Hubs;

namespace SmokyAces.Server.Rooms;

public sealed class Member
{
    public int Seat;
    public string Token = "";
    public string? ConnectionId;
    public bool Connected;
}

/// <summary>
/// One poker room. The game loop is the only writer of table state; hub calls only queue intent.
/// Every frame is built under the lock and sent through a single ordered outbox, so all players see the
/// same sequence, and the loop waits out each frame's animation time before moving on.
/// </summary>
public sealed class Room : IDisposable
{
    private static readonly string[] BotNames =
        ["Disco Dan", "Velvet Vera", "Groovy Gus", "Foxy Frankie", "Lucky Lou", "Mama Mia", "Big Ron", "Sweet Sue", "Cool Hand Carl"];

    private readonly object _gate = new();
    private readonly IHubContext<GameHub> _hub;
    private readonly Channel<(string Conn, string Method, object Payload)> _outbox =
        Channel.CreateUnbounded<(string, string, object)>(new() { SingleReader = true });
    private readonly CancellationTokenSource _cts = new();
    private readonly Member?[] _members = new Member?[Limits.Seats];
    private readonly BotBrain?[] _brains = new BotBrain?[Limits.Seats];
    private readonly List<ChatMessage> _chat = [];
    private readonly List<LogLine> _log = [];
    private readonly HashSet<int> _revealed = [];
    private readonly PokerTable _table = new();

    private TaskCompletionSource<(ActionKind, int)>? _pending;
    private int _pendingSeat = -1;
    private int _seq;
    private long _turnEndsAt;
    private string? _winner;
    private bool _loopRunning;

    public string Code { get; }
    public bool Solo { get; }
    public Phase Phase { get; private set; } = Phase.Lobby;
    public int HostSeat { get; private set; }
    public DateTime LastHumanSeen { get; private set; } = DateTime.UtcNow;

    public Room(string code, bool solo, IHubContext<GameHub> hub)
    {
        (Code, Solo, _hub) = (code, solo, hub);
        _ = Task.Run(PumpOutboxAsync);
    }

    // ---------------------------------------------------------------- membership
    public (Member? Member, string? Error) Join(string name, string connectionId)
    {
        lock (_gate)
        {
            if (Phase != Phase.Lobby) return (null, "That game has already started.");
            int seat = Array.FindIndex(_members, m => m is null);
            if (seat < 0) return (null, "The table is full.");
            var m = new Member { Seat = seat, Token = Guid.NewGuid().ToString("N"), ConnectionId = connectionId, Connected = true };
            _members[seat] = m;
            SeatPlayer(seat, UniqueName(name), bot: false);
            Log("join", $"{_table.Seats[seat].Name} sits down at the table.");
            PushSnapshot();
            return (m, null);
        }
    }

    private string UniqueName(string name)
    {
        string baseName = string.IsNullOrWhiteSpace(name) ? "Player" : name.Trim();
        if (baseName.Length > Limits.NameLength) baseName = baseName[..Limits.NameLength];
        string result = baseName;
        for (int i = 2; _table.Seats.Any(s => s.Occupied && s.Name == result); i++) result = $"{baseName} {i}";
        return result;
    }

    private void SeatPlayer(int seat, string name, bool bot)
    {
        var s = _table.Seats[seat];
        s.Occupied = true; s.Name = name; s.IsBot = bot; s.Chips = Limits.StartingChips; s.Busted = false;
        _brains[seat] = bot ? BotBrain.Create(Random.Shared) : null;
    }

    public void AddBots()
    {
        lock (_gate)
        {
            var names = BotNames.Where(n => !_table.Seats.Any(s => s.Occupied && s.Name == n)).OrderBy(_ => Random.Shared.Next()).ToList();
            for (int seat = 0; seat < Limits.Seats; seat++)
            {
                if (_members[seat] is not null || _table.Seats[seat].Occupied) continue;
                SeatPlayer(seat, names[0], bot: true);
                names.RemoveAt(0);
            }
        }
    }

    public Member? Reattach(string token, string connectionId)
    {
        lock (_gate)
        {
            var m = _members.FirstOrDefault(x => x is not null && x.Token == token);
            if (m is null) return null;
            m.ConnectionId = connectionId; m.Connected = true;
            LastHumanSeen = DateTime.UtcNow;
            Log("join", $"{_table.Seats[m.Seat].Name} is back at the table.");
            PushSnapshot(except: null, fullTo: m.Seat);
            return m;
        }
    }

    public void Disconnected(string connectionId)
    {
        lock (_gate)
        {
            var m = _members.FirstOrDefault(x => x?.ConnectionId == connectionId);
            if (m is null) return;
            m.Connected = false; m.ConnectionId = null;
            LastHumanSeen = DateTime.UtcNow;
            if (Phase != Phase.Lobby) Log("join", $"{_table.Seats[m.Seat].Name} lost their connection.");
            PushSnapshot();
        }
    }

    public void Leave(int seat)
    {
        lock (_gate)
        {
            var m = _members[seat];
            if (m is null) return;
            string name = _table.Seats[seat].Name;
            if (Phase == Phase.Lobby)
            {
                _members[seat] = null;
                _table.Seats[seat] = new Seat { Index = seat };
                if (HostSeat == seat)
                {
                    int next = Array.FindIndex(_members, x => x is not null);
                    if (next >= 0) HostSeat = next;
                }
                Log("join", $"{name} leaves the table.");
            }
            else
            {
                // a house player takes over the stack so the game can carry on
                _members[seat] = null;
                var s = _table.Seats[seat];
                s.IsBot = true; s.Name = name + " (bot)";
                _brains[seat] = BotBrain.Create(Random.Shared);
                Log("join", $"{name} leaves. A house player takes the seat.");
                if (_pendingSeat == seat) _pending?.TrySetResult(BotChoice(seat));
                if (HostSeat == seat)
                {
                    int next = Array.FindIndex(_members, x => x is not null);
                    if (next >= 0) HostSeat = next;
                }
            }
            PushSnapshot();
        }
    }

    public bool HasHumans { get { lock (_gate) return _members.Any(m => m is not null); } }
    public bool HasConnectedHumans { get { lock (_gate) return _members.Any(m => m is { Connected: true }); } }

    // ---------------------------------------------------------------- lobby / lifecycle
    public string? Start(int seat)
    {
        lock (_gate)
        {
            if (seat != HostSeat) return "Only the host can start the game.";
            if (Phase == Phase.Playing) return "The game is already underway.";
            if (Phase == Phase.GameOver) return "Use Play Again to start a new game.";
            if (_table.Seats.Count(s => s.Occupied) < 2) return "You need at least two players.";
            BeginGame();
            return null;
        }
    }

    public string? PlayAgain(int seat)
    {
        lock (_gate)
        {
            if (seat != HostSeat) return "Only the host can start a new game.";
            if (Phase != Phase.GameOver) return "The game isn't over.";
            foreach (var s in _table.Seats.Where(s => s.Occupied))
            {
                s.Chips = Limits.StartingChips; s.Busted = false; s.Folded = false; s.Hole = [];
                s.Bet = 0; s.TotalIn = 0; s.AllIn = false; s.LastAction = null; s.HandName = null; s.InHand = false;
            }
            _winner = null;
            BeginGame();
            return null;
        }
    }

    private void BeginGame()
    {
        Phase = Phase.Playing;
        _revealed.Clear();
        Log("hand", "The game begins. Everyone starts with $" + Limits.StartingChips + ".");
        if (!_loopRunning) { _loopRunning = true; _ = Task.Run(() => RunAsync(_cts.Token)); }
        PushSnapshot();
    }

    // ---------------------------------------------------------------- player input
    public void Submit(int seat, ActionKind kind, int amount)
    {
        lock (_gate)
        {
            if (_pending is not null && _pendingSeat == seat) _pending.TrySetResult((kind, amount));
        }
    }

    public void Chat(int seat, string text)
    {
        text = text.Trim();
        if (text.Length == 0) return;
        if (text.Length > Limits.ChatLength) text = text[..Limits.ChatLength];
        string sender;
        lock (_gate)
        {
            sender = _table.Seats[seat].Name;
            Post(seat, text);
        }
        // in a solo game the house players answer back
        if (Solo && !_table.Seats[seat].IsBot) _ = Task.Run(() => BotsReplyAsync(sender, text));
    }

    private void Post(int seat, string text)
    {
        var msg = new ChatMessage(_table.Seats[seat].Name, seat, text, DateTimeOffset.UtcNow.ToUnixTimeMilliseconds());
        _chat.Add(msg);
        if (_chat.Count > 60) _chat.RemoveAt(0);
        foreach (var m in _members)
            if (m?.ConnectionId is { } c) _outbox.Writer.TryWrite((c, HubNames.ChatReceived, msg));
    }

    private int _repliesInFlight;

    private async Task BotsReplyAsync(string sender, string text)
    {
        if (Interlocked.Increment(ref _repliesInFlight) > 4) { Interlocked.Decrement(ref _repliesInFlight); return; }
        try
        {
            if (Random.Shared.NextDouble() < 0.12) return;   // sometimes they just ignore you
            List<int> bots;
            lock (_gate) bots = _table.Seats.Where(s => s.Occupied && s.IsBot).Select(s => s.Index).OrderBy(_ => Random.Shared.Next()).ToList();
            if (bots.Count == 0) return;
            int count = Random.Shared.NextDouble() < 0.6 ? 1 : Math.Min(bots.Count, Random.Shared.NextDouble() < 0.7 ? 2 : 3);
            var used = new HashSet<string>();
            for (int i = 0; i < count; i++)
            {
                await Task.Delay(1200 + Random.Shared.Next(2600), _cts.Token);
                string reply = ChatBanter.Reply(text, sender, Random.Shared, used);
                lock (_gate) Post(bots[i], reply);
            }
        }
        catch (OperationCanceledException) { }
        finally { Interlocked.Decrement(ref _repliesInFlight); }
    }

    public void Error(int seat, string message)
    {
        lock (_gate)
            if (_members[seat]?.ConnectionId is { } c) _outbox.Writer.TryWrite((c, HubNames.ErrorReceived, message));
    }

    // ---------------------------------------------------------------- the game loop
    private async Task RunAsync(CancellationToken ct)
    {
        try
        {
            while (!ct.IsCancellationRequested)
            {
                await Step(() => _table.BeginHand());

                while (_table.HandInProgress && !ct.IsCancellationRequested)
                {
                    int seat = _table.ActingSeat;
                    var (kind, amount) = await ChooseAsync(seat, ct);
                    (List<GameEvent>? Events, string? Error) result = default;
                    await Step(() =>
                    {
                        result = _table.Apply(seat, kind, amount);
                        return result.Events ?? [];
                    });
                    if (result.Error is not null) { Error(seat, result.Error); continue; }
                }

                Seat? champion;
                lock (_gate) champion = _table.Champion();
                if (champion is not null)
                {
                    await Task.Delay(3500, ct);
                    lock (_gate)
                    {
                        Phase = Phase.GameOver;
                        _winner = champion.Name;
                        Log("win", $"{champion.Name} wins the game with ${champion.Chips}!");
                        PushSnapshot();
                        _loopRunning = false;
                    }
                    return;
                }
                await Task.Delay(3500, ct);
            }
        }
        catch (OperationCanceledException) { }
        catch (Exception ex)
        {
            Console.Error.WriteLine($"Room {Code} loop failed: {ex}");
        }
    }

    /// <summary>Applies a mutation, broadcasts its events as one frame, then waits for the animation to finish.</summary>
    private async Task Step(Func<List<GameEvent>> mutate)
    {
        int total;
        lock (_gate)
        {
            // ActingSeat can change inside mutate; the deadline is computed after, from the events' length.
            var events = mutate();
            if (events.Count == 0) return;
            total = events.Sum(e => e.DurationMs) + 150;
            _turnEndsAt = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds() + total + Limits.TurnSeconds * 1000;
            foreach (var e in events)
            {
                if (e.Type == "button") _revealed.Clear();
                if (e.Type == "reveal") _revealed.Add(e.Seat);
                if (e.Text is not null) AddLog(e.LogKind ?? "info", e.Text);
            }
            SendFrame(events);
        }
        await Task.Delay(total, _cts.Token);
    }

    private async Task<(ActionKind, int)> ChooseAsync(int seat, CancellationToken ct)
    {
        var s = _table.Seats[seat];
        if (s.IsBot)
        {
            await Task.Delay(900 + Random.Shared.Next(1300), ct);
            lock (_gate) return BotChoice(seat);
        }

        TaskCompletionSource<(ActionKind, int)> tcs;
        lock (_gate)
        {
            tcs = _pending = new(TaskCreationOptions.RunContinuationsAsynchronously);
            _pendingSeat = seat;
        }
        try
        {
            while (true)
            {
                bool connected;
                lock (_gate) connected = _members[seat]?.Connected ?? false;
                int wait = connected ? Math.Max(1000, (int)(_turnEndsAt - DateTimeOffset.UtcNow.ToUnixTimeMilliseconds())) : 4000;
                var done = await Task.WhenAny(tcs.Task, Task.Delay(wait, ct));
                if (done == tcs.Task) return tcs.Task.Result;
                ct.ThrowIfCancellationRequested();
                // timed out (or the player is gone): check if free, otherwise fold
                lock (_gate)
                {
                    if (_members[seat]?.Connected == true && _turnEndsAt > DateTimeOffset.UtcNow.ToUnixTimeMilliseconds()) continue;
                    Log("info", $"{s.Name} ran out of time.");
                    return _table.CanCheck(seat) ? (ActionKind.Check, 0) : (ActionKind.Fold, 0);
                }
            }
        }
        finally
        {
            lock (_gate) { _pending = null; _pendingSeat = -1; }
        }
    }

    private (ActionKind, int) BotChoice(int seat)
    {
        var brain = _brains[seat] ?? BotBrain.Create(Random.Shared);
        var (k, amt) = brain.Decide(_table, seat);
        if (k == ActionKind.Check && !_table.CanCheck(seat)) k = ActionKind.Call;
        return (k, amt);
    }

    // ---------------------------------------------------------------- views and delivery
    private void Log(string kind, string text)
    {
        AddLog(kind, text);
        // free-standing log lines ride on a snapshot frame
        SendFrame([new GameEvent { Type = "banner", DurationMs = 0, Text = null }], snapshot: true, logOnly: text, logKind: kind);
    }

    private void AddLog(string kind, string text)
    {
        _log.Add(new LogLine(kind, text));
        if (_log.Count > 150) _log.RemoveAt(0);
    }

    private void PushSnapshot(string? except = null, int fullTo = -1) => SendFrame([], snapshot: true, fullTo: fullTo);

    private void SendFrame(List<GameEvent> events, bool snapshot = false, string? logOnly = null, string? logKind = null, int fullTo = -1)
    {
        int seq = ++_seq;
        for (int seat = 0; seat < Limits.Seats; seat++)
        {
            if (_members[seat]?.ConnectionId is not { } conn) continue;
            var frame = new Frame
            {
                Seq = seq,
                Snapshot = snapshot,
                State = BuildView(seat),
                Events = snapshot && logOnly is null ? [] : FilterEvents(events, seat, logOnly, logKind),
            };
            if (seat == fullTo)
            {
                frame.LogBacklog = [.. _log];
                frame.ChatBacklog = [.. _chat];
            }
            _outbox.Writer.TryWrite((conn, HubNames.FrameReceived, frame));
        }
    }

    private static GameEvent[] FilterEvents(List<GameEvent> events, int viewer, string? logOnly, string? logKind)
    {
        if (logOnly is not null)
            return [new GameEvent { Type = "banner", DurationMs = 0, Text = logOnly, LogKind = logKind }];
        return events.Select(e => e.Type == "deal" && e.Seat != viewer
            ? new GameEvent { Type = e.Type, Seat = e.Seat, Index = e.Index, Cards = [CardCode.Hidden], DurationMs = e.DurationMs }
            : e).ToArray();
    }

    public TableView BuildView(int viewer)
    {
        var t = _table;
        var v = new TableView
        {
            Code = Code, Phase = Phase, Solo = Solo, MySeat = viewer, HostSeat = HostSeat,
            HandNumber = t.HandNumber, Stage = t.Stage.ToString(), Board = [.. t.Board],
            Pot = t.Pot, ActingSeat = t.HandInProgress ? t.ActingSeat : -1, TurnEndsAtUnixMs = _turnEndsAt,
            CurrentBet = t.CurrentBet, SmallBlind = t.SmallBlind, BigBlind = t.BigBlind, Winner = _winner,
        };
        bool inHand = t.HandInProgress;
        foreach (var s in t.Seats)
        {
            if (!s.Occupied) continue;
            int[] cards = [];
            if (s.InHand && !s.Folded && s.Hole.Length == 2 && (inHand || t.Stage == Stage.Done))
                cards = s.Index == viewer || _revealed.Contains(s.Index) ? s.Hole : [CardCode.Hidden, CardCode.Hidden];
            bool connected = s.IsBot || (_members[s.Index]?.Connected ?? false);
            v.Players[s.Index] = new PlayerView
            {
                Seat = s.Index, Name = s.Name, Chips = s.Chips, Bet = s.Bet, Folded = s.Folded, AllIn = s.AllIn,
                IsBot = s.IsBot, Connected = connected, Busted = s.Busted, InHand = s.InHand,
                IsDealer = t.Button == s.Index && t.HandNumber > 0, IsSmallBlind = t.SmallBlindSeat == s.Index && t.HandNumber > 0 && inHand,
                IsBigBlind = t.BigBlindSeat == s.Index && t.HandNumber > 0 && inHand,
                Cards = cards, LastAction = s.LastAction,
                HandName = _revealed.Contains(s.Index) ? s.HandName : null,
            };
        }
        if (inHand && t.ActingSeat == viewer)
        {
            v.ToCall = t.ToCall(viewer);
            v.CanCheck = t.CanCheck(viewer);
            v.CanRaise = t.CanRaise(viewer);
            v.MinRaiseTo = t.MinRaiseTo(viewer);
            v.MaxRaiseTo = t.MaxRaiseTo(viewer);
        }
        return v;
    }

    private async Task PumpOutboxAsync()
    {
        try
        {
            await foreach (var (conn, method, payload) in _outbox.Reader.ReadAllAsync(_cts.Token))
            {
                try { await _hub.Clients.Client(conn).SendAsync(method, payload, _cts.Token); }
                catch (OperationCanceledException) { throw; }
                catch { /* connection went away */ }
            }
        }
        catch (OperationCanceledException) { }
    }

    public void Dispose()
    {
        _cts.Cancel();
        _outbox.Writer.TryComplete();
        _cts.Dispose();
    }
}
