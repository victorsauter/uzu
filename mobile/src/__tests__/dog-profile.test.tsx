import { act, fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';
import { Alert } from 'react-native';

import type { Dog, DogBuddy } from '@/api/types';

import { sessionStore } from '@/auth/sessionStore';
import { BirthdayBadge, ParticipantRow } from '@/components';
import { toApiDate } from '@/lib/age';
import { format, plural, t } from '@/strings';
import { authResponse, otherDog, participant, testDog } from '@/test/fixtures';
import { mockApi, ok, problemResponse } from '@/test/mockApi';
import { renderWithTheme } from '@/test/render';

const APP_DIR = './src/app';
const dogPath = `/api/v1/dogs/${testDog.id}`;
const buddiesPath = `${dogPath}/buddies`;
const reminder = t.dog.legalReminder;

afterEach(async () => {
  await act(() => sessionStore.clear());
  jest.restoreAllMocks();
});

async function signIn() {
  await sessionStore.set(authResponse());
}

const buddy = (id: string, name: string, sharedWalks: number): DogBuddy => ({
  dog: {
    id,
    name,
    photoUrl: null,
    photoThumbnailUrl: null,
    photoPlaceholder: null,
    size: 'Small',
    legalCategory: 'None',
  },
  sharedWalks,
});

async function openDog(dog: Dog, buddies: DogBuddy[] | 'unavailable' = []) {
  const { calls } = mockApi({
    [`GET ${dogPath}`]: () => ok(dog),
    [`GET ${buddiesPath}`]: () =>
      buddies === 'unavailable' ? problemResponse(404, 'dog.not_found') : ok(buddies),
  });
  await signIn();
  await renderRouter(APP_DIR, { initialUrl: `/dogs/${dog.id}` });
  await screen.findByText(dog.name);
  return calls;
}

describe('« Il adore »', () => {
  it('shows only the lines that are filled in', async () => {
    await openDog({ ...testDog, favoriteToy: 'Balle de tennis', favoriteTerrain: 'Forêt' });
    expect(await screen.findByText(t.dog.favoritesTitle)).toBeTruthy();
    expect(screen.getByText('Balle de tennis')).toBeTruthy();
    expect(screen.getByText(t.dog.favoriteToy)).toBeTruthy();
    expect(screen.getByText('Forêt')).toBeTruthy();
    expect(screen.getByText(t.dog.favoriteTerrain)).toBeTruthy();
    expect(screen.queryByText(t.dog.favoriteTreat)).toBeNull();
  });

  it('is absent when the three are empty (null or blank)', async () => {
    await openDog({ ...testDog, favoriteToy: null, favoriteTreat: '  ', favoriteTerrain: null });
    expect(screen.getByText(t.dog.characterTitle)).toBeTruthy();
    expect(screen.queryByText(t.dog.favoritesTitle)).toBeNull();
    expect(screen.queryByTestId('dog-favorites')).toBeNull();
  });
});

describe('« Ses copains de balade »', () => {
  it('lists the buddies in the order given, with their shared walks', async () => {
    await openDog(testDog, [buddy('b1', 'Pixel', 7), buddy('b2', 'Moka', 1)]);
    expect(await screen.findByText(t.dog.buddiesTitle)).toBeTruthy();
    expect(screen.getByText('Pixel')).toBeTruthy();
    expect(screen.getByText('7 balades')).toBeTruthy();
    expect(screen.getByText('Moka')).toBeTruthy();
    expect(screen.getByText('1 balade')).toBeTruthy();
    const names = screen.getAllByText(/^(Pixel|Moka)$/).map((node) => node.props.children);
    expect(names).toEqual(['Pixel', 'Moka']);
  });

  it('is absent when the dog has no buddy', async () => {
    const calls = await openDog(testDog, []);
    await waitFor(() => expect(calls.some((call) => call.path === buddiesPath)).toBe(true));
    expect(screen.queryByText(t.dog.buddiesTitle)).toBeNull();
    expect(screen.queryByTestId('dog-buddies')).toBeNull();
  });

  it('is absent, without an error, when the buddies cannot be read', async () => {
    const calls = await openDog(testDog, 'unavailable');
    await waitFor(() => expect(calls.some((call) => call.path === buddiesPath)).toBe(true));
    expect(screen.queryByText(t.dog.buddiesTitle)).toBeNull();
    expect(screen.getByText('Biscotte')).toBeTruthy();
  });

  it('opens the page of the buddy that is touched', async () => {
    mockApi({
      [`GET ${dogPath}`]: () => ok(testDog),
      [`GET ${buddiesPath}`]: () => ok([buddy(otherDog.id, 'Pixel', 7)]),
      [`GET /api/v1/dogs/${otherDog.id}`]: () => ok(otherDog),
      [`GET /api/v1/dogs/${otherDog.id}/buddies`]: () => ok([]),
    });
    await signIn();
    await renderRouter(APP_DIR, { initialUrl: `/dogs/${testDog.id}` });
    await fireEvent.press(
      await screen.findByRole('button', {
        name: format(t.dog.buddyA11y, { name: 'Pixel', walks: '7 balades' }),
      }),
    );
    expect(screen).toHavePathname(`/dogs/${otherDog.id}`);
  });
});

describe('legal category reminder', () => {
  it.each([
    ['Category1', 'Catégorie 1 · muselière'],
    ['Category2', 'Catégorie 2 · muselière'],
  ] as const)('shows « Laisse et muselière obligatoires » for %s', async (legalCategory, badge) => {
    await openDog({ ...testDog, legalCategory });
    expect(await screen.findByText(reminder)).toBeTruthy();
    expect(screen.getByText(badge)).toBeTruthy();
  });

  it('shows nothing for a dog without a category', async () => {
    await openDog({ ...testDog, legalCategory: 'None' });
    expect(screen.queryByText(reminder)).toBeNull();
    expect(screen.queryByText(/muselière/)).toBeNull();
  });

  it('appears on the dog’s line of a walk’s participants, and not for a dog without one', async () => {
    const noop = jest.fn();
    await renderWithTheme(
      <>
        <ParticipantRow
          participant={participant({ ...otherDog, legalCategory: 'Category2' }, 'r1')}
          onOpenDog={noop}
          onOpenOwner={noop}
        />
        <ParticipantRow
          participant={participant({ ...testDog, name: 'Nala' }, 'r2')}
          onOpenDog={noop}
          onOpenOwner={noop}
        />
      </>,
    );
    expect(screen.getAllByText(/muselière/)).toHaveLength(1);
    expect(screen.getByText('Catégorie 2 · muselière')).toBeTruthy();
  });
});

describe('birthday highlight', () => {
  /** The birth date of a dog that turns `years` years old `inDays` days from today. */
  function birthDateIn(inDays: number, years = 4) {
    const today = new Date();
    return toApiDate(
      new Date(today.getFullYear() - years, today.getMonth(), today.getDate() + inDays),
    );
  }

  it('celebrates the day itself, with the age', async () => {
    await openDog({ ...testDog, birthDate: birthDateIn(0) });
    expect(await screen.findByText(t.dog.birthdayToday)).toBeTruthy();
    expect(screen.getByText(format(t.dog.birthdayTurnsToday, { age: '4 ans' }))).toBeTruthy();
  });

  it('announces a birthday within the week', async () => {
    await openDog({ ...testDog, birthDate: birthDateIn(3) });
    expect(await screen.findByText(format(t.dog.birthdaySoon, { count: 3 }))).toBeTruthy();
    expect(screen.getByText(format(t.dog.birthdayTurnsSoon, { age: '4 ans' }))).toBeTruthy();
  });

  it('is absent when the birthday is further than a week away', async () => {
    await openDog({ ...testDog, birthDate: birthDateIn(40) });
    expect(screen.queryByTestId('dog-birthday')).toBeNull();
  });

  it('is absent without a birth date', async () => {
    await openDog({ ...testDog, birthDate: null });
    expect(screen.queryByTestId('dog-birthday')).toBeNull();
  });
});

describe('BirthdayBadge', () => {
  const now = new Date(2027, 1, 26, 10); // 26 February 2027, a year without a 29 February

  it('says « demain » the day before, and counts the days after that', async () => {
    await renderWithTheme(<BirthdayBadge birthDate="2022-02-27" now={now} />);
    expect(screen.getByText(t.dog.birthdayTomorrow)).toBeTruthy();
    expect(screen.getByText('Il aura 5 ans.')).toBeTruthy();
  });

  it('a dog born on 29 February is celebrated on the 28th in a non-leap year', async () => {
    await renderWithTheme(<BirthdayBadge birthDate="2020-02-29" now={now} />);
    // 26 February → 28 February: in two days, for a 7 year old.
    expect(screen.getByText(format(t.dog.birthdaySoon, { count: 2 }))).toBeTruthy();
    expect(screen.getByText('Il aura 7 ans.')).toBeTruthy();
  });

  it('a dog born on 29 February is celebrated today on the 28th', async () => {
    await renderWithTheme(<BirthdayBadge birthDate="2020-02-29" now={new Date(2027, 1, 28)} />);
    expect(screen.getByText(t.dog.birthdayToday)).toBeTruthy();
    expect(screen.getByText('Il a maintenant 7 ans.')).toBeTruthy();
  });

  it('shows nothing for a birthday beyond the week, or a dog under a year old', async () => {
    await renderWithTheme(
      <>
        <BirthdayBadge birthDate="2022-03-20" now={now} />
        <BirthdayBadge birthDate="2027-02-27" now={now} />
      </>,
    );
    expect(screen.queryByTestId('dog-birthday')).toBeNull();
  });
});

describe('dog form: « Il adore » and category', () => {
  it('edits: shows what is filled in and sends the four fields', async () => {
    const dog: Dog = {
      ...testDog,
      favoriteToy: 'Balle',
      favoriteTreat: null,
      favoriteTerrain: 'Forêt',
      legalCategory: 'Category1',
    };
    const { calls } = mockApi({
      [`GET ${dogPath}`]: () => ok(dog),
      [`PATCH ${dogPath}`]: (req) => ok({ ...dog, ...(req.json as object) }),
    });
    await signIn();
    await renderRouter(APP_DIR, { initialUrl: `/dogs/${testDog.id}/edit` });
    await screen.findByDisplayValue('Biscotte');
    expect(screen.getByDisplayValue('Balle')).toBeTruthy();
    expect(screen.getByLabelText(t.dog.favoriteTreat).props.value).toBe('');
    expect(screen.getByRole('radio', { name: 'Catégorie 1', checked: true })).toBeTruthy();

    // Clear the toy, fill the treat, change the category.
    await fireEvent.changeText(screen.getByLabelText(t.dog.favoriteToy), '');
    await fireEvent.changeText(screen.getByLabelText(t.dog.favoriteTreat), ' Jambon ');
    await fireEvent.press(screen.getByRole('radio', { name: 'Catégorie 2' }));
    await fireEvent.press(screen.getByRole('button', { name: t.common.save }));

    await waitFor(() => expect(calls.some((call) => call.method === 'PATCH')).toBe(true));
    expect(calls.find((call) => call.method === 'PATCH')!.json).toMatchObject({
      favoriteToy: null,
      favoriteTreat: 'Jambon',
      favoriteTerrain: 'Forêt',
      legalCategory: 'Category2',
    });
  });

  it('sends « None » to remove the category, never null', async () => {
    const dog: Dog = { ...testDog, legalCategory: 'Category1' };
    const { calls } = mockApi({
      [`GET ${dogPath}`]: () => ok(dog),
      [`PATCH ${dogPath}`]: () => ok(dog),
    });
    await signIn();
    await renderRouter(APP_DIR, { initialUrl: `/dogs/${testDog.id}/edit` });
    await screen.findByDisplayValue('Biscotte');
    await fireEvent.press(screen.getByRole('radio', { name: 'Catégorie 1' }));
    await fireEvent.press(screen.getAllByRole('radio', { name: 'Aucune' }).at(-1)!);
    await fireEvent.press(screen.getByRole('button', { name: t.common.save }));
    await waitFor(() => expect(calls.some((call) => call.method === 'PATCH')).toBe(true));
    expect((calls.find((call) => call.method === 'PATCH')!.json as Dog).legalCategory).toBe('None');
  });

  it('refuses a favourite of more than 60 characters before sending anything', async () => {
    const { calls } = mockApi({ [`GET ${dogPath}`]: () => ok(testDog) });
    await signIn();
    await renderRouter(APP_DIR, { initialUrl: `/dogs/${testDog.id}/edit` });
    await screen.findByDisplayValue('Biscotte');
    // The field's own limit stops typing at 60: a longer value can only come from a paste.
    await fireEvent.changeText(screen.getByLabelText(t.dog.favoriteToy), 'x'.repeat(61));
    await fireEvent.press(screen.getByRole('button', { name: t.common.save }));
    expect(await screen.findByText(/60/)).toBeTruthy();
    expect(calls.some((call) => call.method === 'PATCH')).toBe(false);
  });

  describe('creation', () => {
    const created = { ...testDog, id: 'new-dog-id', name: 'Nala' };

    async function fill() {
      await fireEvent.changeText(screen.getByLabelText(t.dog.name), 'Nala');
      await fireEvent.press(screen.getByRole('radio', { name: 'Petit' }));
      await fireEvent.press(screen.getByRole('radio', { name: 'Sélectif' }));
      await fireEvent.press(screen.getAllByRole('radio', { name: 'Aucune' })[0]!);
      await fireEvent.press(screen.getByRole('radio', { name: 'En laisse' }));
    }

    it('creates the dog, then patches « Il adore » and the category onto it', async () => {
      const { calls } = mockApi({
        'POST /api/v1/dogs': () => ok(created),
        'PATCH /api/v1/dogs/new-dog-id': () =>
          ok({ ...created, favoriteToy: 'Balle', legalCategory: 'Category1' }),
        'GET /api/v1/dogs/new-dog-id': () => ok(created),
      });
      await signIn();
      await renderRouter(APP_DIR, { initialUrl: '/dogs/new' });
      await screen.findByLabelText(t.dog.name);
      await fill();
      await fireEvent.changeText(screen.getByLabelText(t.dog.favoriteToy), ' Balle ');
      await fireEvent.press(screen.getByRole('radio', { name: 'Catégorie 1' }));
      await fireEvent.press(screen.getByRole('button', { name: t.dog.add }));

      await waitFor(() => expect(screen).toHavePathname('/dogs/new-dog-id'));
      const writes = calls.filter((call) => call.method !== 'GET');
      expect(writes.map((call) => `${call.method} ${call.path}`)).toEqual([
        'POST /api/v1/dogs',
        'PATCH /api/v1/dogs/new-dog-id',
      ]);
      // POST /dogs takes neither of them.
      expect(writes[0]!.json).not.toHaveProperty('favoriteToy');
      expect(writes[0]!.json).not.toHaveProperty('legalCategory');
      expect(writes[1]!.json).toEqual({ favoriteToy: 'Balle', legalCategory: 'Category1' });
    });

    it('sends no second request when nothing was filled in', async () => {
      const { calls } = mockApi({
        'POST /api/v1/dogs': () => ok(created),
        'GET /api/v1/dogs/new-dog-id': () => ok(created),
      });
      await signIn();
      await renderRouter(APP_DIR, { initialUrl: '/dogs/new' });
      await screen.findByLabelText(t.dog.name);
      await fill();
      await fireEvent.press(screen.getByRole('button', { name: t.dog.add }));
      await waitFor(() => expect(screen).toHavePathname('/dogs/new-dog-id'));
      expect(calls.some((call) => call.method === 'PATCH')).toBe(false);
    });

    it('opens the dog and says so when the second request fails', async () => {
      const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
      mockApi({
        'POST /api/v1/dogs': () => ok(created),
        'PATCH /api/v1/dogs/new-dog-id': () => problemResponse(400, 'validation.failed'),
        'GET /api/v1/dogs/new-dog-id': () => ok(created),
      });
      await signIn();
      await renderRouter(APP_DIR, { initialUrl: '/dogs/new' });
      await screen.findByLabelText(t.dog.name);
      await fill();
      await fireEvent.press(screen.getByRole('radio', { name: 'Catégorie 2' }));
      await fireEvent.press(screen.getByRole('button', { name: t.dog.add }));

      await waitFor(() => expect(screen).toHavePathname('/dogs/new-dog-id'));
      expect(alert).toHaveBeenCalledWith(t.dog.createdDetailsFailed, expect.any(String));
    });
  });
});

describe('strings', () => {
  it('pluralizes shared walks', () => {
    expect(plural(t.dog.buddyWalks, 0)).toBe('0 balade');
    expect(plural(t.dog.buddyWalks, 1)).toBe('1 balade');
    expect(plural(t.dog.buddyWalks, 2)).toBe('2 balades');
  });
});
