using System.Collections.Concurrent;
using System.Security.Cryptography;
using Microsoft.AspNetCore.SignalR;
using SmokyAces.Server.Hubs;

namespace SmokyAces.Server.Rooms;

public sealed class RoomDirectory(IHubContext<GameHub> hub) : BackgroundService
{
    private readonly ConcurrentDictionary<string, Room> _rooms = new();
    private readonly ConcurrentDictionary<string, (Room Room, int Seat)> _connections = new();

    public Room Create(bool solo)
    {
        for (int attempt = 0; attempt < 50; attempt++)
        {
            string code = RandomNumberGenerator.GetInt32(100000, 1000000).ToString();
            var room = new Room(code, solo, hub);
            if (_rooms.TryAdd(code, room)) return room;
            room.Dispose();
        }
        throw new InvalidOperationException("Could not allocate a room code.");
    }

    public Room? Find(string? code) => code is not null && _rooms.TryGetValue(code.Trim(), out var r) ? r : null;

    public void Bind(string connectionId, Room room, int seat) => _connections[connectionId] = (room, seat);

    public (Room Room, int Seat)? Lookup(string connectionId) =>
        _connections.TryGetValue(connectionId, out var x) ? x : null;

    public void Unbind(string connectionId) => _connections.TryRemove(connectionId, out _);

    public void Disconnected(string connectionId)
    {
        if (_connections.TryRemove(connectionId, out var x)) x.Room.Disconnected(connectionId);
    }

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        // Sweep rooms nobody has been connected to for a while
        while (!stoppingToken.IsCancellationRequested)
        {
            try { await Task.Delay(TimeSpan.FromMinutes(1), stoppingToken); }
            catch (OperationCanceledException) { return; }
            foreach (var (code, room) in _rooms)
            {
                if (!room.HasConnectedHumans && DateTime.UtcNow - room.LastHumanSeen > TimeSpan.FromMinutes(10))
                    if (_rooms.TryRemove(code, out var removed)) removed.Dispose();
            }
        }
    }
}
