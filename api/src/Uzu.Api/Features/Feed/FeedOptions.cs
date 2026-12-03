namespace Uzu.Api.Features.Feed;

/// <summary>Feed settings (<c>Feed</c> section, V2 spec §3.4, §4.8).</summary>
public sealed class FeedOptions
{
    public const string SectionName = "Feed";

    /// <summary>Radius around the reader's point, in kilometres (souvenir areas, walks, humans' areas).</summary>
    public double RadiusKm { get; set; } = 15;

    /// <summary>Maximum age of a "new walk" card, in days.</summary>
    public int NewWalkDays { get; set; } = 7;

    /// <summary>Maximum age of a "new dog" card, in days.</summary>
    public int NewDogDays { get; set; } = 14;
}

public static class FeedSetup
{
    /// <summary>Registers <see cref="FeedOptions"/>, checked at startup: a positive radius and positive ages.</summary>
    public static IServiceCollection AddUzuFeed(this IServiceCollection services)
    {
        services.AddOptions<FeedOptions>()
            .BindConfiguration(FeedOptions.SectionName)
            .Validate(options => double.IsFinite(options.RadiusKm) && options.RadiusKm > 0, "Feed:RadiusKm must be a positive number.")
            .Validate(options => options.NewWalkDays >= 1, "Feed:NewWalkDays must be at least 1.")
            .Validate(options => options.NewDogDays >= 1, "Feed:NewDogDays must be at least 1.")
            .ValidateOnStart();
        return services;
    }
}
