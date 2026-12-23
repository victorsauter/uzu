import { format, plural, t } from '..';
import { frenchSpaces, withFrenchSpaces } from '../frenchSpaces';

const NNBSP = '\u202F';
const NBSP = '\u00A0';

describe('frenchSpaces', () => {
  it.each(['?', '!', ';'])('puts a narrow no-break space before « %s »', (mark) => {
    expect(frenchSpaces(`Tu viens ${mark}`)).toBe(`Tu viens${NNBSP}${mark}`);
    expect(frenchSpaces(`Tu viens ${mark} Oui`)).toBe(`Tu viens${NNBSP}${mark} Oui`);
  });

  it('puts a no-break space before a colon and inside guillemets', () => {
    expect(frenchSpaces('Motif : retard')).toBe(`Motif${NBSP}: retard`);
    expect(frenchSpaces('Motif :')).toBe(`Motif${NBSP}:`);
    expect(frenchSpaces('Choisis « Tout » ici')).toBe(`Choisis «${NBSP}Tout${NBSP}» ici`);
  });

  it('handles marks that follow each other', () => {
    expect(frenchSpaces('Supprimer « Filou » ?')).toBe(`Supprimer «${NBSP}Filou${NBSP}»${NNBSP}?`);
    expect(frenchSpaces('« Tu viens ? »')).toBe(`«${NBSP}Tu viens${NNBSP}?${NBSP}»`);
    expect(frenchSpaces('Quoi ?!')).toBe(`Quoi${NNBSP}?!`);
  });

  it.each([
    'https://uzu.test/walks?id=1;b=2',
    'Une adresse qui commence par https://',
    'uzu://invitation/{token}',
    '12:30',
    'jeudi 10 déc. · 18:30',
    'DemoData:Enabled',
    '/walks :id',
    'Bonjour {name}',
    '{count} chien|{count} chiens',
    'Quoi?',
    'En continuant, tu acceptes les ',
    '',
  ])('leaves %j alone: it adds no space and changes no other', (text) => {
    expect(frenchSpaces(text)).toBe(text);
  });

  it('changes nothing the second time', () => {
    const once = frenchSpaces('Rappel : « Tu viens ? » ; oui !');
    expect(frenchSpaces(once)).toBe(once);
  });
});

describe('withFrenchSpaces', () => {
  it('goes through objects, lists and functions, and keeps keys and other values', () => {
    const table = withFrenchSpaces({
      'a : b': 'Oui !',
      list: ['Quoi ?', { deep: 'Note : 5' }],
      count: 3,
      none: null,
      ask: (name: string) => `Retirer ${name} ?`,
    });

    expect(table['a : b']).toBe(`Oui${NNBSP}!`);
    expect(table.list).toEqual([`Quoi${NNBSP}?`, { deep: `Note${NBSP}: 5` }]);
    expect(table.count).toBe(3);
    expect(table.none).toBeNull();
    expect(table.ask('Filou')).toBe(`Retirer Filou${NNBSP}?`);
  });

  it('does not change the table it receives', () => {
    const source = { title: 'Quoi ?' };
    withFrenchSpaces(source);
    expect(source.title).toBe('Quoi ?');
  });
});

describe('the exported table', () => {
  function texts(node: unknown, path = 't'): { path: string; text: string }[] {
    if (typeof node === 'string') return [{ path, text: node }];
    if (typeof node !== 'object' || node === null) return [];
    return Object.entries(node).flatMap(([key, value]) => texts(value, `${path}.${key}`));
  }

  it('has no ordinary space before « ? ! ; : » » nor after « « »', () => {
    const all = texts(t);
    expect(all.length).toBeGreaterThan(1500);
    expect(all.filter(({ text }) => / [?!;:»]|« /.test(text))).toEqual([]);
  });

  it('covers titles, enum labels and legal texts', () => {
    expect(t.care.cancelRequestTitle).toBe(`Annuler cette demande${NNBSP}?`);
    expect(t.legal.lastUpdate).toContain(`Dernière mise à jour${NBSP}: `);
  });

  it('still fills placeholders and picks plurals', () => {
    expect(format(t.dog.removeMemberTitle, { name: 'Hugo' })).toBe(`Retirer Hugo${NNBSP}?`);
    expect(format(t.walk.cancelRegistrationTitle, { name: 'Oscar' })).toBe(
      `Annuler l’inscription d’Oscar${NNBSP}?`,
    );
    expect(plural(withFrenchSpaces('{count} avis : lu|{count} avis : lus'), 2)).toBe(
      `2 avis${NBSP}: lus`,
    );
  });

  it('leaves what a member wrote as it is', () => {
    expect(format(t.inbox.lastMessage, { name: 'Hugo', text: 'on se gare où ?' })).toBe(
      `Hugo${NBSP}: on se gare où ?`,
    );
  });
});
