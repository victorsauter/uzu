import { firstName, joinNames } from '../names';

describe('firstName', () => {
  it('keeps the first word of the display name', () => {
    expect(firstName('Léa Martin')).toBe('Léa');
    expect(firstName('  Jean-Paul   de la Tour ')).toBe('Jean-Paul');
    expect(firstName('Hugo')).toBe('Hugo');
  });

  it('is empty for an empty name', () => {
    expect(firstName('')).toBe('');
  });
});

describe('joinNames', () => {
  it('lists every name', () => {
    expect(joinNames([])).toBe('');
    expect(joinNames(['Léa'])).toBe('Léa');
    expect(joinNames(['Léa', 'Hugo'])).toBe('Léa et Hugo');
    expect(joinNames(['Léa', 'Hugo', 'Sam'])).toBe('Léa, Hugo et Sam');
  });

  it('writes the names as given', () => {
    expect(joinNames(['Léa Martin', 'toi'])).toBe('Léa Martin et toi');
  });

  it('counts the names past the maximum', () => {
    expect(joinNames(['A', 'B', 'C'], { max: 3 })).toBe('A, B et C');
    expect(joinNames(['A', 'B', 'C', 'D'], { max: 3 })).toBe('A, B et 2 autres');
    expect(joinNames(['A', 'B', 'C'], { max: 2 })).toBe('A et 2 autres');
  });

  it('counts the people that `names` leaves out, one or many', () => {
    expect(joinNames(['Léa', 'Hugo', 'Sam'], { total: 3 })).toBe('Léa, Hugo et Sam');
    expect(joinNames(['Léa', 'Hugo', 'Sam'], { total: 4 })).toBe('Léa, Hugo, Sam et 1 autre');
    expect(joinNames(['Léa', 'Hugo', 'Sam'], { total: 5 })).toBe('Léa, Hugo, Sam et 2 autres');
    expect(joinNames([], { total: 2 })).toBe('2 autres');
  });

  it('counts both the names past the maximum and the ones left out', () => {
    expect(joinNames(['A', 'B', 'C'], { max: 2, total: 5 })).toBe('A et 4 autres');
  });
});
