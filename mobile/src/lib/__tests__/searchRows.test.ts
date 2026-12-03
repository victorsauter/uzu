import { searchMember, searchOrganization } from '@/test/fixtures';

import { memberLine, organizationLine } from '../searchRows';

describe('organizationLine', () => {
  it('joins the kind, the city and the distance', () => {
    expect(organizationLine(searchOrganization())).toBe('Pension · Altkirch · 3,2 km');
    expect(organizationLine(searchOrganization({ kind: 'Educator', distanceMeters: 450 }))).toBe(
      'Éducateur · Altkirch · 450 m',
    );
  });

  it('leaves out what is missing', () => {
    expect(organizationLine(searchOrganization({ city: null }))).toBe('Pension · 3,2 km');
    expect(organizationLine(searchOrganization({ distanceMeters: null }))).toBe(
      'Pension · Altkirch',
    );
    expect(organizationLine(searchOrganization({ city: ' ', distanceMeters: null }))).toBe(
      'Pension',
    );
  });
});

describe('memberLine', () => {
  const milo = { id: 'd1', name: 'Milo' };
  const nala = { id: 'd2', name: 'Nala' };

  it('says friend, or the friends in common, then the dogs', () => {
    expect(memberLine(searchMember({ isFriend: true, dogs: [milo, nala] }))).toBe(
      'Ami · avec Milo, Nala',
    );
    expect(memberLine(searchMember({ mutualFriendsCount: 1, dogs: [milo] }))).toBe(
      '1 ami en commun · avec Milo',
    );
    expect(memberLine(searchMember({ mutualFriendsCount: 3 }))).toBe('3 amis en commun');
  });

  it('prefers « Ami » to the count, and is empty when there is nothing to say', () => {
    expect(memberLine(searchMember({ isFriend: true, mutualFriendsCount: 4 }))).toBe('Ami');
    expect(memberLine(searchMember())).toBe('');
  });

  it('never carries a distance or a place', () => {
    const line = memberLine(searchMember({ isFriend: true, mutualFriendsCount: 2, dogs: [milo] }));
    expect(line).not.toMatch(/\bkm\b|\bm\b|Altkirch/);
  });
});
