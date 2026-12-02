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
  it('puts the content kind (message) first, then person, dog and walk', () => {
    expect(reportKinds).toEqual(['message', 'user', 'dog', 'walk']);
    expect(contentReportKinds).toEqual(['message']);
  });

  it('recognises a kind and a content kind', () => {
    expect(reportKinds.every(isReportKind)).toBe(true);
    expect(isReportKind('souvenir')).toBe(false);
    expect(isReportKind(undefined)).toBe(false);
    expect(isContentReportKind('message')).toBe(true);
    expect(isContentReportKind('user')).toBe(false);
  });
});

describe('reportTarget', () => {
  it('sends a message as content, with no V1 target (the API refuses both together)', () => {
    expect(reportTarget('message', id)).toEqual({ contentKind: 'Message', contentId: id });
  });

  it.each([
    ['user', { targetUserId: id }],
    ['dog', { targetDogId: id }],
    ['walk', { walkId: id }],
  ] as const)('keeps the V1 target of a %s, with no content', (kind, expected) => {
    expect(reportTarget(kind, id)).toEqual(expected);
  });
});

describe('reportTypesFor', () => {
  it('offers the content categories for a message and the incident ones for the rest', () => {
    expect(reportTypesFor('message')).toEqual([
      'InappropriateContent',
      'Spam',
      'Harassment',
      'PrivacyViolation',
    ]);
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
  });
});
