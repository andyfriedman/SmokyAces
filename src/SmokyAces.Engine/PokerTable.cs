using System.Security.Cryptography;
using SmokyAces.Contracts;

namespace SmokyAces.Engine;

public enum Stage { Idle, Preflop, Flop, Turn, River, Done }

public sealed class Seat
{
    public int Index;
    public bool Occupied;
    public string Name = "";
    public bool IsBot;
    public int Chips;
    public int Bet;          // this betting round
    public int TotalIn;      // this hand
    public bool InHand;
    public bool Folded;
    public bool AllIn;
    public bool Acted;
    public bool Busted;
    public int[] Hole = [];
    public string? LastAction;
    public string? HandName;

    public bool Live => InHand && !Folded;
    public bool CanAct => Live && !AllIn;
}

/// <summary>
/// Pure no-limit hold 'em rules. Every mutating call returns the <see cref="GameEvent"/>s it produced so the
/// server can broadcast them for all players to animate in lockstep.
/// </summary>
public sealed class PokerTable
{
    public const int ShuffleMs = 2000;
    public const int DealMs = 300;

    private readonly Action<int[]> _shuffle;
    private int[] _deck = [];
    private int _deckPos;

    public Seat[] Seats { get; } = Enumerable.Range(0, Limits.Seats).Select(i => new Seat { Index = i }).ToArray();
    public List<int> Board { get; } = [];
    public Stage Stage { get; private set; } = Stage.Idle;
    public int Button { get; private set; } = -1;
    public int SmallBlindSeat { get; private set; } = -1;
    public int BigBlindSeat { get; private set; } = -1;
    public int HandNumber { get; private set; }
    public int Pot { get; private set; }
    public int CurrentBet { get; private set; }
    public int MinRaise { get; private set; } = Limits.BigBlind;
    public int ActingSeat { get; private set; } = -1;
    public int SmallBlind { get; } = Limits.SmallBlind;
    public int BigBlind { get; } = Limits.BigBlind;

    /// <param name="shuffle">
    /// For tests that need a repeatable deck. Leave it out in a real game: the default is a cryptographic shuffle,
    /// so the cards seen so far say nothing about the ones to come.
    /// </param>
    public PokerTable(Action<int[]>? shuffle = null) =>
        _shuffle = shuffle ?? (deck => RandomNumberGenerator.Shuffle<int>(deck));

    public int TotalPot => Pot + Seats.Sum(s => s.Bet);

    public IEnumerable<Seat> Participants => Seats.Where(s => s.Occupied && !s.Busted && s.Chips > 0);

    public bool HandInProgress => Stage is not (Stage.Idle or Stage.Done);

    private int Next(int from, Func<Seat, bool> pred)
    {
        for (int i = 1; i <= Limits.Seats; i++)
        {
            var s = Seats[(from + i + Limits.Seats) % Limits.Seats];
            if (pred(s)) return s.Index;
        }
        return -1;
    }

    // ---------- helper info for the acting player ----------
    public int ToCall(int seat) => Math.Max(0, Math.Min(CurrentBet - Seats[seat].Bet, Seats[seat].Chips));
    public bool CanCheck(int seat) => Seats[seat].Bet >= CurrentBet;
    public int MaxRaiseTo(int seat) => Seats[seat].Bet + Seats[seat].Chips;
    public int MinRaiseTo(int seat) => Math.Min(CurrentBet + MinRaise, MaxRaiseTo(seat));
    public bool CanRaise(int seat)
    {
        var s = Seats[seat];
        if (!s.CanAct || s.Chips <= CurrentBet - s.Bet) return false;
        return Seats.Any(o => o.Index != seat && o.CanAct);
    }

    // ---------- hand lifecycle ----------
    public List<GameEvent> BeginHand()
    {
        var events = new List<GameEvent>();
        var players = Participants.ToList();
        if (players.Count < 2) throw new InvalidOperationException("Need two players with chips.");

        HandNumber++;
        Board.Clear();
        Pot = 0; CurrentBet = 0; MinRaise = BigBlind;
        foreach (var s in Seats)
        {
            s.Bet = 0; s.TotalIn = 0; s.Folded = false; s.AllIn = false; s.Acted = false;
            s.Hole = []; s.LastAction = null; s.HandName = null;
            s.InHand = s.Occupied && !s.Busted && s.Chips > 0;
        }

        Button = Next(Button < 0 ? Limits.Seats - 1 : Button, s => s.InHand);
        if (players.Count == 2)
        {
            SmallBlindSeat = Button;
            BigBlindSeat = Next(Button, s => s.InHand);
        }
        else
        {
            SmallBlindSeat = Next(Button, s => s.InHand);
            BigBlindSeat = Next(SmallBlindSeat, s => s.InHand);
        }

        events.Add(new GameEvent { Type = "button", Seat = Button, DurationMs = 600, Text = $"Hand #{HandNumber}. {Seats[Button].Name} has the dealer button.", LogKind = "hand" });

        _deck = Enumerable.Range(0, 52).ToArray();
        _shuffle(_deck);
        _deckPos = 0;
        events.Add(new GameEvent { Type = "shuffle", DurationMs = ShuffleMs, Text = "The dealer shuffles the deck.", LogKind = "dealer" });

        var holes = Seats.ToDictionary(s => s.Index, _ => new List<int>());
        for (int round = 0; round < 2; round++)
        {
            int seat = SmallBlindSeat;
            for (int i = 0; i < players.Count; i++)
            {
                int card = Draw();
                holes[seat].Add(card);
                events.Add(new GameEvent { Type = "deal", Seat = seat, Index = round, Cards = [card], DurationMs = DealMs });
                seat = Next(seat, s => s.InHand);
            }
        }
        foreach (var s in Seats.Where(s => s.InHand)) s.Hole = holes[s.Index].ToArray();

        Stage = Stage.Preflop;
        PostBlind(BigBlindSeat == SmallBlindSeat ? -1 : SmallBlindSeat, SmallBlind, "small", events);
        PostBlind(BigBlindSeat, BigBlind, "big", events);
        CurrentBet = Seats.Max(s => s.Bet);

        ActingSeat = -1;
        int first = players.Count == 2 ? SmallBlindSeat : Next(BigBlindSeat, s => s.CanAct);
        if (first >= 0 && !Seats[first].CanAct) first = Next(first, s => s.CanAct);
        ActingSeat = first;
        Advance(events, startOfHand: true);
        return events;
    }

    private void PostBlind(int seat, int amount, string which, List<GameEvent> events)
    {
        if (seat < 0) return;
        var s = Seats[seat];
        int paid = Math.Min(amount, s.Chips);
        s.Chips -= paid; s.Bet += paid; s.TotalIn += paid;
        if (s.Chips == 0) s.AllIn = true;
        s.LastAction = which == "small" ? "Small blind" : "Big blind";
        events.Add(new GameEvent
        {
            Type = "bet", Seat = seat, Amount = paid, DurationMs = 520,
            Text = $"{s.Name} posts the {which} blind of ${paid}.", LogKind = "bet",
        });
    }

    private int Draw() => _deck[_deckPos++];

    // ---------- actions ----------
    /// <summary>Returns null with an error message if illegal.</summary>
    public (List<GameEvent>? Events, string? Error) Apply(int seat, ActionKind kind, int raiseTo = 0)
    {
        if (!HandInProgress || seat != ActingSeat) return (null, "It's not your turn.");
        var s = Seats[seat];
        var events = new List<GameEvent>();
        switch (kind)
        {
            case ActionKind.Fold:
                s.Folded = true; s.LastAction = "Fold";
                events.Add(new GameEvent { Type = "fold", Seat = seat, DurationMs = 550, Text = $"{s.Name} folds.", LogKind = "fold" });
                break;

            case ActionKind.Check:
                if (!CanCheck(seat)) return (null, "You can't check, there's a bet to call.");
                s.LastAction = "Check";
                events.Add(new GameEvent { Type = "check", Seat = seat, DurationMs = 400, Text = $"{s.Name} checks.", LogKind = "check" });
                break;

            case ActionKind.Call:
            {
                int amt = ToCall(seat);
                if (amt == 0) goto case ActionKind.Check;
                Put(s, amt);
                s.LastAction = s.AllIn ? "All in" : "Call";
                events.Add(new GameEvent
                {
                    Type = "bet", Seat = seat, Amount = amt, DurationMs = 650, LogKind = "bet",
                    Text = s.AllIn ? $"{s.Name} calls ${amt} and is all in!" : $"{s.Name} calls ${amt}.",
                });
                break;
            }

            case ActionKind.Raise:
            {
                if (!CanRaise(seat)) return (null, "You can't raise right now.");
                int max = MaxRaiseTo(seat);
                raiseTo = Math.Min(raiseTo, max);
                bool allIn = raiseTo == max;
                if (raiseTo <= CurrentBet) return (null, "Raise must be more than the current bet.");
                if (!allIn && raiseTo < CurrentBet + MinRaise) return (null, $"Minimum raise is to ${CurrentBet + MinRaise}.");

                int amt = raiseTo - s.Bet;
                bool opening = CurrentBet == 0;
                int increment = raiseTo - CurrentBet;
                Put(s, amt);
                if (increment >= MinRaise)
                {
                    MinRaise = increment;
                    foreach (var o in Seats) if (o.Index != seat && o.CanAct) o.Acted = false;
                }
                CurrentBet = raiseTo;
                s.LastAction = allIn ? "All in" : opening ? $"Bet ${raiseTo}" : $"Raise to ${raiseTo}";
                string verb = opening ? "bets" : "raises to";
                events.Add(new GameEvent
                {
                    Type = "bet", Seat = seat, Amount = amt, DurationMs = 700, LogKind = "bet",
                    Text = allIn ? $"{s.Name} goes ALL IN with ${raiseTo}!" : $"{s.Name} {verb} ${raiseTo}.",
                });
                break;
            }

            default:
                // the number comes straight from the client, so it can be anything
                return (null, "That's not a move you can make.");
        }
        s.Acted = true;
        Advance(events, startOfHand: false);
        return (events, null);
    }

    private static void Put(Seat s, int amount)
    {
        s.Chips -= amount; s.Bet += amount; s.TotalIn += amount;
        if (s.Chips == 0) s.AllIn = true;
    }

    // ---------- round progression ----------
    private bool NeedsAction(Seat s, int canActCount) =>
        s.CanAct && (s.Bet < CurrentBet || (!s.Acted && canActCount >= 2));

    private void Advance(List<GameEvent> events, bool startOfHand)
    {
        while (true)
        {
            var live = Seats.Where(s => s.Live).ToList();
            if (live.Count == 1)
            {
                Collect(events);
                var w = live[0];
                int won = Pot;
                w.Chips += won; Pot = 0;
                events.Add(new GameEvent
                {
                    Type = "payout", Seat = w.Index, Amount = won, DurationMs = 1300, LogKind = "win",
                    Text = $"{w.Name} wins ${won}. Everyone else folded.",
                });
                Stage = Stage.Done; ActingSeat = -1;
                FinishHand(events);
                return;
            }

            int canAct = live.Count(s => s.CanAct);
            Seat? needing = null;
            if (startOfHand && ActingSeat >= 0 && NeedsAction(Seats[ActingSeat], canAct)) needing = Seats[ActingSeat];
            else
            {
                int idx = Next(ActingSeat < 0 ? Button : ActingSeat, s => NeedsAction(s, canAct));
                if (idx >= 0) needing = Seats[idx];
            }
            startOfHand = false;
            if (needing is not null) { ActingSeat = needing.Index; return; }

            // betting round complete
            Collect(events);
            foreach (var s in Seats) { s.Bet = 0; s.Acted = false; }
            CurrentBet = 0; MinRaise = BigBlind;

            if (Stage == Stage.River) { Showdown(events); return; }

            DealBoard(events, suspense: canAct < 2);
            ActingSeat = Button; // the next loop pass finds the first player left of the button
        }
    }

    private void Collect(List<GameEvent> events)
    {
        int total = Seats.Sum(s => s.Bet);
        if (total > 0)
            events.Add(new GameEvent { Type = "collect", Amount = total, DurationMs = 700 });
        Pot += total;
        // Bets stay on the seats until the street changes so side-pot maths can use TotalIn only.
        foreach (var s in Seats) s.Bet = 0;
    }

    private void DealBoard(List<GameEvent> events, bool suspense)
    {
        Draw(); // burn
        if (suspense) events.Add(new GameEvent { Type = "pause", DurationMs = 1100 });
        switch (Stage)
        {
            case Stage.Preflop:
            {
                int[] flop = [Draw(), Draw(), Draw()];
                Board.AddRange(flop);
                Stage = Stage.Flop;
                events.Add(new GameEvent { Type = "board", Cards = flop, Index = 0, DurationMs = 1200, LogKind = "board", Text = $"The flop: {Names(flop)}." });
                break;
            }
            case Stage.Flop:
            {
                int c = Draw(); Board.Add(c); Stage = Stage.Turn;
                events.Add(new GameEvent { Type = "board", Cards = [c], Index = 3, DurationMs = 900, LogKind = "board", Text = $"The turn: {Names([c])}." });
                break;
            }
            case Stage.Turn:
            {
                int c = Draw(); Board.Add(c); Stage = Stage.River;
                events.Add(new GameEvent { Type = "board", Cards = [c], Index = 4, DurationMs = 900, LogKind = "board", Text = $"The river: {Names([c])}." });
                break;
            }
        }
    }

    private static string Names(IEnumerable<int> cards) =>
        string.Join(", ", cards.Select(c => $"{CardCode.RankName(CardCode.Rank(c))} of {new[] { "Clubs", "Diamonds", "Hearts", "Spades" }[CardCode.Suit(c)]}"));

    private void Showdown(List<GameEvent> events)
    {
        var live = Seats.Where(s => s.Live).ToList();
        var ranks = new Dictionary<int, HandRank>();
        foreach (var s in live)
        {
            var rank = HandEvaluator.Evaluate([.. s.Hole, .. Board]);
            ranks[s.Index] = rank;
            s.HandName = rank.Name;
        }

        // reveal starting left of the button
        int seat = Button;
        for (int i = 0; i < Limits.Seats; i++)
        {
            seat = (seat + 1) % Limits.Seats;
            if (!Seats[seat].Live) continue;
            events.Add(new GameEvent
            {
                Type = "reveal", Seat = seat, Cards = Seats[seat].Hole, DurationMs = 900, LogKind = "show",
                Text = $"{Seats[seat].Name} shows {ranks[seat].Name}.",
            });
        }

        // side pots from the distinct all-in levels of live players
        var levels = live.Select(s => s.TotalIn).Distinct().OrderBy(x => x).ToList();
        int prev = 0;
        var payouts = new List<(int Seat, int Amount, string Text)>();
        for (int li = 0; li < levels.Count; li++)
        {
            int cap = li == levels.Count - 1 ? int.MaxValue : levels[li];
            int amount = Seats.Sum(s => Math.Min(s.TotalIn, cap) - Math.Min(s.TotalIn, prev));
            prev = cap;
            if (amount <= 0) continue;
            var eligible = live.Where(s => s.TotalIn >= levels[li]).ToList();
            long best = eligible.Max(s => ranks[s.Index].Score);
            var winners = eligible.Where(s => ranks[s.Index].Score == best).Select(s => s.Index).ToList();
            winners = winners.OrderBy(w => (w - Button + Limits.Seats - 1) % Limits.Seats).ToList();
            int share = amount / winners.Count, odd = amount % winners.Count;
            bool uncalled = li == levels.Count - 1 && eligible.Count == 1 && levels.Count > 1;
            for (int i = 0; i < winners.Count; i++)
            {
                int got = share + (i < odd ? 1 : 0);
                var w = Seats[winners[i]];
                string with = eligible.Count > 1 ? $" with {ranks[w.Index].Name}" : "";
                string text = uncalled ? $"{w.Name} gets ${got} back, uncalled."
                    : winners.Count > 1 ? $"{w.Name} splits {(li == 0 ? "the pot" : "a side pot")} and takes ${got}{with}."
                    : li == 0 ? $"{w.Name} wins ${got}{with}."
                    : $"{w.Name} wins a ${got} side pot{with}.";
                payouts.Add((w.Index, got, text));
            }
        }

        Pot = 0;
        foreach (var p in payouts.GroupBy(p => p.Seat))
            Seats[p.Key].Chips += p.Sum(x => x.Amount);
        foreach (var p in payouts)
            events.Add(new GameEvent { Type = "payout", Seat = p.Seat, Amount = p.Amount, DurationMs = 1300, LogKind = "win", Text = p.Text });

        Stage = Stage.Done; ActingSeat = -1;
        FinishHand(events);
    }

    private void FinishHand(List<GameEvent> events)
    {
        foreach (var s in Seats)
        {
            s.Bet = 0;
            if (s.InHand && s.Chips == 0 && !s.Busted)
            {
                s.Busted = true;
                events.Add(new GameEvent { Type = "banner", Seat = s.Index, DurationMs = 500, LogKind = "out", Text = $"{s.Name} is out of chips and leaves the table." });
            }
        }
    }

    public Seat? Champion()
    {
        var left = Participants.ToList();
        return left.Count == 1 ? left[0] : null;
    }
}
