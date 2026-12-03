using Uzu.Api.Common;
using Microsoft.Extensions.Options;

namespace Uzu.Api.Features.DemoData;

public static class DemoDataSetup
{
    /// <summary>Demo data services; the application refuses to start with <c>DemoData:Enabled</c> in Production or without the dev sign-in.</summary>
    public static IServiceCollection AddUzuDemoData(this IServiceCollection services)
    {
        services.AddOptions<DemoDataOptions>().BindConfiguration(DemoDataOptions.SectionName).ValidateOnStart();
        if (!BuildContext.IsOpenApiGeneration)
        {
            services.AddSingleton<IValidateOptions<DemoDataOptions>, DemoDataOptionsValidator>();
        }

        // No redirect, so that a picture only ever comes from the address that was checked; no cookie kept between requests.
        services.AddHttpClient(DemoPhotoFetcher.HttpClientName, (serviceProvider, client) =>
                client.Timeout = serviceProvider.GetRequiredService<IOptions<DemoDataOptions>>().Value.Photos.Timeout)
            .ConfigurePrimaryHttpMessageHandler(() => new SocketsHttpHandler { AllowAutoRedirect = false, UseCookies = false });
        services.AddSingleton(_ => DemoPhotoManifest.LoadEmbedded());
        services.AddSingleton<IDemoPackBucket, S3DemoPackBucket>();
        services.AddSingleton<DemoPhotoPack>();
        services.AddScoped<DemoPhotoFetcher>();
        services.AddScoped<DemoDataService>();
        services.AddSingleton<DemoDataGenerationGate>();
        return services;
    }
}
