import { frenchSpaces } from '@/strings/frenchSpaces';

import { organizationsToHandleSummary } from '../admin';

describe('what waits under « Organisations », on the Profile tab', () => {
  it.each([
    // As drawn (A1).
    [3, 2, '3 à valider · 2 changements demandés'],
    [0, 0, 'Rien à traiter'],
    // Not drawn: by analogy with them and with « 100 signalements ouverts ou plus ».
    [1, 1, '1 à valider · 1 changement demandé'],
    [3, 0, '3 à valider'],
    [0, 2, '2 changements demandés'],
    [99, 0, '99 à valider'],
    [100, 2, '100 à valider ou plus · 2 changements demandés'],
    [0, 100, '100 changements demandés ou plus'],
  ])('%d to approve and %d changes: « %s »', (toApprove, changes, text) => {
    expect(organizationsToHandleSummary({ toApprove, changes }, 100)).toBe(frenchSpaces(text));
  });
});
