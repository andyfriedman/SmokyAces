using SmokyAces.Contracts;

namespace SmokyAces.Engine;

/// <summary>A simple equity-driven opponent. Each bot gets its own temperament so the table feels varied.</summary>
public sealed class BotBrain(Random rng, double aggression, double looseness)
{
    public double Aggression { get; } = aggression;
    public double Looseness { get; } = looseness;

    public static BotBrain Create(Random rng) => new(rng, 0.7 + rng.NextDouble() * 0.7, 0.85 + rng.NextDouble() * 0.3);

    public (ActionKind Kind, int RaiseTo) Decide(PokerTable t, int seat)
    {
        var me = t.Seats[seat];
        int toCall = t.ToCall(seat);
        int pot = t.TotalPot;
        int opponents = t.Seats.Count(s => s.Index != seat && s.Live);
        double equity = Equity(me.Hole, t.Board, opponents, 220);
        double fair = 1.0 / (opponents + 1);
        double strength = equity / fair;            // 1.0 = an average hand for this table size
        double potOdds = toCall == 0 ? 0 : (double)toCall / (pot + toCall);

        bool canRaise = t.CanRaise(seat);
        double r = rng.NextDouble();

        if (toCall == 0)
        {
            double betChance = Math.Clamp((strength - 1.15) * 0.55 * Aggression, 0, 0.95);
            if (strength < 1.0) betChance = 0.07 * Aggression;     // occasional bluff
            if (canRaise && r < betChance) return (ActionKind.Raise, RaiseSize(t, seat, pot, strength));
            return (ActionKind.Check, 0);
        }

        // facing a bet
        double needed = potOdds / Looseness;
        if (canRaise && strength > 1.9 && r < 0.45 * Aggression)
            return (ActionKind.Raise, RaiseSize(t, seat, pot, strength));
        if (equity >= needed * 1.05 || (toCall <= t.BigBlind && strength > 0.8) || r < 0.04)
            return (ActionKind.Call, 0);
        return (ActionKind.Fold, 0);
    }

    private int RaiseSize(PokerTable t, int seat, int pot, double strength)
    {
        double frac = 0.4 + Math.Min(strength - 1, 1.5) * 0.3 + rng.NextDouble() * 0.25;
        int target = t.CurrentBet + Math.Max(t.MinRaise, (int)(pot * frac));
        target = target / 10 * 10;
        int max = t.MaxRaiseTo(seat);
        target = Math.Clamp(target, t.MinRaiseTo(seat), max);
        if (target >= max * 0.6) target = max;
        return target;
    }

    public double Equity(int[] hole, IReadOnlyList<int> board, int opponents, int iterations)
    {
        if (opponents <= 0) return 1;
        var known = new HashSet<int>(hole.Concat(board));
        var remaining = Enumerable.Range(0, 52).Where(c => !known.Contains(c)).ToArray();
        double wins = 0;
        var cards = new int[7];
        var oppHands = new int[opponents][];
        for (int it = 0; it < iterations; it++)
        {
            int need = 5 - board.Count + opponents * 2;
            // partial Fisher-Yates
            for (int i = 0; i < need; i++)
            {
                int j = i + rng.Next(remaining.Length - i);
                (remaining[i], remaining[j]) = (remaining[j], remaining[i]);
            }
            var full = new List<int>(board);
            int k = 0;
            while (full.Count < 5) full.Add(remaining[k++]);
            for (int o = 0; o < opponents; o++) oppHands[o] = [remaining[k++], remaining[k++]];

            long mine = HandEvaluator.Score([.. hole, .. full]);
            long bestOpp = 0; int ties = 0;
            for (int o = 0; o < opponents; o++)
            {
                long s = HandEvaluator.Score([.. oppHands[o], .. full]);
                if (s > bestOpp) { bestOpp = s; ties = 1; }
                else if (s == bestOpp) ties++;
            }
            if (mine > bestOpp) wins += 1;
            else if (mine == bestOpp) wins += 1.0 / (ties + 1);
        }
        return wins / iterations;
    }
}
