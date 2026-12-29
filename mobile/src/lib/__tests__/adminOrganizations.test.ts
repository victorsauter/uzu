import { ApiError } from '@/api/errors';
import type { OrganizationEventKind } from '@/api/enums';
import { t } from '@/strings';
import { frenchSpaces } from '@/strings/frenchSpaces';
import {
  adminChangeRequest,
  adminOrganization,
  adminOrganizationDetail,
  changeRequestFixture,
  otherUser,
  photoFixture,
  testUser,
} from '@/test/fixtures';

import { validateAdminReason } from '../admin';
import {
  besideStateBadges,
  changeFacts,
  earlierRequestTexts,
  isOutdatedChange,
  lastEventText,
  missingFromPage,
  notWaitingText,
  organizationState,
  ownerDateText,
  refusalBanner,
  refusedAcceptanceText,
  refusedApprovalText,
  requestedFacts,
  sentMomentText,
  stateBadge,
  waitingSinceText,
} from '../adminOrganizations';
import { formatRequestedAt, formatSince } from '../dates';
import { askedChange, askedLines } from '../organizationChange';

const approvedAt = '2026-06-06T10:00:00+02:00';
const now = new Date('2026-12-23T18:02:00+01:00');
const conflict = (code: string) =>
  new ApiError({ kind: 'http', status: 409, problem: { status: 409, code } as never });

beforeEach(() => {
  jest.useFakeTimers({ now });
});
afterEach(() => {
  jest.useRealTimers();
});

describe('the state of an organisation', () => {
  it.each([
    ['Pending', null, 'Pending', 'En attente', 'warning'],
    // Sent again after a withdrawal: it waits.
    ['Pending', approvedAt, 'Pending', 'En attente', 'warning'],
    ['Approved', approvedAt, 'Approved', 'Validée', 'success'],
    ['Rejected', null, 'Rejected', 'Refusée', 'danger'],
    ['Rejected', approvedAt, 'Withdrawn', 'Validation retirée', 'danger'],
    ['Closed', approvedAt, 'Closed', 'Fermée', 'neutral'],
  ] as const)('%s, approved on %s: %s, « %s »', (status, at, state, label, tone) => {
    const organization = adminOrganization({ status, approvedAt: at });
    expect(organizationState(organization)).toBe(state);
    expect(stateBadge(organization)).toEqual({ label, tone });
  });

  it('adds what waits beside the state', () => {
    const labels = (overrides: Parameters<typeof adminOrganization>[0]) =>
      besideStateBadges(adminOrganization(overrides)).map(({ label, tone }) => [label, tone]);
    expect(labels({})).toEqual([]);
    expect(labels({ status: 'Approved', approvedAt, changeRequested: true })).toEqual([
      ['Changement demandé', 'warning'],
    ]);
    expect(labels({ resubmittedAt: approvedAt })).toEqual([['Renvoyée après un refus', 'info']]);
    // Not drawn: it was never refused.
    expect(labels({ approvedAt, resubmittedAt: approvedAt })).toEqual([
      ['Renvoyée après un retrait', 'info'],
    ]);
    // Refused again since: it no longer waits.
    expect(labels({ status: 'Rejected', resubmittedAt: approvedAt })).toEqual([]);
  });
});

describe('dates inside a sentence', () => {
  it.each([
    ['2026-12-23T18:01:40+01:00', 'à l’instant'],
    ['2026-12-23T18:01:00+01:00', 'il y a 1 minute'],
    ['2026-12-23T17:20:00+01:00', 'il y a 42 minutes'],
    ['2026-12-23T17:00:00+01:00', 'il y a 1 heure'],
    ['2026-12-23T14:20:00+01:00', 'il y a 3 heures'],
    ['2026-12-22T19:05:00+01:00', 'hier'],
    ['2026-12-21T09:12:00+01:00', 'il y a 2 jours'],
    ['2026-12-17T09:00:00+01:00', 'il y a 6 jours'],
    ['2026-12-16T09:00:00+01:00', 'le 16 décembre'],
    ['2025-12-16T09:00:00+01:00', 'le 16 décembre 2025'],
  ])('%s: « %s »', (at, text) => {
    expect(formatSince(at)).toBe(text);
  });

  it('gives the time of yesterday when asked', () => {
    expect(formatSince('2026-12-22T19:05:00+01:00', { time: true })).toBe('hier à 19:05');
    expect(formatSince('2026-12-21T09:12:00+01:00', { time: true })).toBe('il y a 2 jours');
  });

  it.each([
    ['2026-12-23T08:15:00+01:00', 'ce matin à 08:15'],
    ['2026-12-23T14:20:00+01:00', 'aujourd’hui à 14:20'],
    ['2026-12-22T08:42:00+01:00', 'hier à 08:42'],
    ['2026-12-15T18:42:00+01:00', 'mardi 15 décembre à 18:42'],
  ])('says when a change was asked for: %s, « %s »', (at, text) => {
    expect(formatRequestedAt(at)).toBe(text);
  });
});

describe('the last event of a row', () => {
  it.each([
    ['Submitted', '2026-12-21T09:12:00+01:00', 'Envoyée il y a 2 jours'],
    ['Resubmitted', '2026-12-22T19:05:00+01:00', 'Renvoyée hier à 19:05'],
    ['ChangeRequested', '2026-12-23T14:20:00+01:00', 'Demande envoyée il y a 3 heures'],
    ['Rejected', '2026-12-09T10:00:00+01:00', 'Refusée le 9 décembre'],
    ['ApprovalWithdrawn', '2026-12-14T10:00:00+01:00', 'Retirée le 14 décembre'],
    ['Approved', '2026-10-03T10:00:00+02:00', 'Validée le 3 octobre'],
    ['Closed', '2026-09-12T10:00:00+02:00', 'Fermée le 12 septembre'],
    // A decision always says its day, today included.
    ['Approved', '2026-12-23T10:00:00+01:00', 'Validée le 23 décembre'],
    // Not drawn: a date older than the feature. Never the creation date in its place.
    ['Rejected', null, 'Refusée à une date inconnue'],
    ['ApprovalWithdrawn', null, 'Retirée à une date inconnue'],
    ['Approved', null, 'Validée à une date inconnue'],
    ['Closed', null, 'Fermée à une date inconnue'],
  ] as [OrganizationEventKind, string | null, string][])('%s at %s: « %s »', (kind, at, text) => {
    expect(lastEventText(adminOrganization({ lastEvent: { kind, at } }))).toBe(text);
  });
});

describe('the dates of a sending and of an approval', () => {
  const createdAt = '2026-12-21T09:12:00+01:00';
  const resubmittedAt = '2026-12-22T19:05:00+01:00';

  it('dates the last sending, not the creation', () => {
    expect(waitingSinceText({ createdAt, resubmittedAt: null })).toBe('Envoyée il y a 2 jours');
    expect(waitingSinceText({ createdAt, resubmittedAt })).toBe('Envoyée hier');
    expect(sentMomentText({ createdAt, resubmittedAt: null })).toBe('Envoyée lun. 21 déc. à 09:12');
    expect(sentMomentText({ createdAt, resubmittedAt })).toBe('Renvoyée hier à 19:05');
  });

  it('says when an organisation was approved, the last time, or sent when it never was', () => {
    const text = (overrides: Parameters<typeof adminOrganizationDetail>[0]) =>
      ownerDateText(adminOrganizationDetail({ createdAt, ...overrides }));
    const lastApprovedAt = '2026-10-03T10:00:00+02:00';
    expect(text({ status: 'Approved', approvedAt, lastApprovedAt })).toBe(
      'Organisation validée le 3 octobre 2026',
    );
    expect(text({ status: 'Rejected', approvedAt, lastApprovedAt })).toBe(
      'Organisation validée le 3 octobre 2026',
    );
    expect(text({ status: 'Rejected' })).toBe('Envoyée le 21 décembre');
    expect(text({ status: 'Rejected', resubmittedAt })).toBe('Renvoyée le 22 décembre');
    // Not drawn: `approvedAt` is only the first approval, so it does not stand in.
    expect(text({ status: 'Approved', approvedAt })).toBe(
      'Organisation validée à une date inconnue',
    );
  });
});

describe('the earlier refusal of a page', () => {
  const rejectedAt = '2026-12-09T10:00:00+01:00';
  const banner = (overrides: Parameters<typeof adminOrganizationDetail>[0]) =>
    refusalBanner(adminOrganizationDetail(overrides));

  it('gives its date and its reason as typed, of a refusal and of a withdrawal', () => {
    // An ordinary space before « : »: the reason is not reworked.
    const rejectionReason = 'Trois points : photos, adresse !';
    const message = `Motif\u00A0: ${rejectionReason}`;
    expect(banner({ status: 'Rejected', rejectedAt, rejectionReason })).toEqual({
      title: 'Refusée le 9 décembre',
      message,
    });
    expect(banner({ status: 'Rejected', approvedAt, rejectedAt, rejectionReason })).toEqual({
      title: 'Validation retirée le 9 décembre',
      message,
    });
    expect(banner({ resubmittedAt: rejectedAt, rejectedAt, rejectionReason })).toEqual({
      title: 'Refusée le 9 décembre',
      message,
    });
  });

  it('says what is not known of a refusal older than the reasons', () => {
    expect(banner({ status: 'Rejected' })).toEqual({
      title: 'Refusée à une date inconnue',
      message: 'Aucun motif n’a été enregistré.',
    });
  });

  it('is not there without a refusal, nor once approved or closed', () => {
    expect(banner({})).toBeNull();
    expect(banner({ status: 'Approved', approvedAt })).toBeNull();
    expect(banner({ status: 'Closed', rejectedAt })).toBeNull();
  });
});

describe('what a page lacks', () => {
  const full = {
    photos: [photoFixture()],
    description: 'Une pension.',
    city: 'Altkirch',
    addressLabel: '8 chemin des Chênes',
    latitude: 47.6,
    longitude: 7.2,
    phone: '03 89 40 12 68',
  };
  const missing = (overrides: object) =>
    missingFromPage(adminOrganizationDetail({ ...full, ...overrides }));

  it.each([
    [{}, null],
    // One contact is enough, whichever.
    [{ phone: null, publicEmail: 'a@b.fr' }, null],
    // A point without a label shows on the map.
    [{ addressLabel: null }, null],
    // As drawn (A4).
    [
      { photos: [], addressLabel: null, latitude: null, longitude: null, phone: null },
      'Aucune photo, aucune adresse, aucun contact.',
    ],
    // Not drawn.
    [{ description: ' ', city: null }, 'Aucune description, aucune ville.'],
    [{ latitude: null, longitude: null }, 'Aucun emplacement sur la carte.'],
  ])('%j: %s', (overrides, text) => {
    expect(missing(overrides)).toBe(text);
  });
});

describe('« Valider » refused', () => {
  const read = { name: 'Pension des Trois Chênes', kind: 'Kennel' } as const;
  const changed = conflict('organization.changed_since_review');

  it.each([
    [{ ...read, name: 'Refuge' }, 'Le nom a changé'],
    [{ ...read, kind: 'Club' }, 'Le type a changé'],
    [{ name: 'Refuge', kind: 'Club' }, 'Le nom et le type ont changé'],
    // The page could not be read again yet: the message of the API.
    [read, 'Le nom ou le type a changé'],
  ] as const)('names what changed: %j', (current, start) => {
    expect(refusedApprovalText(changed, read, current)).toBe(
      `${start} depuis que tu as ouvert cette page. Relis-la avant de décider.`,
    );
  });

  it('gives any other refusal its own message, even when the name changed too', () => {
    expect(
      refusedApprovalText(conflict('organization.closed'), read, { ...read, name: 'Refuge' }),
    ).toBe(t.errors['organization.closed']);
  });
});

describe('a change request', () => {
  const name = changeRequestFixture();
  const kind = changeRequestFixture({
    requestedName: name.previousName,
    requestedKind: 'Kennel',
  });
  const both = changeRequestFixture({ requestedKind: 'Kennel' });

  it('says what is asked, one line each', () => {
    const { waitingName, waitingKind } = t.organization.change;
    const lines = { name: waitingName, kind: waitingKind };
    expect([name, kind, both].map(askedChange)).toEqual(['name', 'kind', 'both']);
    expect(askedLines(name, lines)).toEqual([frenchSpaces('Nouveau nom : Amicale canine du lac')]);
    expect(askedLines(kind, lines)).toEqual([frenchSpaces('Nouveau type : Pension')]);
    expect(askedLines(both, lines)).toHaveLength(2);
    expect(requestedFacts(name).map((fact) => fact.label)).toEqual(['Nom demandé']);
    expect(requestedFacts(kind).map((fact) => fact.label)).toEqual(['Type demandé']);
    expect(requestedFacts(both)).toHaveLength(2);
  });

  it('compares with today’s values while it waits, with the former ones once accepted', () => {
    // Accepted: the organisation already has the new name.
    const accepted = adminChangeRequest({ status: 'Accepted' });
    accepted.organization = { ...accepted.organization, name: accepted.requestedName };
    expect(changeFacts(accepted)).toEqual([
      { label: 'Ancien nom', value: 'Club canin du lac' },
      { label: 'Nom demandé', value: 'Amicale canine du lac', highlighted: false },
      { label: 'Type (ne change pas)', value: 'Club', wide: true },
    ]);
    expect(changeFacts(adminChangeRequest(both))).toEqual([
      { label: 'Nom actuel', value: 'Club canin du lac' },
      { label: 'Nom demandé', value: 'Amicale canine du lac', highlighted: true },
      { label: 'Type actuel', value: 'Club' },
      { label: 'Type demandé', value: 'Pension', highlighted: true },
    ]);
  });

  it('tells an earlier one: a name, a type or both, and what it replaced once accepted', () => {
    const at = { createdAt: '2026-10-03T10:00:00+02:00' };
    expect(earlierRequestTexts({ ...kind, ...at, status: 'Withdrawn' })).toEqual({
      asked: 'Pension',
      when: 'Type demandé le 3 octobre 2026',
      reason: null,
    });
    expect(earlierRequestTexts({ ...both, ...at, status: 'Declined' })).toMatchObject({
      asked: 'Amicale canine du lac · Pension',
      when: 'Nom et type demandés le 3 octobre 2026',
    });
    expect(earlierRequestTexts({ ...kind, ...at, status: 'Accepted' }).when).toBe(
      frenchSpaces('Type demandé le 3 octobre 2026, à la place de « Club »'),
    );
    expect(earlierRequestTexts({ ...both, ...at, status: 'Accepted' }).when).toBe(
      frenchSpaces(
        'Nom et type demandés le 3 octobre 2026, à la place de « Club canin du lac » et « Club »',
      ),
    );
  });

  it('says who ended it, except to the administrator who answered it', () => {
    const text = (
      status: 'Pending' | 'Accepted' | 'Declined' | 'Withdrawn' | 'Cancelled',
      { decidedBy = otherUser as typeof otherUser | null, sawItWait = true } = {},
    ) => notWaitingText(adminChangeRequest({ status, decidedBy }), { me: testUser.id, sawItWait });
    const ended = (end: string) => frenchSpaces(`Cette demande n’attend plus ta réponse : ${end}`);

    expect(text('Pending')).toBeNull();
    expect(text('Withdrawn')).toBe(ended('le responsable vient de l’annuler.'));
    // Opened long after, from a notification.
    expect(text('Withdrawn', { sawItWait: false })).toBe(ended('le responsable l’a annulée.'));
    expect(text('Accepted')).toBe(ended('un autre administrateur l’a acceptée.'));
    expect(text('Declined')).toBe(ended('un autre administrateur l’a refusée.'));
    expect(text('Declined', { decidedBy: null })).toBe(
      ended('un autre administrateur l’a refusée.'),
    );
    expect(text('Cancelled', { decidedBy: null })).toBe(ended('l’organisation a fermé.'));
    const mine = { ...otherUser, id: testUser.id };
    expect(text('Accepted', { decidedBy: mine })).toBeNull();
    expect(text('Declined', { decidedBy: mine })).toBeNull();
  });

  it('is outdated once the name or the type in force is no longer the one it recorded', () => {
    const request = adminChangeRequest();
    const now = (organization: Partial<typeof request.organization>) => ({
      ...request,
      organization: { ...request.organization, ...organization },
    });
    expect(isOutdatedChange(request)).toBe(false);
    // As the API compares them.
    expect(isOutdatedChange(now({ name: ` ${request.previousName} ` }))).toBe(false);
    expect(isOutdatedChange(now({ name: 'Autre club' }))).toBe(true);
    expect(isOutdatedChange(now({ kind: 'Kennel' }))).toBe(true);
  });

  it('says that an outdated one can only be refused', () => {
    expect(refusedAcceptanceText(conflict('organization.changed_since_review'))).toBe(
      'Le nom ou le type a changé depuis cette demande. Tu ne peux plus l’accepter, seulement la refuser.',
    );
    expect(refusedAcceptanceText(conflict('organization_change.not_pending'))).toBe(
      t.errors['organization_change.not_pending'],
    );
  });
});

it('asks for a reason of 3 to 500 characters, without the spaces around it', () => {
  const error = 'Écris un motif de 3 à 500 caractères.';
  expect(validateAdminReason('')).toBe(error);
  expect(validateAdminReason('  ab  ')).toBe(error);
  expect(validateAdminReason('abc')).toBeUndefined();
  expect(validateAdminReason('a'.repeat(500))).toBeUndefined();
  expect(validateAdminReason('a'.repeat(501))).toBe(error);
});
