using Microsoft.JSInterop;
using SmokyAces.Contracts;

namespace SmokyAces.Client.Services;

/// <summary>Thin wrapper over js/poker.js, the Babylon.js table.</summary>
public sealed class TableStage(IJSRuntime js) : IAsyncDisposable
{
    private IJSObjectReference? _module;
    public bool Ready { get; private set; }
    public string? Error { get; private set; }

    // Short, plain messages for the banner; the technical detail goes to the browser console.
    private static readonly Dictionary<string, string> Problems = new()
    {
        ["load"] = "The 3D table didn't load. Reload the page to try again.",
        ["graphics"] = "This browser has 3D graphics (WebGL) switched off, so the table can't be drawn. "
                     + "Turn WebGL on in the browser's settings, or try another browser.",
        ["other"] = "The 3D table couldn't start. Reload the page to try again, or try another browser.",
    };

    public async Task InitAsync(string canvasId)
    {
        try
        {
            _module = await js.InvokeAsync<IJSObjectReference>("import", "./js/poker.js?v=1797640014");
        }
        catch (Exception ex)
        {
            Console.Error.WriteLine("3D table didn't load: " + ex.Message);
            Error = Problems["load"];
            return;
        }
        try
        {
            var problem = await _module.InvokeAsync<string?>("init", canvasId);
            if (problem is null) Ready = true;
            else Error = Problems.GetValueOrDefault(problem, Problems["other"]);
        }
        catch (Exception ex)
        {
            Console.Error.WriteLine("3D table couldn't start: " + ex.Message);
            Error = Problems["other"];
        }
    }

    public void ClearError() => Error = null;

    private ValueTask Call(string method, params object?[] args) =>
        Ready && _module is not null ? _module.InvokeVoidAsync(method, args) : ValueTask.CompletedTask;

    public ValueTask PlayAsync(GameEvent e, int mySeat, double speed) => Call("playEvent", e, mySeat, speed);
    public ValueTask SyncAsync(TableView state) => Call("sync", state);
    public ValueTask ResetAsync() => Call("reset");
    public ValueTask SetMutedAsync(bool muted) => Call("setMuted", muted);
    public ValueTask UnlockAudioAsync() => Call("unlockAudio");
    public ValueTask CueAsync(string name) => Call("cue", name);

    public async ValueTask DisposeAsync()
    {
        if (_module is not null)
        {
            try { await _module.InvokeVoidAsync("dispose"); await _module.DisposeAsync(); } catch { }
        }
    }
}
