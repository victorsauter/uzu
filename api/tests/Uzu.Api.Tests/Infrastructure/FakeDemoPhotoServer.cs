using System.Collections.Concurrent;
using System.Net;
using Uzu.Api.Features.DemoData;

namespace Uzu.Api.Tests.Infrastructure;

/// <summary>
/// Stands in for the photo sources of the demo data (DiceBear, the hosts of the curated pictures): tests never
/// use the network. By default every request fails like an unreachable network; a test sets
/// <see cref="Respond"/> to serve images, and fills <see cref="Manifest"/> with its own curated pictures (empty by default).
/// </summary>
public sealed class FakeDemoPhotoServer
{
    public ConcurrentQueue<HttpRequestMessage> Requests { get; } = new();

    public Func<HttpRequestMessage, HttpResponseMessage> Respond { get; set; } = Unreachable;

    /// <summary>Awaited before a request is answered: a slow source.</summary>
    public Func<HttpRequestMessage, CancellationToken, Task>? Delay { get; set; }

    /// <summary>The curated pictures of the host's manifest.</summary>
    public List<DemoPhotoEntry> Manifest { get; } = [];

    public void Reset()
    {
        Requests.Clear();
        Manifest.Clear();
        Respond = Unreachable;
        Delay = null;
    }

    /// <summary>A new primary handler per client: the HTTP client factory disposes handlers it rotates.</summary>
    public HttpMessageHandler CreateHandler() => new Handler(this);

    public static HttpResponseMessage Unreachable(HttpRequestMessage request) =>
        throw new HttpRequestException("The network is not available in tests.");

    public static HttpResponseMessage Image(byte[] bytes, string contentType = "image/png") =>
        new(HttpStatusCode.OK) { Content = new ByteArrayContent(bytes) { Headers = { { "Content-Type", contentType } } } };

    private sealed class Handler(FakeDemoPhotoServer server) : HttpMessageHandler
    {
        protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
        {
            server.Requests.Enqueue(request);
            if (server.Delay is { } delay)
            {
                await delay(request, cancellationToken);
            }

            return server.Respond(request);
        }
    }
}
