import { newCountCaption } from '../feedGreeting';

const visit = (newCount: number, capped = false) => ({ newCount, capped });

describe('newCountCaption', () => {
  it('says the member is up to date with nothing new or no count', () => {
    expect(newCountCaption(visit(0))).toBe('Tu es à jour.');
    expect(newCountCaption(null)).toBe('Tu es à jour.');
  });

  it('has its own sentence for exactly one', () => {
    expect(newCountCaption(visit(1))).toBe('Une nouvelle à renifler.');
  });

  it('writes the numbers from 2 to 9 in words', () => {
    expect(newCountCaption(visit(2))).toBe('Deux nouvelles à renifler.');
    expect(newCountCaption(visit(3))).toBe('Trois nouvelles à renifler.');
    expect(newCountCaption(visit(9))).toBe('Neuf nouvelles à renifler.');
  });

  it('writes 10 and above in digits', () => {
    expect(newCountCaption(visit(10))).toBe('10 nouvelles à renifler.');
    expect(newCountCaption(visit(12))).toBe('12 nouvelles à renifler.');
    expect(newCountCaption(visit(20))).toBe('20 nouvelles à renifler.');
  });

  it('says « Plus de » with the cap the API answered when capped', () => {
    expect(newCountCaption(visit(20, true))).toBe('Plus de 20 nouvelles à renifler.');
    expect(newCountCaption(visit(30, true))).toBe('Plus de 30 nouvelles à renifler.');
  });

  it('treats a capped answer of zero as nothing new', () => {
    expect(newCountCaption(visit(0, true))).toBe('Tu es à jour.');
  });
});
