namespace SmokyAces.Contracts;

public static class HubNames
{
    public const string Path = "/pokerhub";

    // client -> server
    public const string CreateRoom = nameof(CreateRoom);
    public const string JoinRoom = nameof(JoinRoom);
    public const string Rejoin = nameof(Rejoin);
    public const string StartGame = nameof(StartGame);
    public const string Act = nameof(Act);
    public const string SendChat = nameof(SendChat);
    public const string LeaveRoom = nameof(LeaveRoom);
    public const string PlayAgain = nameof(PlayAgain);

    // server -> client
    public const string FrameReceived = nameof(FrameReceived);
    public const string ChatReceived = nameof(ChatReceived);
    public const string ErrorReceived = nameof(ErrorReceived);
}

public static class Limits
{
    public const int Seats = 4;               // host + up to 3 more players
    public const int StartingChips = 1000;
    public const int SmallBlind = 10;
    public const int BigBlind = 20;
    public const int CodeLength = 6;
    public const int NameLength = 16;
    public const int ChatLength = 200;
    public const int TurnSeconds = 30;
}

public enum Phase { Lobby, Playing, GameOver }

public enum ActionKind { Fold, Check, Call, Raise }

/// <summary>Cards are ints 0..51: rank = c % 13 + 2 (2..14), suit = c / 13 (0 clubs, 1 diamonds, 2 hearts, 3 spades). -1 is face down.</summary>
public static class CardCode
{
    public const int Hidden = -1;
    public static int Rank(int c) => c % 13 + 2;
    public static int Suit(int c) => c / 13;
    public static string RankName(int rank) => rank switch
    {
        14 => "Ace", 13 => "King", 12 => "Queen", 11 => "Jack", 10 => "Ten", 9 => "Nine", 8 => "Eight",
        7 => "Seven", 6 => "Six", 5 => "Five", 4 => "Four", 3 => "Three", _ => "Two",
    };
    public static string Short(int c) => c < 0 ? "??" : "23456789TJQKA"[Rank(c) - 2] + "cdhs"[Suit(c)].ToString();
}

public sealed record JoinRequest(string Name, string? Code, bool Solo);

public sealed record JoinResult(bool Ok, string? Error, string Code, string Token, int Seat);

public sealed class PlayerView
{
    public int Seat { get; set; }
    public string Name { get; set; } = "";
    public int Chips { get; set; }
    public int Bet { get; set; }
    public bool Folded { get; set; }
    public bool AllIn { get; set; }
    public bool IsBot { get; set; }
    public bool Connected { get; set; } = true;
    public bool Busted { get; set; }
    public bool InHand { get; set; }
    public bool IsDealer { get; set; }
    public bool IsSmallBlind { get; set; }
    public bool IsBigBlind { get; set; }
    public int[] Cards { get; set; } = [];
    public string? LastAction { get; set; }
    public string? HandName { get; set; }
}

public sealed class TableView
{
    public string Code { get; set; } = "";
    public Phase Phase { get; set; }
    public bool Solo { get; set; }
    public int MySeat { get; set; }
    public int HostSeat { get; set; }
    public int HandNumber { get; set; }
    public string Stage { get; set; } = "";
    public PlayerView?[] Players { get; set; } = new PlayerView?[Limits.Seats];
    public int[] Board { get; set; } = [];
    public int Pot { get; set; }
    public int ActingSeat { get; set; } = -1;
    public long TurnEndsAtUnixMs { get; set; }
    public int CurrentBet { get; set; }
    public int ToCall { get; set; }
    public int MinRaiseTo { get; set; }
    public int MaxRaiseTo { get; set; }
    public bool CanCheck { get; set; }
    public bool CanRaise { get; set; }
    public int SmallBlind { get; set; } = Limits.SmallBlind;
    public int BigBlind { get; set; } = Limits.BigBlind;
    public string? Winner { get; set; }
}

/// <summary>One thing that happens at the table. All clients play the same events in the same order for the same durations.</summary>
public sealed class GameEvent
{
    /// <summary>shuffle, button, deal, blind, bet, fold, check, collect, board, reveal, payout, turn, banner</summary>
    public string Type { get; set; } = "";
    public int Seat { get; set; } = -1;
    public int[] Cards { get; set; } = [];
    public int Amount { get; set; }
    public int Index { get; set; }
    public string? Text { get; set; }
    public string? LogKind { get; set; }
    public int DurationMs { get; set; }
}

public sealed class Frame
{
    public int Seq { get; set; }
    public bool Snapshot { get; set; }
    public GameEvent[] Events { get; set; } = [];
    public TableView State { get; set; } = new();
    /// <summary>Only on snapshots sent to someone who just (re)connected.</summary>
    public LogLine[]? LogBacklog { get; set; }
    public ChatMessage[]? ChatBacklog { get; set; }
}

public sealed record LogLine(string Kind, string Text);

public sealed record ChatMessage(string Name, int Seat, string Text, long UnixMs);
