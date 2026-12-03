import { matchSearchCategories, normalizeSearchText, SEARCH_CATEGORIES } from '../searchCategories';

const ids = (text: string) => matchSearchCategories(text).map((category) => category.id);

describe('normalizeSearchText', () => {
  it('ignores case, accents, hyphens and repeated spaces', () => {
    expect(normalizeSearchText('  Éducateur  ')).toBe('educateur');
    expect(normalizeSearchText('Dog-Sitter')).toBe('dog sitter');
    expect(normalizeSearchText('centre   CANIN')).toBe('centre canin');
    expect(normalizeSearchText('Hérisson')).toBe('herisson');
  });
});

describe('the category shortcuts', () => {
  it('lists the five categories of the map, in the order of the brief', () => {
    expect(SEARCH_CATEGORIES.map((category) => category.label)).toEqual([
      'Pensions',
      'Éducateurs',
      'Clubs',
      'Gardiens',
      'Balades',
    ]);
  });

  it('lights the chip the map already has for each one', () => {
    expect(Object.fromEntries(SEARCH_CATEGORIES.map((c) => [c.id, c.family]))).toEqual({
      kennels: 'business',
      educators: 'clubs',
      clubs: 'clubs',
      carers: 'carers',
      walks: 'walks',
    });
  });
});

describe('matchSearchCategories', () => {
  it.each([
    ['pension', ['kennels']],
    ['Pensions', ['kennels']],
    ['chenil', ['kennels']],
    ['PENSION canine', ['kennels']],
    ['educateur', ['educators']],
    ['Éducateurs', ['educators']],
    ['éducation', ['educators']],
    ['dressage', ['educators']],
    ['centre canin', ['educators']],
    ['club', ['clubs']],
    ['Clubs', ['clubs']],
    ['gardien', ['carers']],
    ['garde', ['carers']],
    ['dog sitter', ['carers']],
    ['dog-sitter', ['carers']],
    ['Dogsitter', ['carers']],
    ['balade', ['walks']],
    ['promenades', ['walks']],
  ])('« %s » points at %j', (text, expected) => {
    expect(ids(text)).toEqual(expected);
  });

  it('completes a word from 3 letters', () => {
    expect(ids('pens')).toEqual(['kennels']);
    expect(ids('edu')).toEqual(['educators']);
    expect(ids('bal')).toEqual(['walks']);
    expect(ids('pe')).toEqual([]);
  });

  it('still matches when more words follow the synonym', () => {
    expect(ids('club canin du Sundgau')).toEqual(['clubs']);
    expect(ids('pension des collines')).toEqual(['kennels']);
  });

  it('does not match a text that merely contains a synonym', () => {
    expect(ids('marie schmitt')).toEqual([]);
    expect(ids('clubhouse')).toEqual([]);
    expect(ids('')).toEqual([]);
    expect(ids('a')).toEqual([]);
  });
});
