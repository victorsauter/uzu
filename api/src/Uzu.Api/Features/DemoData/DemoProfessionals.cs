using Uzu.Api.Features.Organizations;
using Uzu.Api.Features.Photos;
using Uzu.Api.Features.Walks;

namespace Uzu.Api.Features.DemoData;

/// <summary>
/// The showcase page of a demo organisation (V2 spec §4.14): an exact point, the address shown, contacts and photos. Phone
/// numbers are the fictional ones reserved by the regulator (01 99 00 xx xx), websites and e-mails sit under
/// <c>example.org</c>: nothing here reaches anyone. <see cref="Photos"/> declares one scene per photo (<see cref="DemoSlot"/>).
/// </summary>
internal sealed record DemoShowcase(
    string Key,
    DemoPlace Point,
    string AddressLabel,
    string? Phone,
    string? Website,
    string? PublicEmail,
    string[] Photos);

/// <summary>Pages of the demo organisations, one per kind at least (club, educator, kennel, other professional).</summary>
internal static class DemoProfessionals
{
    public static readonly IReadOnlyList<DemoShowcase> Pages =
    [
        new("club-sundgau", DemoPlaces.ClubGround, "Chemin du Bois, 68580 Seppois-le-Haut", "03 99 00 12 01", "https://club-canin-sundgau.example.org", "contact@club-canin-sundgau.example.org",
            ["dog-training-class", "puppy-class", "agility-course", "dog-group-walk"]),
        new("educanine-largue", DemoPlaces.DannemarieCanal, "Chemin de halage, 68210 Dannemarie", "03 99 00 12 02", "https://educanine-largue.example.org", "bonjour@educanine-largue.example.org",
            ["recall-training", "loose-leash-walk", "canal-towpath-dogs"]),
        new("pattes-ill", DemoPlaces.AltkirchRiver, "Promenade de l'Ill, 68130 Altkirch", "06 99 00 12 03", null, "hugo@pattes-ill.example.org",
            ["puppy-outdoors", "river-walk-young-dogs"]),
        new("cani-sentiers", DemoPlaces.PfetterhouseForest, "Parking de la forêt, 68480 Pfetterhouse", "06 99 00 12 04", "https://cani-sentiers.example.org", "sorties@cani-sentiers.example.org",
            ["canicross-forest", "sled-dog-harness", "forest-trail-dog", "mountain-hike-dog", "group-hike-dogs"]),
        new("pension-sundgau", new DemoPlace("Pension du Sundgau", 47.5481, 7.1587), "12 route de la Largue, 68580 Ueberstrass", "03 99 00 12 05", "https://pension-sundgau.example.org", "reservation@pension-sundgau.example.org",
            ["kennel-outdoor-run", "dogs-playing-garden", "dog-resting-bed", "countryside-house", "dog-forest-walk", "dog-food-bowls"]),
        new("poil-doux", new DemoPlace("Toilettage Poil'Doux", 47.6139, 7.2385), "5 rue des Tanneurs, 68130 Altkirch", "03 99 00 12 06", "https://poil-doux.example.org", null,
            ["dog-grooming", "dog-after-bath"]),
    ];
}

internal sealed partial class DemoDataBuilder
{
    /// <summary>
    /// Points, addresses, contacts and photos of the approved organisations. The photo rows are those of an uploaded page
    /// (the owner's drafts, attached in order); their pictures are generated at generation time (<see cref="DemoImages"/>).
    /// </summary>
    private void AddProfessionalPages()
    {
        foreach (var page in DemoProfessionals.Pages)
        {
            var organization = _organizations[page.Key];
            organization.Location = Walk.CreatePoint(page.Point.Latitude, page.Point.Longitude);
            organization.AddressLabel = page.AddressLabel;
            organization.Phone = page.Phone;
            organization.Website = page.Website;
            organization.PublicEmail = page.PublicEmail;

            var created = _set.CreatedAt[organization];
            for (var position = 0; position < page.Photos.Length; position++)
            {
                var photo = NewPhoto(organization.CreatedById!.Value, created.AddDays(2 + position), position, organizationId: organization.Id);
                var slot = new DemoSlot(
                    $"page:{page.Key}:{position}", DemoSlotKind.Page, page.Photos[position], [], organization.Name, organization.Description);
                _set.Pictures.Add(new DemoPicture(DemoImageKind.Showcase, $"{page.Key}-{position}", photo) { Slot = slot });
            }
        }
    }

    /// <summary>
    /// A photo row attached to a souvenir or an organisation. Its files are produced by the service, which fills in the names
    /// and the dimensions (<see cref="DemoImages"/>); <paramref name="createdAt"/> is when the uploader added it.
    /// </summary>
    private Photo NewPhoto(Guid uploaderId, DateTimeOffset createdAt, int position, Guid? souvenirId = null, Guid? organizationId = null)
    {
        var photo = new Photo
        {
            UploaderId = uploaderId,
            FileName = "",
            ThumbnailFileName = "",
            Position = position,
            SouvenirId = souvenirId,
            OrganizationId = organizationId,
        };
        Created(photo, createdAt);
        _set.PhotoRows.Add(photo);
        return photo;
    }
}
