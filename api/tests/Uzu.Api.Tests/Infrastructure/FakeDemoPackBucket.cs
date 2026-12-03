using System.Collections.Concurrent;
using Uzu.Api.Features.DemoData;

namespace Uzu.Api.Tests.Infrastructure;

/// <summary>
/// Stands in for the bucket that holds the demo photo pack: objects in memory, listed page by page, with the failures and the
/// delays a test asks for.
/// </summary>
public sealed class FakeDemoPackBucket : IDemoPackBucket
{
    private int _reading;

    public ConcurrentDictionary<string, byte[]> Objects { get; } = new();

    /// <summary>Keys listed that are gone when they are read.</summary>
    public HashSet<string> Vanished { get; } = [];

    public int PageSize { get; set; } = 1000;

    /// <summary>Every listing asked for: the prefix and the continuation.</summary>
    public ConcurrentQueue<(string Prefix, string? Continuation)> Listings { get; } = new();

    /// <summary>Every read asked for, by key.</summary>
    public ConcurrentQueue<string> Reads { get; } = new();

    /// <summary>The failure of a listing, from its number (1 for the first); null to answer.</summary>
    public Func<int, Exception?>? ListingFailure { get; set; }

    /// <summary>The failure of a read, from the key and the number of its reads (1 for the first); null to answer.</summary>
    public Func<string, int, Exception?>? ReadFailure { get; set; }

    /// <summary>Awaited before a listing or a read is answered: a slow storage.</summary>
    public Func<CancellationToken, Task>? Delay { get; set; }

    /// <summary>The content of an object, when it must not simply be its bytes.</summary>
    public Func<string, byte[], Stream>? Open { get; set; }

    /// <summary>The most reads seen at the same time.</summary>
    public int MostReadsAtOnce { get; private set; }

    public async Task<DemoPackPage> ListAsync(string prefix, string? continuation, CancellationToken cancellationToken)
    {
        Listings.Enqueue((prefix, continuation));
        var number = Listings.Count;
        if (Delay is { } delay)
        {
            await delay(cancellationToken);
        }

        if (ListingFailure?.Invoke(number) is { } failure)
        {
            throw failure;
        }

        var keys = Objects.Keys.Where(k => k.StartsWith(prefix, StringComparison.Ordinal)).Order(StringComparer.Ordinal)
            .Where(k => continuation is null || string.CompareOrdinal(k, continuation) > 0)
            .ToList();
        var page = keys.Take(PageSize).ToList();
        return new DemoPackPage(page, keys.Count > page.Count ? page[^1] : null);
    }

    public async Task<Stream?> OpenReadAsync(string key, CancellationToken cancellationToken)
    {
        Reads.Enqueue(key);
        var number = Reads.Count(k => k == key);
        var now = Interlocked.Increment(ref _reading);
        lock (Reads)
        {
            MostReadsAtOnce = Math.Max(MostReadsAtOnce, now);
        }

        try
        {
            if (Delay is { } delay)
            {
                await delay(cancellationToken);
            }

            if (ReadFailure?.Invoke(key, number) is { } failure)
            {
                throw failure;
            }

            if (Vanished.Contains(key) || !Objects.TryGetValue(key, out var content))
            {
                return null;
            }

            return Open?.Invoke(key, content) ?? new MemoryStream(content, writable: false);
        }
        finally
        {
            Interlocked.Decrement(ref _reading);
        }
    }
}
