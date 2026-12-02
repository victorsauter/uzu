using Microsoft.Extensions.Options;

namespace Uzu.Api.Features.Friends;

/// <summary>Friend request limits (<c>Friends</c> section, V2 spec §3.4).</summary>
public sealed class FriendOptions
{
    public const string SectionName = "Friends";

    /// <summary>Pending sent requests per person, ignored ones included (409 <c>friend.pending_limit</c> beyond).</summary>
    public int MaxPendingSent { get; set; } = 30;
}

public static class FriendSetup
{
    /// <summary>Registers <see cref="FriendOptions"/>, checked at startup: the cap is at least 1.</summary>
    public static IServiceCollection AddUzuFriends(this IServiceCollection services)
    {
        services.AddOptions<FriendOptions>()
            .BindConfiguration(FriendOptions.SectionName)
            .Validate(options => options.MaxPendingSent >= 1, "Friends:MaxPendingSent must be at least 1.")
            .ValidateOnStart();
        return services;
    }
}
