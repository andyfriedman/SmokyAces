using SmokyAces.Contracts;
using SmokyAces.Server.Hubs;
using SmokyAces.Server.Rooms;

var builder = WebApplication.CreateBuilder(args);

builder.Services.AddSingleton<RoomDirectory>();
builder.Services.AddHostedService(sp => sp.GetRequiredService<RoomDirectory>());
builder.Services.AddSignalR(options =>
{
    options.KeepAliveInterval = TimeSpan.FromSeconds(10);
    options.ClientTimeoutInterval = TimeSpan.FromSeconds(30);
});

var app = builder.Build();

app.MapStaticAssets();
app.MapHub<GameHub>(HubNames.Path);
app.MapFallbackToFile("index.html");

app.Run();

public partial class Program;
