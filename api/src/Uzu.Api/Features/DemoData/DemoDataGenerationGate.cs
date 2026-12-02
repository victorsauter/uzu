namespace Uzu.Api.Features.DemoData;

/// <summary>
/// One generation of the demo data at a time in the process (ADR 0061): two at once would hold twice the pictures in memory,
/// more than a small instance has.
/// </summary>
public sealed class DemoDataGenerationGate
{
    private int _running;

    /// <summary>Takes the place; false while a generation runs. Whoever took it calls <see cref="Exit"/>.</summary>
    public bool TryEnter() => Interlocked.CompareExchange(ref _running, 1, 0) == 0;

    public void Exit() => Volatile.Write(ref _running, 0);
}
