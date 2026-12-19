using SmokyAces.Contracts;

namespace SmokyAces.Engine;

public readonly record struct HandRank(long Score, int Category, string Name);

/// <summary>Best-five-of-seven poker hand ranking.</summary>
public static class HandEvaluator
{
    public static readonly string[] CategoryNames =
        ["High Card", "Pair", "Two Pair", "Three of a Kind", "Straight", "Flush", "Full House", "Four of a Kind", "Straight Flush"];

    public static HandRank Evaluate(IReadOnlyList<int> cards)
    {
        if (cards.Count < 5) throw new ArgumentException("Need at least five cards.");
        long best = -1;
        Span<int> pick = stackalloc int[5];
        int n = cards.Count;
        for (int a = 0; a < n - 4; a++)
        for (int b = a + 1; b < n - 3; b++)
        for (int c = b + 1; c < n - 2; c++)
        for (int d = c + 1; d < n - 1; d++)
        for (int e = d + 1; e < n; e++)
        {
            pick[0] = cards[a]; pick[1] = cards[b]; pick[2] = cards[c]; pick[3] = cards[d]; pick[4] = cards[e];
            long s = Score5(pick);
            if (s > best) best = s;
        }
        return new HandRank(best, (int)(best >> 20), Describe(best));
    }

    public static long Score(IReadOnlyList<int> cards) => Evaluate(cards).Score;

    private static long Score5(ReadOnlySpan<int> cards)
    {
        Span<int> counts = stackalloc int[15];
        bool flush = true;
        int suit = CardCode.Suit(cards[0]);
        foreach (int c in cards)
        {
            counts[CardCode.Rank(c)]++;
            if (CardCode.Suit(c) != suit) flush = false;
        }

        // ranks ordered by (count desc, rank desc)
        Span<int> ordered = stackalloc int[5];
        int k = 0;
        for (int need = 4; need >= 1; need--)
            for (int r = 14; r >= 2; r--)
                if (counts[r] == need) ordered[k++] = r;

        int distinct = k;
        bool straight = false;
        int straightHigh = 0;
        if (distinct == 5)
        {
            if (ordered[0] - ordered[4] == 4) { straight = true; straightHigh = ordered[0]; }
            else if (ordered[0] == 14 && ordered[1] == 5 && ordered[4] == 2) { straight = true; straightHigh = 5; }
        }

        int cat;
        if (straight && flush) cat = 8;
        else if (counts[ordered[0]] == 4) cat = 7;
        else if (counts[ordered[0]] == 3 && counts[ordered[1]] == 2) cat = 6;
        else if (flush) cat = 5;
        else if (straight) cat = 4;
        else if (counts[ordered[0]] == 3) cat = 3;
        else if (counts[ordered[0]] == 2 && counts[ordered[1]] == 2) cat = 2;
        else if (counts[ordered[0]] == 2) cat = 1;
        else cat = 0;

        if (straight)
        {
            ordered[0] = straightHigh;
            for (int i = 1; i < 5; i++) ordered[i] = 0;
        }

        long score = (long)cat << 20;
        for (int i = 0; i < 5; i++) score |= (long)ordered[i] << (16 - 4 * i);
        return score;
    }

    private static string Plural(int rank) => rank == 6 ? "Sixes" : CardCode.RankName(rank) + "s";

    public static string Describe(long score)
    {
        int cat = (int)(score >> 20);
        int r0 = (int)((score >> 16) & 15), r1 = (int)((score >> 12) & 15);
        return cat switch
        {
            8 when r0 == 14 => "a Royal Flush",
            8 => $"a Straight Flush, {CardCode.RankName(r0)} high",
            7 => $"Four {Plural(r0)}",
            6 => $"a Full House, {Plural(r0)} over {Plural(r1)}",
            5 => $"a Flush, {CardCode.RankName(r0)} high",
            4 => $"a Straight, {CardCode.RankName(r0)} high",
            3 => $"Three {Plural(r0)}",
            2 => $"Two Pair, {Plural(r0)} and {Plural(r1)}",
            1 => $"a Pair of {Plural(r0)}",
            _ => $"{CardCode.RankName(r0)} High",
        };
    }
}
