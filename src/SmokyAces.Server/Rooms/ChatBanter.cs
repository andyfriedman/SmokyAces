namespace SmokyAces.Server.Rooms;

/// <summary>Canned 1970s poker-room banter for the house players, picked by what was said.</summary>
public static class ChatBanter
{
    private static readonly (string[] Keys, string[] Lines)[] Topics =
    [
        (["hi", "hello", "hey", "howdy", "yo ", "sup", "evening"],
            ["Well hey there, {0}! Pull up a chair.", "Evenin', {0}. Hope you brought your wallet.", "Hey, hey. Welcome to the back room.", "Hello yourself, {0}."]),
        (["gg", "good game", "well played", "nice hand", "nice one", "wp"],
            ["Thanks, sugar. The night is young.", "Aw, you're sweet. Still taking your chips, though.", "Likewise, {0}. Dealer, pour me another.", "Easy come, easy go, man."]),
        (["bluff", "bluffing"],
            ["Bluffing? Me? I'm an honest man, {0}.", "That's what a bluffer would say.", "Ha! You'll never know, baby.", "I got a poker face like a brick wall."]),
        (["all in", "all-in", "shove"],
            ["Ooh, big talk. Put your chips where your mouth is.", "All in? Now we're cookin'.", "Careful, {0}, I might just call that.", "Bold. I like bold."]),
        (["fold", "folding"],
            ["Smart move. Live to fight another hand.", "Folding already? Don't be shy.", "Wise choice, {0}."]),
        (["raise", "call", "check"],
            ["You do your thing, {0}, I'll do mine.", "The pot's gettin' juicy, huh?", "Keep it comin'."]),
        (["luck", "lucky"],
            ["Luck's a lady, and tonight she's sittin' on my lap.", "Ain't luck, {0}. It's skill. And a little luck.", "I'd rather be lucky than good. Today I'm both."]),
        (["whiskey", "whisky", "drink", "bar", "beer"],
            ["Amen to that. Somebody top me off.", "Whiskey's the only honest thing in this room.", "Pour one for me too, {0}."]),
        (["smoke", "cigarette", "ash"],
            ["Mind the ashtray, man. That's my lucky one.", "Smoke 'em if you got 'em.", "This room could use a window, huh?"]),
        (["music", "song", "disco"],
            ["Somebody put on some Stevie Wonder.", "Turn up the groove, man!", "Disco ain't dead. It just plays in the back room."]),
        (["cheat", "rigged"],
            ["Rigged? Take it up with the dealer, {0}.", "Easy now. This is a respectable establishment.", "Sore loser alert!"]),
        (["bye", "later", "leaving", "gotta go"],
            ["Don't go away mad, {0}.", "Leavin' so soon? The night's still young.", "Catch you on the flip side."]),
    ];

    private static readonly string[] Questions =
    [
        "Now that's a question for after the river, {0}.", "Beats me, man. I just play the cards.", "Ask me again after this hand.",
        "Hmm. I'd have to see your hole cards first.", "Depends. What's in your hand?",
    ];

    private static readonly string[] Generic =
    [
        "Groovy.", "Cool, cool.", "Deal the cards, man.", "You talk a lot for a guy with that hand, {0}.", "Keep talkin'. I'm reading you like a book.",
        "Far out.", "Ha! Right on.", "Is that so?", "Mmm-hmm.", "Ante up and shut up. Just kidding, {0}.", "I've heard better lines at the bus station.",
        "You're a character, {0}.", "That's the spirit.", "Tell it to the dealer.",
    ];

    public static string Reply(string text, string sender, Random rng, HashSet<string> used)
    {
        string lower = " " + text.ToLowerInvariant() + " ";
        string[]? pool = null;
        foreach (var (keys, lines) in Topics)
            if (keys.Any(lower.Contains)) { pool = lines; break; }
        pool ??= text.Contains('?') ? Questions : Generic;

        // avoid two bots saying the same thing
        var fresh = pool.Where(l => !used.Contains(l)).ToArray();
        if (fresh.Length == 0) fresh = Generic.Where(l => !used.Contains(l)).ToArray();
        string line = fresh[rng.Next(fresh.Length)];
        used.Add(line);
        return string.Format(line, sender);
    }
}
