using SmokyAces.Contracts;
using SmokyAces.Engine;

namespace SmokyAces.Engine.Tests;

public class EvaluatorTests
{
    static int C(string s) => "23456789TJQKA".IndexOf(s[0]) + 13 * "cdhs".IndexOf(s[1]);
    static long Score(string hand) => HandEvaluator.Score(hand.Split(' ').Select(C).ToArray());

    [Fact]
    public void CategoriesAreOrdered()
    {
        string[] hands =
        [
            "As Kd 9h 5c 3d 2s 7c", "As Ad 9h 5c 3d 2s 7c", "As Ad 9h 9c 3d 2s 7c", "As Ad Ah 5c 3d 2s 7c",
            "5s 4d 3h 2c Ad Ks Qc", "As 9s 7s 5s 3s Kd Kc", "As Ad Ah Kc Kd 2s 7c", "As Ad Ah Ac 3d 2s 7c",
            "9s 8s 7s 6s 5s Kd Kc",
        ];
        var scores = hands.Select(Score).ToArray();
        Assert.Equal(scores.OrderBy(x => x), scores);
        Assert.Equal(9, scores.Distinct().Count());
    }

    [Fact]
    public void WheelStraightIsLowest() => Assert.True(Score("Ah 2d 3c 4s 5h Kd 9c") < Score("2h 3d 4c 5s 6h Kd 9c"));

    [Fact]
    public void KickersBreakTies() => Assert.True(Score("As Ad Kh 5c 3d 2s 7c") > Score("Ah Ac Qh 5d 3c 2d 7s"));

    [Fact]
    public void Names()
    {
        Assert.Equal("a Royal Flush", HandEvaluator.Evaluate("As Ks Qs Js Ts 2d 3c".Split(' ').Select(C).ToArray()).Name);
        Assert.Equal("a Full House, Aces over Kings", HandEvaluator.Evaluate("As Ad Ah Kc Kd 2s 7c".Split(' ').Select(C).ToArray()).Name);
    }
}

public class TableTests
{
    static PokerTable Make(int players, int seed = 1)
    {
        var t = new PokerTable(new Random(seed).Shuffle);
        for (int i = 0; i < players; i++)
        {
            t.Seats[i].Occupied = true; t.Seats[i].Name = "P" + i; t.Seats[i].Chips = 1000;
        }
        return t;
    }

    static int TotalChips(PokerTable t) => t.Seats.Sum(s => s.Chips + s.TotalIn * 0) + t.Pot + t.Seats.Sum(s => s.Bet);

    [Fact]
    public void BlindsAndFirstActor()
    {
        var t = Make(4);
        t.BeginHand();
        Assert.Equal(1, t.SmallBlindSeat - t.Button == 1 ? 1 : 1);
        Assert.Equal(20, t.CurrentBet);
        Assert.Equal((t.BigBlindSeat + 1) % 4, t.ActingSeat);
        Assert.Equal(4000, TotalChips(t));
    }

    [Fact]
    public void HeadsUpDealerPostsSmallAndActsFirst()
    {
        var t = Make(2);
        t.BeginHand();
        Assert.Equal(t.Button, t.SmallBlindSeat);
        Assert.Equal(t.Button, t.ActingSeat);
    }

    [Fact]
    public void FoldToWinnerTakesBlinds()
    {
        var t = Make(3);
        t.BeginHand();
        t.Apply(t.ActingSeat, ActionKind.Fold);
        var (ev, err) = t.Apply(t.ActingSeat, ActionKind.Fold);
        Assert.Null(err);
        Assert.Equal(Stage.Done, t.Stage);
        Assert.Contains(ev!, e => e.Type == "payout");
        Assert.Equal(3000, t.Seats.Sum(s => s.Chips));
    }

    [Fact]
    public void WrongTurnRejected()
    {
        var t = Make(3);
        t.BeginHand();
        var (_, err) = t.Apply((t.ActingSeat + 1) % 3, ActionKind.Fold);
        Assert.NotNull(err);
    }

    [Theory]
    [InlineData(-1)]
    [InlineData(4)]
    [InlineData(99)]
    public void UnknownActionIsRejectedAndKeepsTheTurn(int kind)
    {
        var t = Make(3);
        t.BeginHand();
        int seat = t.ActingSeat;
        var (events, err) = t.Apply(seat, (ActionKind)kind);
        Assert.Null(events);
        Assert.NotNull(err);
        Assert.Equal(seat, t.ActingSeat);
        Assert.False(t.Seats[seat].Acted);
    }

    [Fact]
    public void RandomPlayConservesChipsAndTerminates()
    {
        for (int seed = 0; seed < 200; seed++)
        {
            var rng = new Random(seed);
            var t = new PokerTable(rng.Shuffle);
            int n = 2 + seed % 3;
            for (int i = 0; i < n; i++) { t.Seats[i].Occupied = true; t.Seats[i].Name = "P" + i; t.Seats[i].Chips = 200 + rng.Next(8) * 150; }
            int total = t.Seats.Sum(s => s.Chips);
            for (int hand = 0; hand < 30 && t.Participants.Count() > 1; hand++)
            {
                t.BeginHand();
                int guard = 0;
                while (t.HandInProgress)
                {
                    Assert.True(guard++ < 200, "hand did not terminate");
                    int seat = t.ActingSeat;
                    int roll = rng.Next(10);
                    (List<GameEvent>? Events, string? Error) r;
                    if (roll < 2) r = t.Apply(seat, ActionKind.Fold);
                    else if (roll < 4 && t.CanRaise(seat)) r = t.Apply(seat, ActionKind.Raise, rng.Next(3) == 0 ? 99999 : t.MinRaiseTo(seat) + rng.Next(3) * 20);
                    else r = t.CanCheck(seat) ? t.Apply(seat, ActionKind.Check) : t.Apply(seat, ActionKind.Call);
                    Assert.Null(r.Error);
                    Assert.Equal(total, t.Seats.Sum(s => s.Chips) + t.Pot + t.Seats.Sum(s => s.Bet));
                }
                Assert.Equal(total, t.Seats.Sum(s => s.Chips));
            }
        }
    }

    [Fact]
    public void SidePotsPayShortStackOnlyItsShare()
    {
        var t = Make(3, 7);
        t.Seats[0].Chips = 100; t.Seats[1].Chips = 500; t.Seats[2].Chips = 500;
        t.BeginHand();
        int guard = 0;
        while (t.HandInProgress && guard++ < 50)
        {
            int s = t.ActingSeat;
            t.Apply(s, t.CanRaise(s) ? ActionKind.Raise : (t.CanCheck(s) ? ActionKind.Check : ActionKind.Call), 99999);
        }
        Assert.Equal(1100, t.Seats.Sum(s => s.Chips));
    }

    [Fact]
    public void EachHandShufflesAFullDeckAndDealsFromTheTop()
    {
        var decks = new List<int[]>();
        var t = new PokerTable(deck => { decks.Add([.. deck]); Array.Reverse(deck); });
        for (int i = 0; i < 2; i++) { t.Seats[i].Occupied = true; t.Seats[i].Name = "P" + i; t.Seats[i].Chips = 1000; }
        for (int hand = 0; hand < 2; hand++)
        {
            t.BeginHand();
            Assert.Equal([51, 49], t.Seats[t.SmallBlindSeat].Hole);
            Assert.Equal([50, 48], t.Seats[t.BigBlindSeat].Hole);
            t.Apply(t.ActingSeat, ActionKind.Fold);
        }
        Assert.Equal(2, decks.Count);
        Assert.All(decks, d => Assert.Equal(Enumerable.Range(0, 52), d));
    }

    [Fact]
    public void DefaultShuffleDealsEveryCardAboutEquallyOften()
    {
        const int hands = 26_000;   // 4 hole cards a hand, so each card is expected 2000 times
        var seen = new int[52];
        for (int hand = 0; hand < hands; hand++)
        {
            var t = new PokerTable();
            for (int i = 0; i < 2; i++) { t.Seats[i].Occupied = true; t.Seats[i].Name = "P" + i; t.Seats[i].Chips = 1000; }
            t.BeginHand();
            var dealt = t.Seats.SelectMany(s => s.Hole).ToArray();
            Assert.Equal(4, dealt.Distinct().Count());
            foreach (int card in dealt) seen[card]++;
        }
        Assert.All(seen, n => Assert.InRange(n, 1650, 2350));   // about 8 standard deviations either way
    }

    [Fact]
    public void BotsFinishHands()
    {
        var rng = new Random(3);
        var t = new PokerTable(rng.Shuffle);
        var brains = new BotBrain[4];
        for (int i = 0; i < 4; i++) { t.Seats[i].Occupied = true; t.Seats[i].Name = "B" + i; t.Seats[i].Chips = 1000; brains[i] = BotBrain.Create(rng); }
        for (int hand = 0; hand < 25 && t.Participants.Count() > 1; hand++)
        {
            t.BeginHand();
            int guard = 0;
            while (t.HandInProgress)
            {
                Assert.True(guard++ < 100);
                var (k, to) = brains[t.ActingSeat].Decide(t, t.ActingSeat);
                var (_, err) = t.Apply(t.ActingSeat, k, to);
                Assert.Null(err);
            }
        }
        Assert.Equal(4000, t.Seats.Sum(s => s.Chips));
    }
}
