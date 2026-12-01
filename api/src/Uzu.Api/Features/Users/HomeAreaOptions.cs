using Microsoft.Extensions.Options;

namespace Uzu.Api.Features.Users;

/// <summary>Grid of the approximate areas (spec §4.2, ADR 0047), read from the <c>HomeArea</c> section.</summary>
public sealed class HomeAreaOptions
{
    public const string SectionName = "HomeArea";

    public const double MinCellSizeKm = 1;
    public const double MaxCellSizeKm = 10;

    /// <summary>
    /// Side of a grid cell, in kilometres, from 1 to 10. Changing it only affects later writes: stored centres stay those
    /// of the old grid, since the received points no longer exist.
    /// </summary>
    public double CellSizeKm { get; set; } = 2;
}

/// <summary>
/// Map defaults, read from the <c>Map</c> section: the reader's point when the request gives no position and the reader
/// has no area (spec §3.4, §4.8). Used by the feed and the map (tasks 46 and 59).
/// </summary>
public sealed class MapOptions
{
    public const string SectionName = "Map";

    /// <summary>Seppois-le-Haut, the pilot village; same point as the mobile app's default centre.</summary>
    public double DefaultLatitude { get; set; } = 47.5339;

    public double DefaultLongitude { get; set; } = 7.1844;
}

public static class HomeAreaSetup
{
    /// <summary>
    /// Registers the grid options (cell size brought back into [1, 10] km, never refused), the map defaults (brought
    /// back into the valid ranges of latitude and longitude) and the grid itself. Both are read at startup, so that an
    /// unreadable value (<c>HomeArea:CellSizeKm=abc</c>) prevents the start instead of failing the first request.
    /// </summary>
    public static IServiceCollection AddUzuHomeArea(this IServiceCollection services)
    {
        services.AddOptions<HomeAreaOptions>()
            .BindConfiguration(HomeAreaOptions.SectionName)
            .PostConfigure(options => options.CellSizeKm = double.IsFinite(options.CellSizeKm)
                ? Math.Clamp(options.CellSizeKm, HomeAreaOptions.MinCellSizeKm, HomeAreaOptions.MaxCellSizeKm)
                : new HomeAreaOptions().CellSizeKm)
            .ValidateOnStart();
        services.AddOptions<MapOptions>()
            .BindConfiguration(MapOptions.SectionName)
            .PostConfigure(options =>
            {
                var defaults = new MapOptions();
                options.DefaultLatitude = double.IsFinite(options.DefaultLatitude) ? Math.Clamp(options.DefaultLatitude, -90, 90) : defaults.DefaultLatitude;
                options.DefaultLongitude = double.IsFinite(options.DefaultLongitude) ? Math.Clamp(options.DefaultLongitude, -180, 180) : defaults.DefaultLongitude;
            })
            .ValidateOnStart();
        services.AddSingleton(provider => new HomeAreaGrid(provider.GetRequiredService<IOptions<HomeAreaOptions>>().Value.CellSizeKm));
        return services;
    }
}
