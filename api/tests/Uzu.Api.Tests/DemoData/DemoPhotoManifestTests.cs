using System.Text.Encodings.Web;
using System.Text.Json;
using System.Text.Json.Serialization;
using System.Text.RegularExpressions;
using Uzu.Api.Features.DemoData;
using Uzu.Api.Features.Users;

namespace Uzu.Api.Tests.DemoData;

/// <summary>The curated picture manifest (ADR 0061): its slots, computed from the built set, and its rules.</summary>
public sealed class DemoPhotoManifestTests
{
    /// <summary>Set it to a file path to write the required slots there, for curation (see the API README).</summary>
    private const string SlotsFileVariable = "UZU_DEMO_SLOTS_FILE";

    private static DemoDataSet Build(DateTimeOffset now) => DemoDataBuilder.Build(now, new HomeAreaGrid(2));

    private static IReadOnlyList<DemoSlot> Slots { get; } = Build(DateTimeOffset.UtcNow).Slots;

    private static DemoSlot First(DemoSlotKind kind) => Slots.First(s => s.Kind == kind);

    /// <summary>A valid entry for a slot.</summary>
    private static DemoPhotoEntry EntryFor(DemoSlot slot, string id = "1") => new(
        slot.Id, "wikimedia", id, $"https://upload.wikimedia.org/wikipedia/commons/{id}.jpg", $"https://commons.wikimedia.org/wiki/File:{id}.jpg",
        "Someone", "CC BY-SA 4.0", slot.Kind == DemoSlotKind.Dog ? slot.Breeds[0] : null, slot.Scene);

    private static IReadOnlyList<string> Validate(params DemoPhotoEntry[] entries) => new DemoPhotoManifest(entries).Validate(Slots);

    [Fact]
    public void Every_picture_of_the_set_that_can_be_curated_has_its_slot()
    {
        var set = Build(DateTimeOffset.UtcNow);
        var slots = set.Slots;
        var removed = set.Souvenirs.Where(s => s.RemovedAt is not null).Select(s => s.Id).ToHashSet();

        Assert.Equal(slots.Count, slots.Select(s => s.Id).Distinct().Count());
        Assert.Equal(set.Dogs.Count, slots.Count(s => s.Kind == DemoSlotKind.Dog));
        Assert.Equal(set.Users.Count - DemoPeople.DrawnAvatars.Count, slots.Count(s => s.Kind == DemoSlotKind.Member));
        Assert.Equal(DemoPeople.Covers.Count, slots.Count(s => s.Kind == DemoSlotKind.Cover));
        Assert.Equal(set.PhotoRows.Count(p => p.SouvenirId is { } id && !removed.Contains(id)), slots.Count(s => s.Kind == DemoSlotKind.Souvenir));
        Assert.Equal(DemoProfessionals.Pages.Sum(p => p.Photos.Length), slots.Count(s => s.Kind == DemoSlotKind.Page));

        Assert.Contains(slots, s => s.Id == "dog:marie-schmitt/Filou" && s.Breeds.SequenceEqual(["Border collie"]));
        Assert.Contains(slots, s => s.Id == "member:marie-schmitt");
        Assert.Contains(slots, s => s.Id == "cover:marie-schmitt");
        Assert.Contains(slots, s => s.Id == "souvenir:julie-snow:0" && s.Scene == "dog-snow" && s.Breeds.SequenceEqual(["Golden retriever"]));
        Assert.Contains(slots, s => s.Id == "page:pension-sundgau:5");
        Assert.DoesNotContain(slots, s => s.Id.StartsWith("souvenir:removed-kevin", StringComparison.Ordinal) || s.Id.StartsWith("souvenir:purged-joseph", StringComparison.Ordinal));

        // Each slot says what to look for and what it illustrates; its scene is a short kebab-case name.
        Assert.All(slots, s =>
        {
            Assert.Matches(@"\A[a-z0-9]+(-[a-z0-9]+)*\z", s.Scene);
            Assert.NotEmpty(s.Subject);
            Assert.NotEmpty(s.Text);
        });
    }

    [Fact]
    public void The_slots_do_not_depend_on_the_day_or_the_hour_of_the_generation()
    {
        static List<string> Describe(DateTimeOffset now) =>
            Build(now).Slots.Select(s => $"{s.Id}|{s.Scene}|{string.Join(",", s.Breeds)}|{s.Subject}|{s.Text}").Order(StringComparer.Ordinal).ToList();

        var times = DemoDataContentTests.GenerationTimes().ToList();
        var expected = Describe(times[0]);
        Assert.All(times.Skip(1), now => Assert.Equal(expected, Describe(now)));
    }

    [Fact]
    public void The_committed_manifest_respects_the_rules()
    {
        Assert.Empty(DemoPhotoManifest.LoadEmbedded().Validate(Slots));
    }

    [Fact(Skip = "enabled when the manifest is curated")]
    public void Every_required_slot_has_a_picture_in_the_committed_manifest()
    {
        var manifest = DemoPhotoManifest.LoadEmbedded();

        Assert.Empty(Slots.Where(s => manifest.Find(s.Id) is null).Select(s => s.Id));
    }

    [Fact]
    public void A_valid_entry_of_every_kind_of_slot_is_accepted()
    {
        var entries = Enum.GetValues<DemoSlotKind>().Select((kind, i) => EntryFor(First(kind), $"id_{i}-a")).ToArray();

        Assert.Empty(Validate(entries));
        var manifest = new DemoPhotoManifest(entries);
        Assert.All(entries, e => Assert.Equal(e, manifest.Find(e.Slot)));
        Assert.Null(manifest.Find("dog:nobody/Rex"));
    }

    [Fact]
    public void A_slot_a_picture_and_an_address_are_used_once()
    {
        var dogs = Slots.Where(s => s.Kind == DemoSlotKind.Dog).Take(2).ToList();

        Assert.Contains(Validate(EntryFor(dogs[0], "1"), EntryFor(dogs[0], "2")), p => p.Contains("slot used 2 times", StringComparison.Ordinal));
        var samePicture = Validate(EntryFor(dogs[0], "1"), EntryFor(dogs[1], "1") with { Url = null });
        Assert.Contains(samePicture, p => p.Contains("picture used 2 times", StringComparison.Ordinal));
        var sameAddress = Validate(EntryFor(dogs[0], "1"), EntryFor(dogs[1], "2") with { Url = EntryFor(dogs[0], "1").Url });
        Assert.Contains(sameAddress, p => p.Contains("address used 2 times", StringComparison.Ordinal));

        // The same identifier at two sources is two pictures, and several entries may have no address.
        Assert.Empty(Validate(
            EntryFor(dogs[0], "1") with { Source = "pixabay", Url = null, Licence = "Pixabay" },
            EntryFor(dogs[1], "1") with { Source = "openverse", Url = null }));
    }

    [Fact]
    public void An_unknown_slot_a_wrong_scene_and_a_wrong_breed_are_refused()
    {
        var dog = First(DemoSlotKind.Dog);
        var member = First(DemoSlotKind.Member);
        var souvenir = Slots.First(s => s.Kind == DemoSlotKind.Souvenir && s.Breeds.Count > 0);
        var drawn = DemoPeople.DrawnAvatars.Keys.First();

        Assert.NotEmpty(Validate(EntryFor(dog) with { Slot = "dog:marie-schmitt/Nobody" }));
        // A person with a drawn avatar has no slot: no real face can be given to them.
        Assert.NotEmpty(Validate(EntryFor(member) with { Slot = $"member:{drawn}" }));
        Assert.NotEmpty(Validate(EntryFor(dog) with { Scene = "dog-snow" }));
        Assert.NotEmpty(Validate(EntryFor(souvenir) with { Scene = "another-scene" }));

        var otherBreed = DemoBreeds.ByName.Keys.First(b => !dog.Breeds.Contains(b) && !souvenir.Breeds.Contains(b));
        Assert.NotEmpty(Validate(EntryFor(dog) with { Breed = otherBreed }));
        Assert.NotEmpty(Validate(EntryFor(dog) with { Breed = null }));
        Assert.NotEmpty(Validate(EntryFor(souvenir) with { Breed = otherBreed }));
        Assert.NotEmpty(Validate(EntryFor(member) with { Breed = otherBreed }));
        Assert.Empty(Validate(EntryFor(souvenir) with { Breed = souvenir.Breeds[0] }));
    }

    [Theory]
    [InlineData("https://upload.wikimedia.org/a.jpg", true)]
    [InlineData("https://thumb.wikimedia.org/a.jpg", true)]
    [InlineData("https://live.staticflickr.com/1/a.jpg", true)]
    [InlineData("https://cdn.stocksnap.io/a.jpg", true)]
    [InlineData("https://images.pexels.com/photos/1/a.jpeg?w=800", true)]
    [InlineData("http://upload.wikimedia.org/a.jpg", false)]
    [InlineData("https://upload.wikimedia.org:8443/a.jpg", false)]
    [InlineData("https://user@upload.wikimedia.org/a.jpg", false)]
    [InlineData("https://upload.wikimedia.org.example.org/a.jpg", false)]
    [InlineData("https://pixabay.com/a.jpg", false)]
    [InlineData("https://example.org/a.jpg", false)]
    [InlineData("file:///etc/hosts", false)]
    [InlineData("a.jpg", false)]
    public void Only_https_addresses_of_the_allowed_hosts_are_accepted(string url, bool allowed)
    {
        var entry = EntryFor(First(DemoSlotKind.Dog)) with { Url = url };

        Assert.Equal(allowed, Validate(entry).Count == 0);
        Assert.Equal(allowed, new DemoPhotoManifest([entry]).Find(entry.Slot) is not null);
    }

    [Theory]
    [InlineData("Pixabay", true)]
    [InlineData("Pexels", true)]
    [InlineData("CC0", true)]
    [InlineData("Public domain", true)]
    [InlineData("CC BY 2.0", true)]
    [InlineData("CC BY-SA 4.0", true)]
    [InlineData("CC BY-SA 3.0 de", true)]
    [InlineData("CC BY-NC 2.0", false)]
    [InlineData("CC BY-ND 3.0", false)]
    [InlineData("CC BY-NC-SA 4.0", false)]
    [InlineData("CC BY", false)]
    [InlineData("Fair use", false)]
    [InlineData("", false)]
    public void Only_the_listed_licences_are_accepted(string licence, bool allowed) =>
        Assert.Equal(allowed, Validate(EntryFor(First(DemoSlotKind.Dog)) with { Licence = licence }).Count == 0);

    [Fact]
    public void Source_identifier_page_and_author_are_checked()
    {
        var entry = EntryFor(First(DemoSlotKind.Dog));

        Assert.NotEmpty(Validate(entry with { Source = "flickr" }));
        Assert.All(new[] { "", "a b", "a.jpg", "../a", "a/b", "a\n" }, id => Assert.NotEmpty(Validate(entry with { SourceId = id })));
        Assert.NotEmpty(Validate(entry with { Source = "pixabay" })); // Pixabay forbids permanent links: pack only.
        Assert.NotEmpty(Validate(entry with { Page = "" }));
        Assert.NotEmpty(Validate(entry with { Page = "http://example.org/photo" }));
        Assert.NotEmpty(Validate(entry with { Author = " " }));
    }

    [Fact]
    public void The_manifest_is_read_from_json_with_all_its_fields_and_no_other()
    {
        const string Entry = """
            {"slot":"dog:marie-schmitt/Filou","source":"pixabay","sourceId":"42","url":null,"page":"https://pixabay.com/photos/42/",
             "author":"Someone","licence":"Pixabay","breed":"Border collie","scene":"dog-portrait"}
            """;

        var manifest = DemoPhotoManifest.Parse($"[{Entry}]");

        Assert.Empty(manifest.Validate(Slots));
        Assert.Equal("42", manifest.Find("dog:marie-schmitt/Filou")?.SourceId);
        Assert.Empty(DemoPhotoManifest.Parse("[]").Entries);
        Assert.Throws<JsonException>(() => DemoPhotoManifest.Parse($"[{Entry.Replace("\"author\":\"Someone\",", "", StringComparison.Ordinal)}]"));
        Assert.Throws<JsonException>(() => DemoPhotoManifest.Parse($"[{Entry.Replace("\"licence\"", "\"license\"", StringComparison.Ordinal)}]"));
    }

    /// <summary>
    /// The list of the pictures to curate. It is written to the file named by <c>UZU_DEMO_SLOTS_FILE</c> when that variable
    /// is set, and only serialized otherwise.
    /// </summary>
    [Fact]
    public async Task The_required_slots_can_be_written_for_curation()
    {
        var json = JsonSerializer.Serialize(Slots, new JsonSerializerOptions(JsonSerializerDefaults.Web)
        {
            WriteIndented = true,
            Encoder = JavaScriptEncoder.UnsafeRelaxedJsonEscaping,
            Converters = { new JsonStringEnumConverter(JsonNamingPolicy.CamelCase) },
        });

        Assert.Equal(Slots.Count, Regex.Matches(json, "\"id\":").Count);
        if (Environment.GetEnvironmentVariable(SlotsFileVariable) is { Length: > 0 } path)
        {
            await File.WriteAllTextAsync(path, json + "\n", TestContext.Current.CancellationToken);
        }
    }
}
