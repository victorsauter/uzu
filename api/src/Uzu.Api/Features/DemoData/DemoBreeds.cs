using Uzu.Api.Features.Dogs;
using static Uzu.Api.Features.Dogs.DogSize;

namespace Uzu.Api.Features.DemoData;

/// <summary>A breed of the demo data set and its usual size.</summary>
internal sealed record DemoBreed(string Name, DogSize Size);

/// <summary>Breeds used by the demo dogs, with a size consistent with the breed (spec §2: Petit, Moyen, Grand).</summary>
internal static class DemoBreeds
{
    public static readonly IReadOnlyDictionary<string, DemoBreed> ByName = new DemoBreed[]
    {
        // Small.
        new("Bichon frisé", Small),
        new("Bichon maltais", Small),
        new("Bouledogue français", Small),
        new("Carlin", Small),
        new("Caniche nain", Small),
        new("Cavalier King Charles", Small),
        new("Chihuahua", Small),
        new("Fox-terrier", Small),
        new("Jack Russell terrier", Small),
        new("Lhassa apso", Small),
        new("Papillon", Small),
        new("Schnauzer nain", Small),
        new("Shih tzu", Small),
        new("Spitz nain", Small),
        new("Teckel", Small),
        new("West Highland white terrier", Small),
        new("Yorkshire terrier", Small),
        new("Croisé caniche", Small),
        new("Croisé griffon", Small),
        new("Croisé jack russell", Small),
        new("Croisé terrier", Small),

        // Medium.
        new("Basenji", Medium),
        new("Basset hound", Medium),
        new("Beagle", Medium),
        new("Berger australien", Medium),
        new("Berger des Shetland", Small),
        new("Border collie", Medium),
        new("Bull terrier", Medium),
        new("Cocker anglais", Medium),
        new("Épagneul breton", Medium),
        new("Kooikerhondje", Medium),
        new("Schnauzer moyen", Medium),
        new("Shiba inu", Medium),
        new("Springer anglais", Medium),
        new("Staffordshire bull terrier", Medium),
        new("Welsh corgi pembroke", Small),
        new("Whippet", Medium),
        new("Croisé beagle", Medium),
        new("Croisé berger australien", Medium),
        new("Croisé border collie", Medium),
        new("Croisé épagneul", Medium),
        new("Croisé fox", Small),
        new("Croisé staff", Medium),

        // Large.
        new("Berger allemand", Large),
        new("Berger belge malinois", Large),
        new("Berger blanc suisse", Large),
        new("Bouvier bernois", Large),
        new("Boxer", Large),
        new("Braque allemand", Large),
        new("Braque de Weimar", Large),
        new("Cane corso", Large),
        new("Dobermann", Large),
        new("Dogue allemand", Large),
        new("Golden retriever", Large),
        new("Grand bouvier suisse", Large),
        new("Hovawart", Large),
        new("Husky sibérien", Medium),
        new("Labrador", Large),
        new("Leonberg", Large),
        new("Montagne des Pyrénées", Large),
        new("Rhodesian ridgeback", Large),
        new("Rottweiler", Large),
        new("Samoyède", Large),
        new("Setter irlandais", Large),
        new("Terre-neuve", Large),
        new("Croisé beauceron", Large),
        new("Croisé berger", Large),
        new("Croisé dobermann", Large),
        new("Croisé hovawart", Large),
        new("Croisé husky", Medium),
        new("Croisé labrador", Large),
        new("Croisé malamute", Large),
    }.ToDictionary(b => b.Name);
}
