import { enumValues } from '@/api/enums';

import {
  contentReportKinds,
  contentReportTypes,
  incidentReportTypes,
  isContentReportKind,
  isReportKind,
  reportHref,
  reportKinds,
  reportTarget,
  reportTypesFor,
} from '../report';

const id = '6f1d3c1e-0000-4000-8000-0000000000aa';

describe('report kinds', () => {
  it('puts the content kinds first (message, souvenir, photo, comment, review, care request, friend request), then person, dog and walk', () => {
    expect(reportKinds).toEqual([
      'message',
      'souvenir',
      'photo',
      'comment',
      'review',
      'careRequest',
      'friendRequest',
      'user',
      'dog',
      'walk',
    ]);
    expect(contentReportKinds).toEqual([
      'message',
      'souvenir',
      'photo',
      'comment',
      'review',
      'careRequest',
      'friendRequest',
    ]);
  });

  it('recognises a kind and a content kind', () => {
    expect(reportKinds.every(isReportKind)).toBe(true);
    expect(isReportKind('review')).toBe(true);
    expect(isReportKind('careRequest')).toBe(true);
    expect(isReportKind('friendRequest')).toBe(true);
    expect(isReportKind('friend-request')).toBe(false);
    expect(isContentReportKind('friendRequest')).toBe(true);
    expect(isReportKind(undefined)).toBe(false);
    expect(isContentReportKind('message')).toBe(true);
    expect(isContentReportKind('souvenir')).toBe(true);
    expect(isContentReportKind('user')).toBe(false);
  });
});

describe('reportTarget', () => {
  it.each([
    ['message', 'Message'],
    ['souvenir', 'Souvenir'],
    ['photo', 'Photo'],
    ['comment', 'Comment'],
    ['review', 'Review'],
    ['careRequest', 'CareRequest'],
    ['friendRequest', 'FriendRequest'],
  ] as const)(
    'sends a %s as content, with no V1 target (the API refuses both together)',
    (kind, contentKind) => {
      expect(reportTarget(kind, id)).toEqual({ contentKind, contentId: id });
    },
  );

  it.each([
    ['user', { targetUserId: id }],
    ['dog', { targetDogId: id }],
    ['walk', { walkId: id }],
  ] as const)('keeps the V1 target of a %s, with no content', (kind, expected) => {
    expect(reportTarget(kind, id)).toEqual(expected);
  });
});

describe('reportTypesFor', () => {
  it('offers the content categories for a piece of content and the incident ones for the rest', () => {
    for (const kind of contentReportKinds) {
      expect(reportTypesFor(kind)).toEqual([
        'InappropriateContent',
        'Spam',
        'Harassment',
        'PrivacyViolation',
      ]);
    }
    for (const kind of ['user', 'dog', 'walk'] as const) {
      expect(reportTypesFor(kind)).toEqual([
        'IncidentNoInjury',
        'Altercation',
        'BiteOrInjury',
        'HumanBehavior',
      ]);
    }
  });

  it('covers every category of the API, each in one list only', () => {
    const all = [...incidentReportTypes, ...contentReportTypes];
    expect([...all].sort()).toEqual([...enumValues.ReportType].sort());
    expect(new Set(all).size).toBe(all.length);
  });
});

describe('reportHref', () => {
  it('opens the report screen with the target and its name', () => {
    expect(reportHref('message', id, 'Hugo')).toEqual({
      pathname: '/report',
      params: { kind: 'message', id, name: 'Hugo' },
    });
    expect(reportHref('photo', id, 'Hugo')).toEqual({
      pathname: '/report',
      params: { kind: 'photo', id, name: 'Hugo' },
    });
  });
});
