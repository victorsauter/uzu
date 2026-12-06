import { SEARCH_LIMIT } from '@/api/walks';
import { mapCountCaption } from '@/discover/shared';

/**
 * The count line under the chips of the map's panel (« 21 résultats à flairer autour de toi »): the
 * number apart, to be drawn big, then the words; in the walk wording when only walks can be shown,
 * empty when the search failed (the list shows the error).
 */

const base = { loading: false, failed: false, count: 0, walkWording: false };
const searching = { number: null, label: 'Recherche…' };

describe('mapCountCaption', () => {
  it('says « Recherche… » while nothing has answered, in both wordings', () => {
    expect(mapCountCaption({ ...base, loading: true })).toEqual(searching);
    expect(mapCountCaption({ ...base, loading: true, walkWording: true, count: 3 })).toEqual(
      searching,
    );
  });

  it('counts walks and places as « résultats à flairer autour de toi », with the plural rule', () => {
    expect(mapCountCaption({ ...base, count: 1 })).toEqual({
      number: '1',
      label: 'résultat à flairer autour de toi',
    });
    expect(mapCountCaption({ ...base, count: 21 })).toEqual({
      number: '21',
      label: 'résultats à flairer autour de toi',
    });
    expect(mapCountCaption({ ...base, count: 0 })).toEqual({
      number: null,
      label: 'Aucun résultat',
    });
  });

  it('counts walks as « balades » in the walk wording', () => {
    expect(mapCountCaption({ ...base, walkWording: true, count: 1 })).toEqual({
      number: '1',
      label: 'balade à flairer autour de toi',
    });
    expect(mapCountCaption({ ...base, walkWording: true, count: 7 })).toEqual({
      number: '7',
      label: 'balades à flairer autour de toi',
    });
    expect(mapCountCaption({ ...base, walkWording: true, count: 0 })).toEqual({
      number: null,
      label: 'Aucune balade',
    });
  });

  it('says the walk search is capped with a « + », not a count that looks exact', () => {
    expect(mapCountCaption({ ...base, walkWording: true, count: SEARCH_LIMIT })).toEqual({
      number: '100+',
      label: 'balades à flairer autour de toi',
    });
    expect(mapCountCaption({ ...base, walkWording: true, count: SEARCH_LIMIT - 1 })).toEqual({
      number: '99',
      label: 'balades à flairer autour de toi',
    });
    // The cap only concerns the walk wording.
    expect(mapCountCaption({ ...base, count: SEARCH_LIMIT })).toEqual({
      number: '100',
      label: 'résultats à flairer autour de toi',
    });
  });

  it('says nothing when the search failed and there is nothing to show', () => {
    expect(mapCountCaption({ ...base, failed: true })).toBeNull();
    expect(mapCountCaption({ ...base, failed: true, walkWording: true })).toBeNull();
  });

  it('still says « Recherche… » over a failure that is being retried', () => {
    expect(mapCountCaption({ ...base, loading: true, failed: true })).toEqual(searching);
  });
});
