using System.Text.Json;
using System.Text.RegularExpressions;

namespace Uzu.Api.Features.DemoData;

/// <summary>
/// A curated picture of the demo set (ADR 0061): the slot it fills (<see cref="DemoSlot.Id"/>), where it comes from and
/// under which licence. <see cref="Url"/> is null for a picture that only exists in the photo pack (always for
/// Pixabay, whose API forbids permanent links). <see cref="Breed"/> is the breed of the dog it shows, when that matters.
/// </summary>
public sealed record DemoPhotoEntry(
    string Slot,
    string Source,
    string SourceId,
    string? Url,
    string Page,
    string Author,
    string Licence,
    string? Breed,
    string Scene);

/// <summary>
/// The pictures chosen for the demo set, one per slot, from the embedded resource <c>demo-photos.json</c> (ADR 0061).
/// A slot without an entry gets its fallback: the drawn avatar of a person, a picture drawn by the API for the rest.
/// </summary>
public sealed partial class DemoPhotoManifest
{
    private const string ResourceName = "demo-photos.json";
    private const string Pixabay = "pixabay";

    private static readonly string[] Sources = [Pixabay, "pexels", "wikimedia", "openverse"];

    private static readonly string[] Hosts =
        ["upload.wikimedia.org", "thumb.wikimedia.org", "live.staticflickr.com", "cdn.stocksnap.io", "images.pexels.com"];

    private static readonly string[] Licences = ["Pixabay", "Pexels", "CC0", "Public domain"];

    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web)
    {
        RespectNullableAnnotations = true,
        RespectRequiredConstructorParameters = true,
        UnmappedMemberHandling = System.Text.Json.Serialization.JsonUnmappedMemberHandling.Disallow,
    };

    private readonly Dictionary<string, DemoPhotoEntry> _bySlot = [];

    public DemoPhotoManifest(IReadOnlyList<DemoPhotoEntry> entries)
    {
        Entries = entries;

        // An entry that breaks a rule of its own (source, identifier, address, licence) is never used: its slot falls back.
        foreach (var entry in entries.Where(e => ProblemsOf(e).Count == 0))
        {
            _bySlot.TryAdd(entry.Slot, entry);
        }
    }

    public IReadOnlyList<DemoPhotoEntry> Entries { get; }

    /// <summary>The entries that fill a slot: those that break no rule of their own, one per slot.</summary>
    public IReadOnlyCollection<DemoPhotoEntry> UsableEntries => _bySlot.Values;

    /// <summary>The usable entry of a slot, or null.</summary>
    public DemoPhotoEntry? Find(string slot) => _bySlot.GetValueOrDefault(slot);

    public static DemoPhotoManifest Parse(string json) =>
        new(JsonSerializer.Deserialize<List<DemoPhotoEntry>>(json, Json) ?? throw new JsonException("The demo photo manifest is not a list."));

    public static DemoPhotoManifest LoadEmbedded()
    {
        using var stream = typeof(DemoPhotoManifest).Assembly.GetManifestResourceStream(ResourceName)
            ?? throw new InvalidOperationException($"The embedded resource {ResourceName} is missing.");
        using var reader = new StreamReader(stream);
        return Parse(reader.ReadToEnd());
    }

    /// <summary>An address a picture may be downloaded from: https on one of the allowed hosts, nothing else.</summary>
    internal static bool IsAllowedAddress(string url) =>
        Uri.TryCreate(url, UriKind.Absolute, out var uri)
        && uri.Scheme == Uri.UriSchemeHttps
        && uri.IsDefaultPort
        && uri.UserInfo.Length == 0
        && Hosts.Contains(uri.Host);

    internal static bool IsAllowedLicence(string licence) => Licences.Contains(licence) || CreativeCommons().IsMatch(licence);

    /// <summary>Everything wrong with the manifest against the slots of a generated set; empty when it is valid.</summary>
    internal IReadOnlyList<string> Validate(IReadOnlyList<DemoSlot> slots)
    {
        var problems = new List<string>();
        var known = slots.ToDictionary(s => s.Id);
        foreach (var entry in Entries)
        {
            problems.AddRange(ProblemsOf(entry).Select(p => $"{entry.Slot}: {p}"));
            if (!known.TryGetValue(entry.Slot, out var slot))
            {
                problems.Add($"{entry.Slot}: unknown slot");
                continue;
            }

            if (entry.Scene != slot.Scene)
            {
                problems.Add($"{entry.Slot}: the scene is '{slot.Scene}', not '{entry.Scene}'");
            }

            // The picture of a dog shows its breed; another picture may only claim a breed of the dogs it is about.
            if (slot.Kind == DemoSlotKind.Dog ? !slot.Breeds.Contains(entry.Breed!) : entry.Breed is not null && !slot.Breeds.Contains(entry.Breed))
            {
                problems.Add($"{entry.Slot}: the breed '{entry.Breed}' does not fit ({string.Join(", ", slot.Breeds)})");
            }
        }

        problems.AddRange(Repeated(e => e.Slot, "slot"));
        problems.AddRange(Repeated(e => $"{e.Source}/{e.SourceId}", "picture"));
        problems.AddRange(Repeated(e => e.Url, "address"));
        return problems;
    }

    private IEnumerable<string> Repeated(Func<DemoPhotoEntry, string?> key, string what) =>
        Entries.Select(key).OfType<string>().GroupBy(k => k).Where(g => g.Count() > 1).Select(g => $"{g.Key}: {what} used {g.Count()} times");

    /// <summary>The rules an entry must respect whatever the set.</summary>
    private static List<string> ProblemsOf(DemoPhotoEntry entry)
    {
        var problems = new List<string>();
        if (!Sources.Contains(entry.Source))
        {
            problems.Add($"unknown source '{entry.Source}'");
        }

        // The identifier names a file of the photo pack: no separator, no dot.
        if (!Identifier().IsMatch(entry.SourceId))
        {
            problems.Add($"invalid source identifier '{entry.SourceId}'");
        }

        if (entry.Url is not null && (entry.Source == Pixabay || !IsAllowedAddress(entry.Url)))
        {
            problems.Add($"address not allowed: {entry.Url}");
        }

        if (!Uri.TryCreate(entry.Page, UriKind.Absolute, out var page) || page.Scheme != Uri.UriSchemeHttps)
        {
            problems.Add("the page of the picture is not an https address");
        }

        if (string.IsNullOrWhiteSpace(entry.Author))
        {
            problems.Add("no author");
        }

        if (!IsAllowedLicence(entry.Licence))
        {
            problems.Add($"licence not allowed: '{entry.Licence}'");
        }

        return problems;
    }

    [GeneratedRegex(@"\A[A-Za-z0-9_-]+\z")]
    private static partial Regex Identifier();

    /// <summary>« CC BY 2.0 », « CC BY-SA 4.0 », with the country of a ported licence if any; never NC or ND.</summary>
    [GeneratedRegex(@"\ACC BY(-SA)? [1-4]\.[05]( [a-z]{2,})?\z")]
    private static partial Regex CreativeCommons();
}
