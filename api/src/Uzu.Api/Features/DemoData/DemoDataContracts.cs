namespace Uzu.Api.Features.DemoData;

public sealed record GenerateDemoDataRequest
{
    /// <summary>Fetches the pictures (true by default): the curated photos of the manifest and the drawn avatar of everyone without one; a picture that is not fetched is drawn by the API, so everyone has one either way. False keeps the generation offline. Never makes the generation fail.</summary>
    public bool Photos { get; init; } = true;
}

public enum DemoAccountKind
{
    Owner,
    Educator,
}

/// <summary>A demo account to sign in as, through <c>POST /auth/dev</c> with its <see cref="Subject"/>.</summary>
/// <param name="Kind"><c>Educator</c> for the owner or an educator of an organisation, <c>Owner</c> otherwise.</param>
/// <param name="OrganizationName">The organisation an educator runs or works for; null for owners.</param>
/// <param name="ShowcaseTag">French line saying what the account shows best, for the few accounts listed first; null for the others.</param>
/// <param name="PhotoThumbnailUrl">The small variant of the avatar (WebP, short side 256 px); null without avatar, or until produced.</param>
/// <param name="PhotoPlaceholder">ThumbHash of the avatar, standard Base64; null when there is none.</param>
public sealed record DemoAccountResponse(
    string Subject,
    string DisplayName,
    string? PhotoUrl,
    DemoAccountKind Kind,
    IReadOnlyList<string> DogNames,
    string? OrganizationName,
    string? ShowcaseTag,
    string? PhotoThumbnailUrl,
    string? PhotoPlaceholder);

/// <summary>What the demo accounts own: walks they organise, registrations and messages they wrote…</summary>
public sealed record DemoDataCounts(
    int Owners,
    int Educators,
    int Dogs,
    int Organizations,
    int Walks,
    int UpcomingWalks,
    int PastWalks,
    int Registrations,
    int Messages,
    int Blocks,
    int Reports,
    int Photos);

public sealed record DemoDataStatusResponse(bool Exists, DemoDataCounts Counts, IReadOnlyList<DemoAccountResponse> Accounts);

/// <param name="PhotosStored">Pictures fetched (photo pack or download) and stored by this generation; the ones the API draws are not counted.</param>
/// <param name="PhotosFailed">Pictures that had a source and could not be fetched (network error, timeout, invalid image, missing file), drawn by the API instead; the generation succeeds anyway.</param>
public sealed record DemoDataGenerationResponse(DemoDataCounts Counts, bool PhotosRequested, int PhotosStored, int PhotosFailed);

/// <param name="Entries">Pictures listed in the manifest.</param>
/// <param name="Found">Those among them whose file is in the configured photo pack (local folder or bucket); their content is not checked.</param>
public sealed record DemoPhotoPackResponse(int Entries, int Found);
