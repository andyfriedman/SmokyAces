using System.Threading.Channels;
using Microsoft.AspNetCore.Components;
using Microsoft.AspNetCore.SignalR.Client;
using Microsoft.JSInterop;
using SmokyAces.Contracts;

namespace SmokyAces.Client.Services;

public sealed record LogEntry(int Id, string Kind, string Text);

/// <summary>
/// The browser's end of a seat. Frames arrive from the server in order; each is queued and played
/// event by event on the 3D table (so everybody's animations run in lockstep), and only then does the
/// HUD state catch up. If a tab falls behind, playback speeds up until it has caught up.
/// </summary>
public sealed class GameClient : IAsyncDisposable
{
    private readonly HubConnection _hub;
    private readonly TableStage _stage;
    private readonly IJSRuntime _js;
    private readonly Channel<Frame> _frames = Channel.CreateUnbounded<Frame>(new() { SingleReader = true });
    private readonly CancellationTokenSource _cts = new();
    private string? _code, _token;
    private int _logId;
    private bool _rejoining;
    private int _queued;   // frames received but not yet played

    public event Action? Changed;

    public TableView? State { get; private set; }
    public List<LogEntry> Log { get; } = [];
    public List<ChatMessage> Chat { get; } = [];
    public string? Error { get; private set; }
    public string? Banner { get; private set; }
    public int BannerId { get; private set; }
    public bool Busy { get; private set; }
    public bool Connected => _hub.State == HubConnectionState.Connected;
    public bool Muted { get; private set; }
    public bool InRoom => State is not null;
    public int MySeat => State?.MySeat ?? -1;
    public bool MyTurn => State is { } s && s.Phase == Phase.Playing && s.ActingSeat == s.MySeat && !Animating;
    public bool Animating { get; private set; }
    public PlayerView? Me => State?.Players.ElementAtOrDefault(MySeat);

    public GameClient(NavigationManager nav, TableStage stage, IJSRuntime js)
    {
        _stage = stage; _js = js;
        _hub = new HubConnectionBuilder()
            .WithUrl(nav.ToAbsoluteUri(HubNames.Path))
            .WithAutomaticReconnect([TimeSpan.Zero, TimeSpan.FromSeconds(1), TimeSpan.FromSeconds(3), TimeSpan.FromSeconds(6), TimeSpan.FromSeconds(10)])
            .Build();
        _hub.On<Frame>(HubNames.FrameReceived, f => { Interlocked.Increment(ref _queued); _frames.Writer.TryWrite(f); });
        _hub.On<ChatMessage>(HubNames.ChatReceived, m => { AddChat(m); Notify(); });
        _hub.On<string>(HubNames.ErrorReceived, m => { Error = m; Notify(); });
        _hub.Reconnected += async _ => await RejoinAsync();
        _hub.Closed += _ => { Notify(); return Task.CompletedTask; };
        _hub.Reconnecting += _ => { Notify(); return Task.CompletedTask; };
        _ = Task.Run(PumpAsync);
    }

    private void Notify() => Changed?.Invoke();

    public async Task ConnectAsync()
    {
        if (_hub.State == HubConnectionState.Disconnected) await _hub.StartAsync();
        // pick up a seat from this browser tab if there is one (page reload)
        var saved = await _js.InvokeAsync<string?>("sessionStorage.getItem", "smokyaces.seat");
        if (saved is { Length: > 0 } && saved.Split('|') is [var code, var token])
        {
            var result = await _hub.InvokeAsync<JoinResult>(HubNames.Rejoin, code, token);
            if (result.Ok) { _code = code; _token = token; }
            else await _js.InvokeVoidAsync("sessionStorage.removeItem", "smokyaces.seat");
        }
    }

    private async Task RejoinAsync()
    {
        if (_code is null || _token is null || _rejoining) return;
        _rejoining = true;
        try
        {
            var result = await _hub.InvokeAsync<JoinResult>(HubNames.Rejoin, _code, _token);
            if (!result.Ok) { await ForgetAsync(); Error = result.Error; }
        }
        finally { _rejoining = false; Notify(); }
    }

    private async Task<bool> EnterAsync(Func<Task<JoinResult>> request)
    {
        Error = null; Busy = true; Notify();
        try
        {
            await _stage.UnlockAudioAsync();
            if (!Connected) await ConnectAsync();
            var result = await request();
            if (!result.Ok) { Error = result.Error ?? "Couldn't join."; return false; }
            _code = result.Code; _token = result.Token;
            Log.Clear(); Chat.Clear();
            await _js.InvokeVoidAsync("sessionStorage.setItem", "smokyaces.seat", $"{_code}|{_token}");
            return true;
        }
        catch (Exception ex)
        {
            Error = "Couldn't reach the casino: " + ex.Message;
            return false;
        }
        finally { Busy = false; Notify(); }
    }

    public Task<bool> CreateAsync(string name, bool solo) =>
        EnterAsync(() => _hub.InvokeAsync<JoinResult>(HubNames.CreateRoom, new JoinRequest(name, null, solo)));

    public Task<bool> JoinAsync(string name, string code) =>
        EnterAsync(() => _hub.InvokeAsync<JoinResult>(HubNames.JoinRoom, new JoinRequest(name, code, false)));

    public Task StartAsync() => SafeSend(HubNames.StartGame);
    public Task PlayAgainAsync() => SafeSend(HubNames.PlayAgain);
    public Task ActAsync(ActionKind kind, int amount = 0) => SafeSend(HubNames.Act, kind, amount);
    public Task ChatAsync(string text) => SafeSend(HubNames.SendChat, text);

    private async Task SafeSend(string method, params object[] args)
    {
        try
        {
            await _hub.SendCoreAsync(method, args);
        }
        catch (Exception ex) { Error = ex.Message; Notify(); }
    }

    public async Task LeaveAsync()
    {
        try { await _hub.SendAsync(HubNames.LeaveRoom); } catch { }
        await ForgetAsync();
    }

    private async Task ForgetAsync()
    {
        _code = _token = null;
        State = null; Banner = null;
        Log.Clear(); Chat.Clear();
        await _js.InvokeVoidAsync("sessionStorage.removeItem", "smokyaces.seat");
        await _stage.ResetAsync();
        Notify();
    }

    public async Task ToggleMuteAsync()
    {
        Muted = !Muted;
        await _stage.SetMutedAsync(Muted);
        Notify();
    }

    public void ClearError() { Error = null; Notify(); }

    private void AddChat(ChatMessage m)
    {
        Chat.Add(m);
        if (Chat.Count > 100) Chat.RemoveAt(0);
    }

    private void AddLog(string kind, string text)
    {
        Log.Add(new LogEntry(++_logId, kind, text));
        if (Log.Count > 200) Log.RemoveAt(0);
    }

    // ------------------------------------------------------------ frame playback
    private async Task PumpAsync()
    {
        try
        {
            await foreach (var frame in _frames.Reader.ReadAllAsync(_cts.Token))
            {
                try { await PlayFrameAsync(frame); }
                catch (Exception ex) { Console.Error.WriteLine("Frame failed: " + ex); }
                finally { Interlocked.Decrement(ref _queued); }
            }
        }
        catch (OperationCanceledException) { }
    }

    private async Task PlayFrameAsync(Frame frame)
    {
        if (frame.LogBacklog is { } backlog)
        {
            Log.Clear();
            foreach (var l in backlog) AddLog(l.Kind, l.Text);
        }
        if (frame.ChatBacklog is { } chat)
        {
            Chat.Clear();
            foreach (var m in chat) AddChat(m);
        }

        int my = frame.State.MySeat;
        if (frame.Events.Length > 0)
        {
            Animating = true;
            foreach (var e in frame.Events)
            {
                if (e.Text is { } text)
                {
                    AddLog(e.LogKind ?? "info", text);
                    if (e.Type == "payout") ShowBanner(text);
                }
                Notify();
                // Fall behind (hidden tab, slow machine)? Fast-forward until caught up.
                double speed = Volatile.Read(ref _queued) >= 3 ? 6 : 1;
                if (e.DurationMs > 0 || e.Type is "deal" or "bet") await _stage.PlayAsync(e, my, speed);
            }
            Animating = false;
        }

        bool becameMyTurn = frame.State.ActingSeat == my && frame.State.Phase == Phase.Playing && State?.ActingSeat != my;
        State = frame.State;
        await _stage.SyncAsync(frame.State);
        if (becameMyTurn) await _stage.CueAsync("turn");
        Notify();
    }

    private void ShowBanner(string text)
    {
        Banner = text;
        int id = ++BannerId;
        _ = Task.Delay(4200).ContinueWith(_ =>
        {
            if (BannerId == id) { Banner = null; Notify(); }
        });
    }

    public async ValueTask DisposeAsync()
    {
        _cts.Cancel();
        await _hub.DisposeAsync();
    }
}
