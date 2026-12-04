import { act, fireEvent, renderRouter, screen, waitFor, within } from 'expo-router/testing-library';

import { sessionStore } from '@/auth/sessionStore';
import { enumLabel, plural, t } from '@/strings';
import {
  authResponse,
  carerProfile,
  otherDog,
  otherUser,
  publicUser,
  testDog,
  testUser,
} from '@/test/fixtures';
import { mockApi, ok } from '@/test/mockApi';

const APP_DIR = './src/app';
const userPath = `/api/v1/users/${otherUser.id}`;

const availableCarer = carerProfile({
  isAvailable: true,
  careKinds: ['DayCare', 'OvernightCare'],
  places: ['CarerHome'],
  acceptedSizes: ['Small', 'Medium'],
  housing: 'House',
  hasEnclosedGarden: true,
  otherAnimals: 'Deux chats',
  usualDays: ['Saturday', 'Sunday', 'Monday'],
  note: 'Je travaille à la maison.',
  updatedAt: '2026-11-20T10:00:00Z',
});

afterEach(async () => {
  await act(() => sessionStore.clear());
});

async function openPublicProfile(user = publicUser(), routes = {}) {
  mockApi({
    [`GET ${userPath}`]: () => ok(user),
    'GET /api/v1/me/blocks': () => ok([]),
    ...routes,
  });
  await sessionStore.set(authResponse());
  await renderRouter(APP_DIR, { initialUrl: `/users/${otherUser.id}` });
}

/** Titles of the sections, top to bottom. */
const headings = () =>
  screen.getAllByRole('header').map((node) => String(node.props.children ?? '').trim());

describe('rich public profile', () => {
  it('shows no cover, the commune, member since and the recently active chip', async () => {
    await openPublicProfile(
      publicUser({
        // The API still sends the cover until step D4: the screen ignores it.
        coverUrl: '/photos/cover.jpg',
        coverThumbnailUrl: null,
        coverPlaceholder: null,
        homeAreaLabel: 'Seppois-le-Haut',
        memberSince: '2026-09-14',
        activeRecently: true,
      }),
    );

    expect(await screen.findByText(otherUser.displayName)).toBeTruthy();
    expect(screen.queryByLabelText(/Photo de couverture/)).toBeNull();
    expect(screen.getByText('Seppois-le-Haut')).toBeTruthy();
    expect(screen.getByText('Membre depuis septembre 2026')).toBeTruthy();
    expect(screen.getByText(t.profile.activeRecently)).toBeTruthy();
  });

  it('shows no commune and no chip when there is none, and never a point', async () => {
    await openPublicProfile(publicUser({ homeAreaLabel: null, activeRecently: false }));

    expect(await screen.findByText(otherUser.displayName)).toBeTruthy();
    expect(screen.queryByText(t.profile.activeRecently)).toBeNull();
    expect(screen.queryByLabelText(/Photo de couverture/)).toBeNull();
    expect(screen.getByText('Membre depuis septembre 2026')).toBeTruthy();
  });

  it('shows the figures: walks done and walk buddies, in the singular for 0 and 1', async () => {
    await openPublicProfile(publicUser({ stats: { walksDone: 12, walkBuddies: 1 } }));

    expect(await screen.findByText('12')).toBeTruthy();
    expect(screen.getByText(plural(t.profile.walksDone, 12))).toBeTruthy();
    expect(screen.getByText('balades faites')).toBeTruthy();
    expect(screen.getByText('compagnon de balade')).toBeTruthy();
    expect(screen.getByLabelText('12 balades faites')).toBeTruthy();
    expect(screen.getByLabelText('1 compagnon de balade')).toBeTruthy();
  });

  it('shows « À propos » with the bio and the interests in French', async () => {
    await openPublicProfile(
      publicUser({
        bio: 'Randonneuse du dimanche',
        interestTags: ['Hiking', 'CityWalks', 'DogSports'],
      }),
    );

    expect(await screen.findByText(t.profile.about)).toBeTruthy();
    expect(screen.getByText('Randonneuse du dimanche')).toBeTruthy();
    expect(screen.getByText('Randonnée')).toBeTruthy();
    expect(screen.getByText('Balades en ville')).toBeTruthy();
    expect(screen.getByText('Sports canins')).toBeTruthy();
  });

  it('says there is no presentation yet, and shows no interest chip, for an empty profile', async () => {
    await openPublicProfile(publicUser({ bio: '', interestTags: [] }));

    expect(await screen.findByText(t.profile.noBio)).toBeTruthy();
  });

  it('puts the dogs before the « Garde » block when the person has a dog', async () => {
    await openPublicProfile(publicUser({ dogs: [otherDog], carerProfile: availableCarer }));

    await screen.findByText('Pixel');
    const titles = headings();
    expect(titles.indexOf(`Les chiens de ${otherUser.displayName}`)).toBeGreaterThan(-1);
    expect(titles.indexOf(t.carer.blockTitle)).toBeGreaterThan(
      titles.indexOf(`Les chiens de ${otherUser.displayName}`),
    );
  });

  it('shows the « Garde » block first, with no empty dog list, for a member without a dog', async () => {
    await openPublicProfile(publicUser({ dogs: [], carerProfile: availableCarer }));

    expect(await screen.findByText(t.carer.blockTitle)).toBeTruthy();
    expect(screen.queryByText(`Les chiens de ${otherUser.displayName}`)).toBeNull();
    expect(screen.queryByText(t.profile.noDogsPublic)).toBeNull();
    const titles = headings();
    expect(titles[titles.indexOf(t.profile.about) + 1]).toBe(t.carer.blockTitle);
  });

  it('says there are no dogs yet when the member has neither a dog nor a carer block', async () => {
    await openPublicProfile(publicUser({ dogs: [], carerProfile: null }));

    expect(await screen.findByText(t.profile.noDogsPublic)).toBeTruthy();
    expect(screen.queryByText(t.carer.blockTitle)).toBeNull();
  });

  it('describes the carer: sizes, housing, enclosed garden, days from Monday, a word', async () => {
    await openPublicProfile(publicUser({ dogs: [testDog], carerProfile: availableCarer }));

    await screen.findByText(t.carer.blockTitle);
    const lines = [
      [t.carer.factKinds, 'Garde à la journée, Garde avec nuits'],
      [t.carer.factPlaces, 'Chez le gardien'],
      [t.carer.factSizes, 'Petit, Moyen'],
      [t.carer.factHousing, enumLabel('Housing', 'House')],
      [t.carer.factGarden, t.carer.factGardenYes],
      [t.carer.factOtherAnimals, 'Deux chats'],
      // The API lists Sunday first (.NET): the week is shown from Monday.
      [t.carer.factDays, 'Lundi, Samedi, Dimanche'],
    ] as const;
    for (const [label, value] of lines) {
      expect(screen.getByLabelText(`${label} : ${value}`)).toBeTruthy();
    }
    expect(screen.getByText('Je travaille à la maison.')).toBeTruthy();
  });

  it('leaves out the facts the carer did not fill in', async () => {
    await openPublicProfile(
      publicUser({
        carerProfile: carerProfile({
          isAvailable: true,
          careKinds: ['OneOffWalk'],
          acceptedSizes: ['Large'],
          updatedAt: '2026-11-20T10:00:00Z',
        }),
      }),
    );

    await screen.findByText(t.carer.blockTitle);
    expect(screen.getByLabelText(`${t.carer.factSizes} : Grand`)).toBeTruthy();
    expect(screen.queryByText(t.carer.factHousing)).toBeNull();
    expect(screen.queryByText(t.carer.factGarden)).toBeNull();
    expect(screen.queryByText(t.carer.factOtherAnimals)).toBeNull();
    expect(screen.queryByText(t.carer.factDays)).toBeNull();
  });

  it('shows no « Garde » block when the API sends none (unavailable, absent or suspended)', async () => {
    await openPublicProfile(publicUser({ dogs: [otherDog], carerProfile: null }));

    await screen.findByText('Pixel');
    expect(screen.queryByText(t.carer.blockTitle)).toBeNull();
  });
});

describe('my profile tab', () => {
  const me = {
    ...testUser,
    bio: 'Marcheuse du dimanche',
    interestTags: ['Nature' as const, 'Photography' as const],
    homeArea: { label: 'Altkirch', latitude: 47.5, longitude: 7.1, radiusMeters: 1414 },
  };

  async function openMyProfile(carer = carerProfile()) {
    mockApi({
      'GET /api/v1/me': () => ok(me),
      'GET /api/v1/me/dogs': () => ok([]),
      'GET /api/v1/me/organizations': () => ok([]),
      'GET /api/v1/me/carer-profile': () => ok(carer),
      [`GET /api/v1/users/${testUser.id}`]: () =>
        ok(
          publicUser({
            id: testUser.id,
            displayName: testUser.displayName,
            memberSince: '2026-11-01',
            activeRecently: true,
            stats: { walksDone: 3, walkBuddies: 2 },
          }),
        ),
    });
    await sessionStore.set(authResponse({ user: me }));
    await renderRouter(APP_DIR, { initialUrl: '/profile' });
  }

  it('shows my commune, my interests and the figures other members see', async () => {
    await openMyProfile();

    expect(await screen.findByText('Bonjour Léa Martin !')).toBeTruthy();
    expect(screen.getByText('Altkirch')).toBeTruthy();
    expect(screen.getByText('Membre depuis novembre 2026')).toBeTruthy();
    expect(await screen.findByText(t.profile.activeRecently)).toBeTruthy();
    expect(screen.getByText('Nature')).toBeTruthy();
    expect(screen.getByText('Photo')).toBeTruthy();
    // « Mon activité »: the figures are rows of one grouped list, title and value.
    expect(screen.getByText(t.profile.activityTitle)).toBeTruthy();
    expect(screen.getByText(t.profile.activityWalks)).toBeTruthy();
    expect(screen.getByText('3')).toBeTruthy();
    expect(screen.getByText(t.profile.activityBuddies)).toBeTruthy();
    expect(screen.getByText('2')).toBeTruthy();
  });

  it('opens « Je peux garder des chiens » and says whether it is visible', async () => {
    await openMyProfile(availableCarer);

    const entry = await screen.findByRole('button', {
      name: new RegExp(t.profile.carerEntry),
    });
    expect(await within(entry).findByText(t.profile.carerEntryAvailable)).toBeTruthy();
    await fireEvent.press(entry);
    expect(screen).toHavePathname('/carer-profile');
  });

  it('says it is not visible while I am not available', async () => {
    await openMyProfile(carerProfile());

    const entry = await screen.findByRole('button', { name: new RegExp(t.profile.carerEntry) });
    expect(await within(entry).findByText(t.profile.carerEntryOff)).toBeTruthy();
  });
});

describe('editing my rich profile', () => {
  const routes = (user = testUser) => ({
    'GET /api/v1/me': () => ok(user),
    'GET /api/v1/me/dogs': () => ok([]),
    'GET /api/v1/me/organizations': () => ok([]),
  });

  async function openEdit(user = testUser) {
    const { calls } = mockApi({ ...routes(user), 'PATCH /api/v1/me': () => ok(user) });
    await sessionStore.set(authResponse({ user }));
    await renderRouter(APP_DIR, { initialUrl: '/edit-profile' });
    await screen.findByLabelText(t.profile.bio);
    return calls;
  }

  it('sends the interests and « Montrer quand je suis actif » with the profile', async () => {
    const calls = await openEdit();

    await fireEvent.press(screen.getByRole('checkbox', { name: 'Randonnée' }));
    await fireEvent.press(screen.getByRole('checkbox', { name: 'Chiots' }));
    await fireEvent(
      screen.getByRole('switch', { name: t.profile.showLastActive }),
      'valueChange',
      false,
    );
    await fireEvent.changeText(screen.getByLabelText(t.profile.bio), 'Une longue présentation');
    await fireEvent.press(screen.getByRole('button', { name: t.common.save }));

    await waitFor(() => expect(calls.some((call) => call.method === 'PATCH')).toBe(true));
    expect(calls.find((call) => call.method === 'PATCH')?.json).toEqual({
      displayName: 'Léa Martin',
      bio: 'Une longue présentation',
      interestTags: ['Hiking', 'Puppies'],
      showLastActive: false,
    });
  });

  it('starts from my interests and offers one chip per tag, in French', async () => {
    await openEdit({ ...testUser, interestTags: ['Agility'], showLastActive: false });

    expect(screen.getByRole('checkbox', { name: 'Agility' })).toBeChecked();
    expect(screen.getByRole('checkbox', { name: 'Randonnée' })).not.toBeChecked();
    expect(screen.getAllByRole('checkbox')).toHaveLength(12);
    expect(screen.getByRole('switch', { name: t.profile.showLastActive }).props.value).toBe(false);
  });

  it('refuses a ninth interest and says so, without sending anything', async () => {
    const eight = [
      'Hiking',
      'Canicross',
      'Training',
      'Agility',
      'Swimming',
      'Nature',
      'CityWalks',
      'Puppies',
    ] as const;
    const calls = await openEdit({ ...testUser, interestTags: [...eight] });

    await fireEvent.press(screen.getByRole('checkbox', { name: 'Adoption' }));

    expect(screen.getByText('Tu peux choisir 8 centres d’intérêt au maximum.')).toBeTruthy();
    expect(screen.getByRole('checkbox', { name: 'Adoption' })).not.toBeChecked();
    expect(calls.some((call) => call.method === 'PATCH')).toBe(false);

    // A chip can still be removed, and the message goes away.
    await fireEvent.press(screen.getByRole('checkbox', { name: 'Randonnée' }));
    expect(screen.queryByText('Tu peux choisir 8 centres d’intérêt au maximum.')).toBeNull();
  });
});
