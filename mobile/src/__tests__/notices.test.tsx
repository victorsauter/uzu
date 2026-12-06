import { act, fireEvent, renderRouter, screen } from 'expo-router/testing-library';

import { CARE_DISCLAIMER_STORAGE_KEY } from '@/lib/careDisclaimer';
import { sessionStore } from '@/auth/sessionStore';
import { t } from '@/strings';
import { authResponse, otherDog, participant, testDog, walkDetail } from '@/test/fixtures';
import { mockApi, ok } from '@/test/mockApi';

/**
 * The warnings and notices of task 65, each shown where it helps and once: the leash and muzzle
 * reminder on the walk page and in the registration panel, the notice about people on photos in the
 * souvenir composer, and the care disclaimer (the address goes through the discussion).
 */

const APP_DIR = './src/app';
const walk = walkDetail();
const walkPath = `/api/v1/walks/${walk.id}`;

afterEach(async () => {
  await act(() => sessionStore.clear());
  jest.restoreAllMocks();
});

async function openWalk(detail = walk, myDogs = [testDog]) {
  mockApi({
    [`GET ${walkPath}`]: () => ok(detail),
    'GET /api/v1/me/dogs': () => ok(myDogs),
  });
  await sessionStore.set(authResponse());
  await renderRouter(APP_DIR, { initialUrl: `/walks/${walk.id}` });
  await screen.findByText(detail.title);
}

describe('the leash and muzzle banner of the walk page', () => {
  const category1Dog = { ...otherDog, legalCategory: 'Category1' } as const;
  const category2Dog = { ...otherDog, id: 'dog-cat-2', legalCategory: 'Category2' } as const;

  it('shows once when a participating dog is of category 1', async () => {
    await openWalk(walkDetail({ participants: [participant(category1Dog, 'reg-1')] }));
    expect(screen.getAllByText(t.walk.legalBanner)).toHaveLength(1);
  });

  it('shows once, not per dog, when several dogs are of category 1 or 2', async () => {
    await openWalk(
      walkDetail({
        participants: [participant(category1Dog, 'reg-1'), participant(category2Dog, 'reg-2')],
      }),
    );
    expect(screen.getAllByText(t.walk.legalBanner)).toHaveLength(1);
  });

  it('does not show when no participating dog is of category 1 or 2', async () => {
    await openWalk(walkDetail({ participants: [participant(otherDog, 'reg-1')] }));
    expect(screen.queryByText(t.walk.legalBanner)).toBeNull();
  });

  it('does not show on a walk without participants', async () => {
    await openWalk(walkDetail({ participants: [] }));
    expect(screen.queryByText(t.walk.legalBanner)).toBeNull();
  });

  it('keeps the per-row badge of the dog next to the banner', async () => {
    await openWalk(walkDetail({ participants: [participant(category1Dog, 'reg-1')] }));
    expect(screen.getByText('Catégorie 1 · muselière')).toBeTruthy();
  });
});

describe('the reminder of the registration panel', () => {
  const myCategory2Dog = { ...testDog, id: 'dog-mine-2', name: 'Rex', legalCategory: 'Category2' };

  it('appears once a category 1 or 2 dog is chosen, and goes when it is unchecked', async () => {
    await openWalk(walk, [testDog, myCategory2Dog] as never);
    // Only the first dog is chosen beforehand, without a category: nothing to warn about.
    expect(screen.queryByText(t.walk.legalRegisterReminder)).toBeNull();

    await fireEvent.press(await screen.findByRole('checkbox', { name: 'Rex' }));
    expect(screen.getAllByText(t.walk.legalRegisterReminder)).toHaveLength(1);

    // A chosen dog reads « choisi » (the dog selector, charter 4.12).
    await fireEvent.press(screen.getByRole('checkbox', { name: 'Rex, choisi' }));
    expect(screen.queryByText(t.walk.legalRegisterReminder)).toBeNull();
  });

  it('does not appear for a dog without a category', async () => {
    await openWalk(walk, [testDog, myCategory2Dog] as never);
    // The first dog, chosen beforehand, has no category.
    await screen.findByRole('checkbox', { name: `${testDog.name}, choisi` });
    expect(screen.queryByText(t.walk.legalRegisterReminder)).toBeNull();
  });
});

describe('the notice about people on photos, in the souvenir composer', () => {
  it('shows once, under the photos hint', async () => {
    mockApi({
      'GET /api/v1/me/dogs': () => ok([testDog]),
      'GET /api/v1/me/walks': () => ok([]),
    });
    await sessionStore.set(authResponse());
    await renderRouter(APP_DIR, { initialUrl: '/souvenirs/new' });
    await screen.findByRole('button', { name: t.souvenir.publish });

    expect(screen.getAllByText(t.souvenir.photosPeopleNotice)).toHaveLength(1);
    expect(t.souvenir.photosPeopleNotice).toMatch(/personnes visibles/);
    expect(t.souvenir.photosPeopleNotice).toMatch(/enfants/);
  });
});

describe('the care disclaimer', () => {
  it('puts people in touch, advises meeting on a walk, and says where the address goes', () => {
    expect(t.care.disclaimer).toMatch(/^Uzu met en relation/);
    expect(t.care.disclaimer).toMatch(/ne vérifie pas les personnes/);
    expect(t.care.disclaimer).toMatch(/de préférence en balade/);
    expect(t.care.disclaimer).toMatch(/adresse ne se donne que dans la discussion/);
    expect(t.care.addressNote).toMatch(/dans la discussion/);
    expect(t.care.addressLater).toMatch(/dans la discussion/);
  });

  it('shows once on the request form, with the address sentence, until it is accepted', async () => {
    mockApi({
      'GET /api/v1/me/dogs': () => ok([testDog]),
      'GET /api/v1/me/friends': () => ok({ items: [], next: null }),
      'GET /api/v1/me/walk-buddies': () => ok([]),
    });
    await sessionStore.set(authResponse());
    await renderRouter(APP_DIR, { initialUrl: '/care-requests/new' });

    expect(await screen.findAllByText(t.care.disclaimer)).toHaveLength(1);
    await fireEvent.press(screen.getByRole('button', { name: t.care.disclaimerAccept }));
    expect(screen.queryByText(t.care.disclaimer)).toBeNull();
    const store = (jest.requireMock('expo-secure-store') as { __store: Map<string, string> })
      .__store;
    expect(store.get(CARE_DISCLAIMER_STORAGE_KEY)).toBe('1');
  });
});
