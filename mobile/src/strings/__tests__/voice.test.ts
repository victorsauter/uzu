import { format, plural, t } from '..';

/**
 * One coherent voice for every text of the app (task 65): « tu » everywhere, the typography of the
 * file, one word per thing, no English or raw key on screen, correct forms for 0, 1 and many, and
 * the names validated on the mock-ups untouched.
 */

interface Entry {
  /** Dotted path in `fr`, e.g. `walk.legalBanner` or `homeArea.privacy.1`. */
  path: string;
  value: string;
}

function collect(node: unknown, path: string[] = []): Entry[] {
  if (typeof node === 'string') return [{ path: path.join('.'), value: node }];
  if (node === null || typeof node !== 'object') return [];
  return Object.entries(node).flatMap(([key, child]) => collect(child, [...path, key]));
}

const entries = collect(t);
/** The text without its placeholders: `{walks}` or `{email}` are identifiers, not words. */
const words = (value: string) => value.replace(/\{\w+\}/g, 'x');
/** The legal texts follow the typography and the voice, but are prose, not interface labels. */
const interfaceEntries = entries.filter((entry) => !entry.path.startsWith('legal.'));

/** Every exemption of this file, so that a stale one (a text renamed or removed) fails. */
const exemptions: Set<string>[] = [];
function exempt(paths: string[]): Set<string> {
  const set = new Set(paths);
  exemptions.push(set);
  return set;
}
const byPath = (path: string) => entries.find((entry) => entry.path === path)?.value;

describe('the inventory', () => {
  it('reads every text of the app', () => {
    expect(entries.length).toBeGreaterThan(1500);
    expect(entries.every((entry) => entry.value.trim().length > 0)).toBe(true);
  });
});

describe('typography', () => {
  /** Fragments glued to a link or another text: the space at the edge is deliberate. */
  const edgeSpaces = exempt(['auth.legalIntro', 'auth.legalAnd']);

  it('uses the typographic apostrophe, never the straight one', () => {
    expect(entries.filter((entry) => /['`ʼ]/.test(entry.value)).map((e) => e.path)).toEqual([]);
  });

  it('uses the ellipsis character, never three dots', () => {
    expect(entries.filter((entry) => entry.value.includes('...')).map((e) => e.path)).toEqual([]);
  });

  it('has no double space and no space at the edges (except the glued fragments)', () => {
    const bad = entries.filter(
      (entry) =>
        / {2,}/.test(entry.value) ||
        (!edgeSpaces.has(entry.path) && entry.value !== entry.value.trim()),
    );
    expect(bad.map((entry) => entry.path)).toEqual([]);
  });

  it('puts a no-break space before « ? », « ! », « ; » and « : », and none before « , » and « . »', () => {
    const bad = entries.filter(
      (entry) =>
        /[^\u202F][?!;]/.test(entry.value.replace(/\{\w+\}/g, 'x')) ||
        /[^\u00A0]:(\s|$)/.test(entry.value) ||
        / [,.]/.test(entry.value.replace(/\.\.\./g, '')),
    );
    expect(bad.map((entry) => `${entry.path}: ${entry.value}`)).toEqual([]);
  });

  it('writes « guillemets » with their inner no-break spaces', () => {
    const bad = entries.filter((entry) => /«[^\u00A0]|[^\u00A0]»/.test(entry.value));
    expect(bad.map((entry) => entry.path)).toEqual([]);
  });

  it('ends every hint, message, note and explanation with a full stop or a question mark', () => {
    const sentenceKey = /(Hint|Message|Note|Explanation|Intro|Disclaimer|Reminder|Banner|Warning)$/;
    /** Captions, labels and shared texts that are not sentences. */
    const captions = exempt([
      'auth.legalIntro',
      'care.kindWalkHint',
      'care.kindDayHint',
      'care.kindNightsHint',
      // A field label: « (facultatif) » moved to the `optional` prop of the field.
      'care.helpMessage',
      'inbox.lastMessage',
      'inbox.noMessage',
      'dog.humansScrollHint',
      'dog.legalReminder',
      'dogInvitation.shareMessage',
      'organization.websiteHint',
      // Placeholders of the walk form: an example, drawn without a full stop in the mock-up.
      'walk.descriptionHint',
      'walk.rulesHint',
      'report.subjectMessage',
      'enums.ReportContentKind.Message',
    ]);
    const bad = interfaceEntries.filter(
      (entry) =>
        sentenceKey.test(entry.path.replace(/\.\d+$/, '')) &&
        !captions.has(entry.path) &&
        !/[.!?…»)]$/.test(entry.value.trim()),
    );
    expect(bad.map((entry) => `${entry.path}: ${entry.value}`)).toEqual([]);
  });

  it('ends every error message with a full stop', () => {
    const bad = collect(t.errors).filter(
      (entry) => entry.path !== 'configTitle' && !/[.!?]$/.test(entry.value),
    );
    expect(bad.map((entry) => entry.path)).toEqual([]);
  });

  it('starts every text with a capital letter, a digit, a quote or a placeholder', () => {
    /** Fragments that continue another text, or lower-case units, by design. */
    const fragments = exempt([
      'auth.legalIntro',
      'auth.legalAnd',
      'auth.legalEnd',
      'auth.legalTerms',
      'auth.legalPrivacy',
      'profile.walksDone',
      'profile.walkBuddies',
      'friends.figure',
      'friends.walkedWithOthers',
      'search.withDogs',
      'auth.devDefaultIdentifier',
      // « à environ 3 km », « avec Filou · Moyen », « modifié »: they complete a line.
      'map.distanceApprox',
      'review.reportDeletedAuthor',
      'walk.withDog',
      'walk.withDogNoSize',
      'walk.distance',
      // « 21 » is drawn big before it: « résultats à flairer autour de toi ».
      'map.resultCountLabel',
      'discover.resultCountLabel',
      'thread.sentAt',
      'souvenir.add',
      'souvenir.editedMark',
      'dog.withHumans',
      'dog.alsoWithHumans',
      'dog.youInline',
      // « Envoyée il y a 2 jours », « Refusée le 9 décembre »: they end a sentence of `events`.
      'adminOrganizations.since.now',
      'adminOrganizations.since.minutes',
      'adminOrganizations.since.hours',
      'adminOrganizations.since.yesterday',
      'adminOrganizations.since.yesterdayAt',
      'adminOrganizations.since.days',
      'adminOrganizations.since.thisMorning',
      'adminOrganizations.since.date',
      'adminOrganizations.since.unknown',
      // Joined into « Aucune photo, aucune adresse, aucun contact. ».
      'adminOrganizations.missing.photo',
      'adminOrganizations.missing.description',
      'adminOrganizations.missing.city',
      'adminOrganizations.missing.address',
      'adminOrganizations.missing.point',
      'adminOrganizations.missing.contact',
    ]);
    const bad = interfaceEntries.filter(
      (entry) => !fragments.has(entry.path) && !/^[\p{Lu}\d«{“(]/u.test(entry.value),
    );
    expect(bad.map((entry) => `${entry.path}: ${entry.value}`)).toEqual([]);
  });
});

describe('« tu » everywhere', () => {
  /**
   * « vous » addressed to two people (« Ce qui vous relie », « Vous avez fait… ») is correct and
   * stays: it is never the formal address of one person.
   */
  const pluralVous = exempt([
    'care.feedWalksTogether',
    'review.explanation',
    'friends.messagePlaceholder',
    'friends.removeMessage',
    'friends.proofTitle',
    'friends.noLink',
    'enums.FriendSuggestionReason.WalkedTogether',
    'errors.friend.already_friends',
    'block.confirmMessage',
  ]);

  /** The same plural « vous » in the legal texts, where paths are positional. */
  const pluralVousPhrases =
    /Vous disparaissez|vous étiez amis|entre vous|ce qui vous relie|que vous avez en commun|ne vous verrez plus/g;

  it('never addresses one person with « vous », « votre » or « vos »', () => {
    // « rendez-vous » is a noun, not an address.
    const formal = /(?<![-\w])(vous|votre|vos)(?![-\w])/i;
    const bad = entries.filter(
      (entry) =>
        formal.test(entry.value.replace(pluralVousPhrases, '')) && !pluralVous.has(entry.path),
    );
    expect(bad.map((entry) => `${entry.path}: ${entry.value}`)).toEqual([]);
  });

  it('keeps every allowed « vous » about two people', () => {
    for (const path of pluralVous) expect(byPath(path)).toMatch(/(?<![-\w])vous\b/i);
  });
});

describe('one word for each thing', () => {
  /** Left-over terms and what to write instead. */
  const forbidden: [RegExp, string][] = [
    [/conversation/i, '« discussion »'],
    [/utilisateur/i, '« membre » or « personne »'],
    [/\bappli\b/i, '« application »'],
    [/\bchat\b|\bmessagerie\b/i, '« discussion »'],
    [/\bposter\b|\bposte\b|\bpost\b/i, '« publier »'],
    [/\b(likes?|j’aime)\b/i, '« patte »'],
    [/\bchenil\b/i, '« pension »'],
    [/\bmaîtres?(se)?\b/i, '« propriétaire » or « humain »'],
    [/\brequêtes?\b/i, '« demande »'],
    [/\bsecteur\b/i, '« zone »'],
    [/\bpseudo\b/i, '« nom affiché »'],
    [/(^|[^-\w])e?mail\b/i, '« e-mail »'],
    [/\bban(ni|nir|nissement)\b/i, '« bloquer »'],
    [/\bpropriétaire principal\b/i, '« propriétaire »'],
    [/\bco-propriétaires?\b/i, '« copropriétaire »'],
    [/\bgardiens? ponctuels?\b/i, '« Garde en cours »'],
  ];

  it.each(forbidden)('has no %s (write %s)', (pattern) => {
    expect(
      entries.filter((entry) => pattern.test(words(entry.value))).map((entry) => entry.path),
    ).toEqual([]);
  });

  it('calls the Discussions tab and its contents « discussion »', () => {
    expect(t.tabs.inbox).toBe('Discussions');
    expect(t.inbox.emptyDirectTitle).toBe('Aucune discussion privée');
    expect(t.inbox.emptyCareTitle).toBe('Aucune discussion de garde');
    expect(t.inbox.requestsTitle).toBe('Demandes d’ami');
  });

  it('writes a friend request « demande d’ami » where it could be mistaken for a care request', () => {
    expect(t.inbox.requestsTitle).toMatch(/ami/);
    expect(t.enums.ReportContentKind.FriendRequest).toBe('Demande d’ami');
  });
});

describe('no English and no raw key on screen', () => {
  const english =
    /\b(the|and|with|please|error|undefined|null|NaN|loading|retry|cancel|delete|save|submit|home|settings|search|close|next|previous|yes|friends?|walks?|care|feed|profile)\b/i;

  /** Texts that are not French on purpose (a test identifier, a configuration name). */
  const allowed = exempt([
    'auth.devDefaultIdentifier',
    'demoData.disabled',
    'app.name',
    'enums.DogLegalCategory.None',
  ]);

  it('has no English word', () => {
    const bad = entries.filter(
      (entry) => english.test(words(entry.value)) && !allowed.has(entry.path),
    );
    expect(bad.map((entry) => `${entry.path}: ${entry.value}`)).toEqual([]);
  });

  it('shows no raw key, error code or technical value', () => {
    const rawKey = /^[a-z]+([._][a-z]+)+$/i;
    const technical = /\[object|undefined|\bnull\b|NaN|%s|\$\{|\{\{|\bTODO\b/;
    const dottedCode = /\b[a-z]+\.[a-z_]{3,}\b/;
    const bad = entries.filter(
      (entry) =>
        !allowed.has(entry.path) &&
        (rawKey.test(entry.value) ||
          technical.test(entry.value) ||
          dottedCode.test(entry.value.replace(/\{\w+\}/g, 'x'))),
    );
    expect(bad.map((entry) => `${entry.path}: ${entry.value}`)).toEqual([]);
  });

  it('has only simple, closed placeholders', () => {
    const bad = entries.filter((entry) => /[{}]/.test(entry.value.replace(/\{\w+\}/g, '')));
    expect(bad.map((entry) => `${entry.path}: ${entry.value}`)).toEqual([]);
  });
});

describe('plural forms for 0, 1 and many', () => {
  const templates = entries.filter((entry) => entry.value.includes('|'));

  it('finds the `one|many` templates', () => {
    expect(templates.length).toBeGreaterThan(30);
  });

  it.each(templates.map((entry) => [entry.path, entry.value]))(
    '%s: 0 and 1 take the singular, 2 and more the plural',
    (_path, template) => {
      const [one = '', many = one] = template!.split('|');
      expect(plural(template!, 0)).toBe(format(one, { count: 0 }));
      expect(plural(template!, 1)).toBe(format(one, { count: 1 }));
      expect(plural(template!, 2)).toBe(format(many, { count: 2 }));
      // A form that mentions the count says it (« 1 chien », not « chien »).
      if (one.includes('{count}')) expect(many).toContain('{count}');
    },
  );

  it('reads « 0 chien », « 1 chien », « 2 chiens » on the walk card', () => {
    const read = (count: number) => plural(t.walk.placesA11y, count, { max: 6 });
    expect(read(0)).toBe('0 chien inscrit sur 6');
    expect(read(1)).toBe('1 chien inscrit sur 6');
    expect(read(2)).toBe('2 chiens inscrits sur 6');
  });

  it('reads the short counts of the map caption: « 1 balade », « 12 résultats »', () => {
    expect(plural(t.discover.resultCount, 1)).toBe('1 balade');
    expect(plural(t.discover.resultCount, 3)).toBe('3 balades');
    expect(plural(t.map.resultCount, 1)).toBe('1 résultat');
    expect(plural(t.map.resultCount, 12)).toBe('12 résultats');
    expect(plural(t.map.resultCountLabel, 1)).toBe('résultat à flairer autour de toi');
    expect(plural(t.map.resultCountLabel, 21)).toBe('résultats à flairer autour de toi');
    expect(plural(t.discover.resultCountLabel, 1)).toBe('balade à flairer autour de toi');
    expect(plural(t.discover.resultCountLabel, 8)).toBe('balades à flairer autour de toi');
    expect(plural(t.walk.placesCount, 1)).toBe('1 place');
    expect(plural(t.walk.placesCount, 3)).toBe('3 places');
    expect(t.discover.noWalkCount).toBe('Aucune balade');
    expect(t.map.noResultCount).toBe('Aucun résultat');
  });

  it('writes no counted noun in the plural without a `one|many` template', () => {
    /**
     * A count that is always 2 or more by construction, or an upper bound, is fine in the plural.
     * Everything else must be a `one|many` template, or it reads « 1 chiens ».
     */
    const alwaysMany = exempt([
      'dates.daysAgo',
      'dog.birthdaySoon',
      'friends.entryRequestsMore',
      'discover.zoneCountPartial',
      'discover.resultCountPartial',
      'organization.requestsPartial',
      'organization.membersPartial',
      'organization.photosHint',
      'organization.photosFull',
      'souvenir.dogsMax',
      'souvenir.photosFull',
      'profile.interestsMax',
      'care.dogsHint',
      'care.dogsTooMany',
      'admin.entryOpenAtLeast',
      'admin.entryChangesAtLeast',
      'adminOrganizations.cappedToApprove',
      'adminOrganizations.cappedChanges',
      'adminOrganizations.capped',
      'admin.listCapped',
      // « avis » and « mois » are invariable.
      'review.summaryA11y',
      'dog.ageMonths',
      // « 3/6 chiens »: a ratio, plural by convention.
      'walk.places',
      // The feed caption: `newCountCaption` writes the one case with `feed.newOne`; these two are for 2 or more.
      'feed.newMany',
      'feed.newCapped',
    ]);
    // `{min}` and `{max}` are bounds, not counts: « Entre 3 et 80 caractères », « De 1 à 6 photos ».
    const counted = /\{(count|taken|left|days|minutes|hours|nights|done|total)\}\s+\p{L}+s\b/u;
    const bad = interfaceEntries.filter(
      (entry) =>
        !entry.value.includes('|') && counted.test(entry.value) && !alwaysMany.has(entry.path),
    );
    expect(bad.map((entry) => `${entry.path}: ${entry.value}`)).toEqual([]);
  });
});

describe('the names validated on the mock-ups', () => {
  it('stay untouched', () => {
    expect(t.tabs.discover).toBe('Carte');
    expect(t.tabs.feed).toBe('Fil');
    expect(t.tabs.inbox).toBe('Discussions');
    expect(t.tabs.profile).toBe('Profil');
    expect(t.discover.title).toBe('Carte');
    expect(t.agenda.title).toBe('Agenda');
    expect(t.inbox.title).toBe('Discussions');
    expect(t.homeArea.entry).toBe('Ma zone');
    expect(t.homeArea.title).toBe('Ma zone');
    expect(t.friends.entry).toBe('Mes amis');
    expect(t.friends.title).toBe('Mes amis');
    expect(t.friends.proofTitle).toBe('Ce qui vous relie');
    expect(t.dog.favoritesTitle).toBe('Il adore');
    expect(t.careJournal.title).toBe('Carnet de garde');
    expect(t.care.formTitle).toBe('Un coup de main pour {names}');
    expect(t.map.approximate).toBe('Zone approximative, l’adresse reste privée.');
    expect(t.dog.roleOneOffCarer).toBe('Garde en cours');
    expect(t.enums.CareKind).toEqual({
      OneOffWalk: 'Promenade',
      DayCare: 'Garde à la journée',
      OvernightCare: 'Garde avec nuits',
    });
    expect(t.enums.DogMyRole).toEqual({
      PrimaryOwner: 'Propriétaire',
      CoOwner: 'Copropriétaire',
      Carer: 'Gardien régulier',
    });
    expect(t.enums.SouvenirAudience).toEqual({
      Members: 'Tous les membres',
      Friends: 'Amis seulement',
    });
  });
});

describe('the exemptions of this file', () => {
  it('each refer to a text that still exists', () => {
    const known = new Set(entries.map((entry) => entry.path));
    const stale = exemptions.flatMap((set) => [...set]).filter((path) => !known.has(path));
    expect(stale).toEqual([]);
  });
});
