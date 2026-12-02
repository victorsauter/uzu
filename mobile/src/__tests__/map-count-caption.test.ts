import { SEARCH_LIMIT } from '@/api/walks';
import { mapCountCaption } from '@/discover/shared';

/**
 * The count caption under the chips of the map's panel: short, in the walk wording when
 * only walks can be shown, empty when the search failed (the list shows the error).
 */

const base = { loading: false, failed: false, count: 0, walkWording: false };

describe('mapCountCaption', () => {
  it('says « Recherche… » while nothing has answered, in both wordings', () => {
    expect(mapCountCaption({ ...base, loading: true })).toBe('Recherche…');
    expect(mapCountCaption({ ...base, loading: true, walkWording: true, count: 3 })).toBe(
      'Recherche…',
    );
  });

  it('counts walks and places as « résultats »', () => {
    expect(mapCountCaption({ ...base, count: 1 })).toBe('1 résultat');
    expect(mapCountCaption({ ...base, count: 12 })).toBe('12 résultats');
    expect(mapCountCaption({ ...base, count: 0 })).toBe('Aucun résultat');
  });

  it('counts walks as « balades » in the walk wording', () => {
    expect(mapCountCaption({ ...base, walkWording: true, count: 1 })).toBe('1 balade');
    expect(mapCountCaption({ ...base, walkWording: true, count: 7 })).toBe('7 balades');
    expect(mapCountCaption({ ...base, walkWording: true, count: 0 })).toBe('Aucune balade');
  });

  it('says the walk search is capped with a « + », not a count that looks exact', () => {
    expect(mapCountCaption({ ...base, walkWording: true, count: SEARCH_LIMIT })).toBe(
      '100+ balades',
    );
    expect(mapCountCaption({ ...base, walkWording: true, count: SEARCH_LIMIT - 1 })).toBe(
      '99 balades',
    );
    // The cap only concerns the walk wording.
    expect(mapCountCaption({ ...base, count: SEARCH_LIMIT })).toBe('100 résultats');
  });

  it('says nothing when the search failed and there is nothing to show', () => {
    expect(mapCountCaption({ ...base, failed: true })).toBeNull();
    expect(mapCountCaption({ ...base, failed: true, walkWording: true })).toBeNull();
  });

  it('still says « Recherche… » over a failure that is being retried', () => {
    expect(mapCountCaption({ ...base, loading: true, failed: true })).toBe('Recherche…');
  });
});
