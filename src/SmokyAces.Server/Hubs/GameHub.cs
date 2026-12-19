using Microsoft.AspNetCore.SignalR;
using SmokyAces.Contracts;
using SmokyAces.Server.Rooms;

namespace SmokyAces.Server.Hubs;

public sealed class GameHub(RoomDirectory rooms) : Hub
{
    public JoinResult CreateRoom(JoinRequest request)
    {
        Leave();
        var room = rooms.Create(request.Solo);
        var (member, error) = room.Join(request.Name, Context.ConnectionId);
        if (member is null) return new JoinResult(false, error, "", "", -1);
        rooms.Bind(Context.ConnectionId, room, member.Seat);
        if (request.Solo)
        {
            room.AddBots();
            room.Start(member.Seat);
        }
        return new JoinResult(true, null, room.Code, member.Token, member.Seat);
    }

    public JoinResult JoinRoom(JoinRequest request)
    {
        string code = (request.Code ?? "").Trim();
        if (code.Length != Limits.CodeLength || !code.All(char.IsAsciiDigit))
            return new JoinResult(false, "Invite codes are 6 digits.", "", "", -1);
        var room = rooms.Find(code);
        if (room is null) return new JoinResult(false, "No game found with that code.", "", "", -1);
        Leave();
        var (member, error) = room.Join(request.Name, Context.ConnectionId);
        if (member is null) return new JoinResult(false, error, "", "", -1);
        rooms.Bind(Context.ConnectionId, room, member.Seat);
        return new JoinResult(true, null, room.Code, member.Token, member.Seat);
    }

    public JoinResult Rejoin(string code, string token)
    {
        var room = rooms.Find(code);
        var member = room?.Reattach(token, Context.ConnectionId);
        if (room is null || member is null) return new JoinResult(false, "That game is no longer available.", "", "", -1);
        rooms.Bind(Context.ConnectionId, room, member.Seat);
        return new JoinResult(true, null, room.Code, token, member.Seat);
    }

    public async Task StartGame()
    {
        if (rooms.Lookup(Context.ConnectionId) is { } x && x.Room.Start(x.Seat) is { } error)
            await Clients.Caller.SendAsync(HubNames.ErrorReceived, error);
    }

    public async Task PlayAgain()
    {
        if (rooms.Lookup(Context.ConnectionId) is { } x && x.Room.PlayAgain(x.Seat) is { } error)
            await Clients.Caller.SendAsync(HubNames.ErrorReceived, error);
    }

    public void Act(ActionKind kind, int amount)
    {
        if (rooms.Lookup(Context.ConnectionId) is { } x) x.Room.Submit(x.Seat, kind, amount);
    }

    public void SendChat(string text)
    {
        if (rooms.Lookup(Context.ConnectionId) is { } x && text is not null) x.Room.Chat(x.Seat, text);
    }

    public void LeaveRoom() => Leave();

    private void Leave()
    {
        if (rooms.Lookup(Context.ConnectionId) is { } x)
        {
            rooms.Unbind(Context.ConnectionId);
            x.Room.Leave(x.Seat);
        }
    }

    public override Task OnDisconnectedAsync(Exception? exception)
    {
        rooms.Disconnected(Context.ConnectionId);
        return base.OnDisconnectedAsync(exception);
    }
}
