using Uzu.Api.Features.Conversations;
using Uzu.Api.Features.Friends;
using Uzu.Api.Features.Messages;
using Uzu.Api.Features.Reports;
using Uzu.Api.Features.Users;

namespace Uzu.Api.Features.DemoData;

/// <summary>People who are all friends with each other (<see cref="Members"/>, person keys); the friendships date back to about <see cref="DaysAgo"/> days.</summary>
internal sealed record DemoFriendGroup(string[] Members, int DaysAgo);

internal sealed record DemoFriendPair(string A, string B, int DaysAgo, string? Message = null);

/// <summary>
/// A friend request that is still waiting (spec §4.6). <see cref="Ignored"/>: the addressee ignored it; they no longer see it,
/// its sender still sees it as sent.
/// </summary>
internal sealed record DemoFriendRequest(string From, string To, int DaysAgo, string? Message = null, bool Ignored = false);

/// <summary>
/// A private conversation between two friends (<see cref="A"/> speaks as 0, <see cref="B"/> as 1), the minutes counted from now
/// (negative). <see cref="UnreadBy"/> is 0 or 1 when that person has not read the end of it, -1 when both have.
/// </summary>
internal sealed record DemoDirectThread(string Key, string A, string B, DemoLine[] Lines, int UnreadBy = -1);

/// <summary>
/// Friendships, friend requests and private conversations of the demo set. Marie Schmitt is the main account (her cares, her
/// souvenirs, her requests: see <see cref="DemoCare"/> and <see cref="DemoSouvenirs"/>): friends in common with Thomas Haas and
/// Odile Bilger's group give her friends of friends, the people she walked with without befriending them give her the other
/// kind of suggestion.
/// </summary>
internal static class DemoFriends
{
    public static readonly IReadOnlyList<DemoFriendGroup> Groups =
    [
        new(["marie-schmitt", "leonie-muller", "julie-bernard", "celine-fischer", "veronique-kessler", "camille-aubry"], 58),
        new(["thomas-haas", "florian-sutter", "isabelle-specklin", "aurelie-hartmann", "elise-zimmermann"], 50),
        new(["odile-bilger", "louis-fournier", "monique-biehler", "gerard-koenig", "pierre-obrecht"], 54),
        new(["sandrine-gutzwiller", "marc-hell", "pauline-dubois", "manon-wagner", "antoine-riss"], 56),
        new(["mathis-weber", "laura-petit", "romain-gasser", "emma-hug", "quentin-strub"], 42),
        new(["joseph-ehret", "christophe-wolff", "damien-heyer", "anais-bonnet"], 46),
    ];

    /// <summary>Bridges between the groups: they make the friends in common that the social proof and the suggestions show.</summary>
    public static readonly IReadOnlyList<DemoFriendPair> Pairs =
    [
        new("marie-schmitt", "thomas-haas", 40, "On se croise à chaque balade du soir, autant s'ajouter !"),
        new("leonie-muller", "odile-bilger", 35),
        new("marie-schmitt", "sandrine-gutzwiller", 30),
        new("julie-bernard", "marc-hell", 24, "Merci pour tes conseils sur Câline !"),
        new("joseph-ehret", "leonie-muller", 33),
        new("isabelle-specklin", "manon-wagner", 28),
        new("camille-aubry", "melanie-roth", 20),
        new("pierre-obrecht", "joseph-ehret", 22),
        new("celine-fischer", "romain-gasser", 18),
        new("theo-lang", "camille-aubry", 16),
        new("nathalie-durand", "emilie-thiebaut", 41),
        new("odile-bilger", "marie-schmitt", 26),
    ];

    public static readonly IReadOnlyList<DemoFriendRequest> Requests =
    [
        // Received by Marie Schmitt: two waiting, one ignored (she no longer sees it; Kevin Ritter still sees it as sent).
        new("mathis-weber", "marie-schmitt", 3, "Salut Marie, on s'est croisés à la balade en forêt, on garde contact ?"),
        new("elise-zimmermann", "marie-schmitt", 1),
        new("kevin-ritter", "marie-schmitt", 6, "Bonjour, je vous ai vue à la balade du dimanche. On pourrait se voir pour discuter ?", Ignored: true),

        // Sent by Marie Schmitt.
        new("marie-schmitt", "isabelle-specklin", 4, "Salut Isabelle ! Ton cani-cross a l'air génial, je serais curieuse d'essayer avec Filou."),
        new("marie-schmitt", "nicolas-martin", 2),

        // The other demo accounts.
        new("laura-petit", "julie-bernard", 2, "Coucou Julie, on s'est parlé à la balade découverte. Je suis Laura, la maîtresse de Lola."),
        new("julie-bernard", "hugo-lefebvre", 5),
        new("theo-lang", "marie-schmitt", 8, "Bonjour, je suis disponible pour garder des chiens le week-end si ça vous intéresse !"),
        new("pierre-obrecht", "leonie-muller", 9),
        new("camille-aubry", "emilie-thiebaut", 7),
    ];

    public static readonly IReadOnlyList<DemoDirectThread> Threads =
    [
        new("marie-leonie", "marie-schmitt", "leonie-muller", [
            new(0, -3 * 1440 - 40, "Tu viens à la balade de dimanche ? Le temps devrait tenir."),
            new(1, -3 * 1440 - 31, "Évidemment ! Je prends mes deux avec moi, et un thermos."),
            new(0, -3 * 1440 - 25, "Parfait, on se retrouve au parking. J'apporte les gâteaux pour les chiens."),
            new(1, -2 * 1440, "Merci pour la belle balade ! Gribouille dort depuis qu'on est rentrés."),
            new(0, -2 * 1440 + 15, "Filou aussi, il n'a même pas mangé sa gamelle."),
        ]),
        new("marie-julie", "marie-schmitt", "julie-bernard", [
            new(1, -2 * 1440 - 120, "Coucou Marie, tu connais un bon endroit pour que Câline apprenne le rappel ?"),
            new(0, -2 * 1440 - 100, "Le terrain du club le samedi matin, ils sont adorables. Je peux t'y emmener."),
            new(1, -2 * 1440 - 95, "Ce serait génial, merci !"),
            new(1, -95, "Je me suis inscrite pour samedi. Tu viens avec Filou ?"),
        ], UnreadBy: 0),
        new("marie-thomas", "marie-schmitt", "thomas-haas", [
            new(1, -1440 - 200, "Salut Marie, tu as vu la balade de midi ? Oslo adore la forêt de Pfetterhouse."),
            new(1, -150, "Je lance une balade du soir à Pfetterhouse jeudi, ça t'intéresse ?"),
            new(1, -140, "Et au fait, mon chien de remplacement le week-end, c'est toi si besoin !"),
        ], UnreadBy: 0),
        new("julie-camille", "julie-bernard", "camille-aubry", [
            new(0, -5 * 1440, "Merci encore d'avoir gardé Câline samedi, elle a adoré ton jardin."),
            new(1, -5 * 1440 + 20, "C'était un plaisir ! Elle est adorable, n'hésite pas."),
            new(0, -5 * 1440 + 22, "Je te ferai signe pour les vacances."),
        ]),
        new("odile-pierre", "odile-bilger", "pierre-obrecht", [
            new(0, -4 * 1440, "Bonjour Pierre, Pépère a besoin de ses comprimés matin et soir. Je t'écris tout sur une fiche."),
            new(1, -4 * 1440 + 40, "Pas de souci, j'ai l'habitude. Je suis là toute la semaine."),
            new(0, -4 * 1440 + 45, "Merci infiniment, tu me rassures."),
            new(1, -3 * 1440, "Pépère a fait la sieste au soleil toute l'après-midi, il est comme un roi."),
        ]),
        new("sandrine-marc", "sandrine-gutzwiller", "marc-hell", [
            new(0, -1440 - 600, "N'oublie pas d'apporter les cônes samedi pour l'atelier rappel."),
            new(1, -1440 - 580, "C'est noté, je prends aussi les longes de rechange."),
        ]),
        new("isabelle-manon", "isabelle-specklin", "manon-wagner", [
            new(0, -6 * 1440, "On refait la sortie des étangs en canicross ? Sky est en pleine forme."),
            new(1, -6 * 1440 + 30, "Avec plaisir ! Dimanche matin, avant la pluie ?"),
            new(0, -6 * 1440 + 33, "Dimanche 9 h, parking des étangs."),
        ]),
        new("mathis-laura", "mathis-weber", "laura-petit", [
            new(0, -9 * 1440, "T'as pas l'air de gérer ton chien, c'est une honte de venir en balade comme ça."),
            new(1, -9 * 1440 + 10, "Pardon ? Je ne comprends pas."),
        ]),
    ];
}

internal sealed partial class DemoDataBuilder
{
    /// <summary>
    /// Groups, bridges and requests (spec §4.6): one row per pair, with its unique key. Nobody is a friend of someone they
    /// block, and no one sends a request to someone they already befriended.
    /// </summary>
    private void AddFriendships()
    {
        var pairs = new Dictionary<string, Friendship>();
        foreach (var group in DemoFriends.Groups)
        {
            for (var i = 0; i < group.Members.Length; i++)
            {
                for (var j = i + 1; j < group.Members.Length; j++)
                {
                    AddFriendship(pairs, group.Members[i], group.Members[j], group.DaysAgo - ((i * 3) + j), null);
                }
            }
        }

        foreach (var pair in DemoFriends.Pairs)
        {
            AddFriendship(pairs, pair.A, pair.B, pair.DaysAgo, pair.Message);
        }

        foreach (var request in DemoFriends.Requests)
        {
            var requester = UserOf(request.From);
            var addressee = UserOf(request.To);
            var key = Friendship.PairKeyOf(requester.Id, addressee.Id);
            if (pairs.ContainsKey(key))
            {
                throw new InvalidOperationException($"Demo friend request '{request.From}' to '{request.To}' duplicates a friendship or another request.");
            }

            EnsureNotBlocked(requester, addressee);
            var createdAt = _now.AddDays(-request.DaysAgo).AddHours(-2);
            var friendship = new Friendship
            {
                RequesterId = requester.Id,
                AddresseeId = addressee.Id,
                PairKey = key,
                Message = request.Message,
                Status = FriendshipStatus.Pending,
                IgnoredAt = request.Ignored ? createdAt.AddHours(5) : null,
            };
            Created(friendship, createdAt);
            _set.Friendships.Add(friendship);
            pairs.Add(key, friendship);
            _friendRequests.Add((request.From, request.To), friendship);
            if (request.Message is not null)
            {
                Register(ReportContentKind.FriendRequest, $"{request.From}>{request.To}", friendship.Id, requester.Id, request.Message);
            }
        }
    }

    private void AddFriendship(Dictionary<string, Friendship> pairs, string a, string b, int daysAgo, string? message)
    {
        var requester = UserOf(a);
        var addressee = UserOf(b);
        var key = Friendship.PairKeyOf(requester.Id, addressee.Id);
        if (pairs.ContainsKey(key))
        {
            return;
        }

        EnsureNotBlocked(requester, addressee);
        var createdAt = _now.AddDays(-Math.Max(2, daysAgo)).AddHours(-1);
        var friendship = new Friendship
        {
            RequesterId = requester.Id,
            AddresseeId = addressee.Id,
            PairKey = key,
            Message = message,
            Status = FriendshipStatus.Accepted,
            AcceptedAt = createdAt.AddHours(3),
        };
        Created(friendship, createdAt);
        _set.Friendships.Add(friendship);
        pairs.Add(key, friendship);
        _friendships.Add(key, friendship);
    }

    /// <summary>A block in either direction turns a request into a silent non-event (spec §4.6): the demo never has one between friends.</summary>
    private void EnsureNotBlocked(User a, User b)
    {
        if (_set.Blocks.Any(x => (x.BlockerId == a.Id && x.BlockedId == b.Id) || (x.BlockerId == b.Id && x.BlockedId == a.Id)))
        {
            throw new InvalidOperationException($"'{a.DisplayName}' and '{b.DisplayName}' block each other: they cannot be friends.");
        }
    }

    /// <summary>Whether two people are friends in the demo set (an accepted friendship).</summary>
    private bool AreFriends(User a, User b) => _friendships.ContainsKey(Friendship.PairKeyOf(a.Id, b.Id));

    /// <summary>
    /// The private conversations of friends (spec §4.13): one per pair (its key is the friendship's), both people as members, with
    /// the messages and a read marker that leaves them unread for <see cref="DemoDirectThread.UnreadBy"/>.
    /// </summary>
    private void AddDirectConversations()
    {
        foreach (var thread in DemoFriends.Threads)
        {
            var people = new[] { UserOf(thread.A), UserOf(thread.B) };
            if (!AreFriends(people[0], people[1]))
            {
                throw new InvalidOperationException($"Direct demo conversation '{thread.Key}' is between people who are not friends.");
            }

            var conversation = new Conversation
            {
                Kind = ConversationKind.Direct,
                DirectKey = Friendship.PairKeyOf(people[0].Id, people[1].Id),
            };
            var messages = thread.Lines
                .Select(line => (Line: line, At: _now.AddMinutes(line.Minutes)))
                .Select(x => (Message: new Message
                {
                    ConversationId = conversation.Id,
                    AuthorId = people[x.Line.Speaker].Id,
                    Text = x.Line.Text,
                }, x.At))
                .ToList();
            AddConversation(conversation, people, messages, thread.UnreadBy);
            for (var i = 0; i < messages.Count; i++)
            {
                Register(ReportContentKind.Message, $"{thread.Key}:{i}", messages[i].Message.Id, messages[i].Message.AuthorId, messages[i].Message.Text);
            }
        }
    }

    /// <summary>
    /// Stores a direct or care conversation: members, messages (one minute apart at least, none in the future) and the read
    /// markers. <paramref name="unreadBy"/> is the index in <paramref name="members"/> of the person whose marker stops before
    /// the last message, or -1 for none: the other has read everything.
    /// </summary>
    private void AddConversation(
        Conversation conversation, User[] members, List<(Message Message, DateTimeOffset At)> messages, int unreadBy, DateTimeOffset? createdAt = null)
    {
        var times = messages.Select(m => m.At).ToArray();
        for (var i = times.Length - 1; i >= 0; i--)
        {
            var latest = i == times.Length - 1 ? _now - MessageGap : times[i + 1] - MessageGap;
            times[i] = Min(times[i], latest);
        }

        for (var i = 0; i < messages.Count; i++)
        {
            Created(messages[i].Message, times[i]);
            _set.Messages.Add(messages[i].Message);
        }

        if (messages.Count > 0)
        {
            conversation.LastMessageAt = times[^1];
        }

        Created(conversation, createdAt ?? (messages.Count > 0 ? times[0] : _now.AddDays(-1)));
        _set.Conversations.Add(conversation);
        var authored = messages.Select((x, i) => (x.Message.AuthorId, At: times[i])).ToList();
        for (var m = 0; m < members.Length; m++)
        {
            var lastRead = messages.Count == 0
                ? _now
                : m == unreadBy ? UnreadMarker(authored, members[m].Id) : times[^1].AddMinutes(1);
            _set.ConversationMembers.Add(new ConversationMember { ConversationId = conversation.Id, UserId = members[m].Id, LastReadAt = lastRead });
        }
    }

    /// <summary>
    /// The read marker that leaves at least one message unread: just after the person's own last message when it is not the last
    /// one of the thread, else just before the last message of the thread.
    /// </summary>
    private static DateTimeOffset UnreadMarker(List<(Guid? AuthorId, DateTimeOffset At)> messages, Guid reader)
    {
        var lastOthers = messages.Where(m => m.AuthorId != reader).Select(m => m.At).ToList();
        if (lastOthers.Count == 0)
        {
            return messages[^1].At.AddMinutes(1);
        }

        // Everything from the last message of the other person's run is unread: stop before the run that ends the thread.
        var index = messages.Count - 1;
        while (index > 0 && messages[index - 1].AuthorId != reader)
        {
            index--;
        }

        return index == 0 ? messages[0].At.AddSeconds(-1) : messages[index - 1].At.AddSeconds(1);
    }
}
