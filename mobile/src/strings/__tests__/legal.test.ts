import { t } from '..';
import { frenchSpaces } from '../frenchSpaces';
import type { LegalSection } from '../legal';

/**
 * The provisional legal texts (task 65): the V2 topics are present, the markers a lawyer must fill
 * in are visible and balanced, and nothing is invented (no company, address, contact, duration or
 * guarantee outside a marker).
 */

const { terms, privacy, provisionalNotice, placeholdersNote, lastUpdate } = t.legal;

const sectionTitles = (sections: readonly LegalSection[]) =>
  sections.map((section) => section.title);
const paragraphsOf = (sections: readonly LegalSection[]) =>
  sections.flatMap((section) => [...section.paragraphs]);
const termsText = paragraphsOf(terms.sections).join('\n');
const privacyText = paragraphsOf(privacy.sections).join('\n');
const allText = `${terms.intro}\n${termsText}\n${privacy.intro}\n${privacyText}`;
const markers = (text: string) => [...text.matchAll(/\[([^\]]+)\]/g)].map((match) => match[1]!);

describe('the provisional banner', () => {
  it('says the texts are provisional and what the brackets mean', () => {
    expect(provisionalNotice).toBe('Version provisoire — à faire valider avant la publication');
    expect(placeholdersNote).toMatch(/crochets/);
    expect(placeholdersNote).toMatch(/juriste/);
    expect(lastUpdate).toMatch(/version provisoire/);
  });
});

describe('the V2 topics', () => {
  it('terms: photos, comments, friends, messages, care, reviews, moderation, deletion', () => {
    const titles = sectionTitles(terms.sections);
    for (const topic of [
      'Souvenirs, photos et commentaires',
      'Amis et messages privés',
      'La garde entre membres',
      'Les avis',
      'Les chiens de catégorie 1 et 2',
      'Blocage et signalement',
      'Modération et retrait de contenus',
      'Suppression du compte',
      'Responsabilité d’Uzu',
    ]) {
      expect(titles).toContain(topic);
    }
  });

  it('terms: keeps the V1 topics', () => {
    const titles = sectionTitles(terms.sections);
    for (const topic of [
      'Qui édite Uzu',
      'Ton compte',
      'Les balades et les risques',
      'Les organisations',
      'Changements et droit applicable',
    ]) {
      expect(titles).toContain(topic);
    }
  });

  it('privacy: area, who sees what, retention, rights, providers', () => {
    const titles = sectionTitles(privacy.sections);
    for (const topic of [
      'Qui est responsable',
      'Les données que nous recevons',
      'Ta position et ta zone',
      'À quoi servent ces données',
      'Qui voit quoi',
      'Durée de conservation et suppression',
      'Tes droits',
      'Prestataires',
    ]) {
      expect(titles).toContain(topic);
    }
  });

  it('privacy: lists the V2 data we receive', () => {
    const received = privacy.sections.find((s) => s.title === 'Les données que nous recevons')!;
    const text = received.paragraphs.join('\n');
    for (const word of [
      'souvenirs',
      'pattes',
      'commentaires',
      'demandes d’ami',
      'demandes de garde',
      'avis',
      'photo de profil',
      'profil de gardien',
      'position GPS',
    ]) {
      expect(text).toContain(word);
    }
  });

  it('privacy: does not mention the profile cover, removed from the app (ADR 0069)', () => {
    const text = privacy.sections.flatMap((s) => s.paragraphs).join('\n');
    expect(text).not.toMatch(/couverture/i);
  });

  it('says what the area stores and what others see', () => {
    const area = privacy.sections.find((s) => s.title === 'Ta position et ta zone')!;
    const text = area.paragraphs.join('\n');
    expect(text).toContain('l’arrondit');
    expect(text).toContain('environ 2 km');
    expect(text).toContain('ta commune');
    expect(text).toMatch(/repère placé au hasard dans une zone approximative, jamais ton adresse/);
    expect(text).not.toMatch(/cercle/);
    expect(text).toMatch(/uniquement si tu choisis d’y apparaître comme gardien, ou si tu publies/);
  });

  it('says an administrator reads a private message only through a report', () => {
    expect(termsText).toMatch(/ne lit un message que s’il a été signalé/);
    expect(privacyText).toMatch(/ne lit un message privé que s’il a été signalé/);
  });

  it('says what blocking does, silently', () => {
    expect(termsText).toMatch(/Vous disparaissez alors l’un pour l’autre/);
    expect(termsText).toMatch(/l’amitié prend fin/);
    expect(termsText).toMatch(/n’est pas prévenue du blocage/);
  });

  it('says the reviews are double blind and published within 14 days', () => {
    expect(termsText).toMatch(/Avant cela, personne ne voit l’avis de l’autre/);
    expect(termsText).toMatch(/au bout de 14 jours/);
  });

  it('says the address is given in the care discussion, never in the request', () => {
    expect(termsText).toMatch(/Ton adresse n’apparaît jamais dans une demande de garde/);
    expect(termsText).toMatch(/dans la discussion de la garde/);
  });

  it('says Uzu only puts people in touch', () => {
    expect(termsText).toMatch(/Uzu met seulement en relation/);
    expect(termsText).toMatch(/ne vérifie pas les personnes/);
    expect(termsText).toMatch(/de préférence lors d’une balade/);
  });

  it('describes what account deletion removes and keeps', () => {
    const retention = privacy.sections.find((s) => s.title.startsWith('Durée de conservation'))!;
    const text = retention.paragraphs.join('\n');
    for (const word of [
      'souvenirs',
      'ta zone',
      'amitiés',
      'copropriétaire le plus ancien',
      'Restent, sans ton nom',
      'Un compte suspendu',
    ]) {
      expect(text).toContain(word);
    }
  });
});

describe('the fingerprint kept after the deletion of a suspended or blocked account', () => {
  const retention = privacy.sections.find((s) => s.title.startsWith('Durée de conservation'))!;
  const paragraph = retention.paragraphs.find((text) => /empreinte/.test(text))!;

  it('says when it is kept, what it is for, for how long, and that no other account leaves one', () => {
    expect(paragraph).toMatch(/Si ton compte est suspendu, ou si une personne t’a bloqué/);
    expect(paragraph).toMatch(/ne permet pas de le retrouver/);
    expect(paragraph).toMatch(/appliquer de nouveau la suspension ou le blocage/);
    expect(paragraph).toMatch(/même compte Apple ou Google/);
    expect(paragraph).toMatch(/Pour tout autre compte, aucune empreinte n’est gardée/);
    // The value of the API, to validate: inside a marker, like the 90 days.
    expect(markers(paragraph).some((marker) => /12 MOIS/.test(marker))).toBe(true);
  });
});

describe('the markers left for the owner and the lawyer', () => {
  const found = markers(allText);

  it.each([
    ['publisher', 'NOM DE L’ÉDITEUR'],
    ['address', 'ADRESSE'],
    ['contact', 'E-MAIL DE CONTACT'],
    ['applicable law', 'DROIT APPLICABLE ET TRIBUNAL COMPÉTENT À PRÉCISER.'],
    ['retention of reports', 'DURÉE DE CONSERVATION DES SIGNALEMENTS À FIXER.'],
    ['retention of private messages', 'DURÉE DE CONSERVATION DES MESSAGES PRIVÉS À FIXER.'],
    [
      'retention of removed content (90 days)',
      '90 JOURS : DURÉE DE CONSERVATION DES CONTENUS RETIRÉS',
    ],
    ['liability during a care', 'RESPONSABILITÉ PENDANT UNE GARDE'],
    ['category 1 and 2 dogs', 'CHIENS DE CATÉGORIE 1 ET 2'],
    ['image rights', 'DROIT À L’IMAGE'],
    ['how long reviews are displayed', 'AVIS : DURÉE D’AFFICHAGE'],
    ['hosting', 'HÉBERGEUR DES DONNÉES ET DES PHOTOS'],
    ['unpaid care and professional activity', 'GARDE GRATUITE ET ACTIVITÉ PROFESSIONNELLE'],
    ['platform liability', 'À FAIRE RÉDIGER PAR UN JURISTE : limites de responsabilité'],
    ['legal basis of the area', 'POSITION : BASE LÉGALE'],
    ['friend graph', 'AMIS : BASE LÉGALE'],
    ['reporting and removal', 'SIGNALEMENT ET RETRAIT'],
  ])('keeps a visible marker for %s', (_what, fragment) => {
    expect(found.some((marker) => marker.includes(frenchSpaces(fragment)))).toBe(true);
  });

  it('has balanced brackets and no empty marker', () => {
    for (const section of [...terms.sections, ...privacy.sections]) {
      for (const paragraph of section.paragraphs) {
        const open = (paragraph.match(/\[/g) ?? []).length;
        const close = (paragraph.match(/\]/g) ?? []).length;
        expect(open).toBe(close);
      }
    }
    expect(found.every((marker) => marker.trim().length > 5)).toBe(true);
  });

  it('puts the retention figure of removed content inside a marker only', () => {
    // The 90 days are the code's value, to be validated: never stated as a promise outside a marker.
    const outside = allText.replace(/\[[^\]]*\]/g, '');
    expect(outside).not.toMatch(/90 jours/);
    expect(found.some((marker) => /90 JOURS/.test(marker))).toBe(true);
  });
});

describe('nothing is invented', () => {
  it('has no e-mail address, link, phone number or company name outside a marker', () => {
    const outside = allText.replace(/\[[^\]]*\]/g, '');
    expect(outside).not.toMatch(/@/);
    expect(outside).not.toMatch(/https?:\/\//);
    expect(outside).not.toMatch(/\b0\d([ .]?\d{2}){4}\b/);
    expect(outside).not.toMatch(/\b(SAS|SARL|SASU|EURL|GmbH|Ltd|Inc)\b/);
  });

  it('promises no guarantee', () => {
    const outside = allText.replace(/\[[^\]]*\]/g, '');
    expect(outside).not.toMatch(/\b(nous garantissons|Uzu garantit|garanti à 100|sans risque)\b/i);
    expect(outside).not.toMatch(/\b(assuré par Uzu|couvert par Uzu|assurance d’Uzu)\b/i);
  });

  it('has unique sections and unique paragraphs (they are React keys)', () => {
    for (const { sections } of [terms, privacy]) {
      const titles = sectionTitles(sections);
      expect(new Set(titles).size).toBe(titles.length);
      const paragraphs = paragraphsOf(sections);
      expect(new Set(paragraphs).size).toBe(paragraphs.length);
      expect(sections.every((section) => section.paragraphs.length > 0)).toBe(true);
    }
  });
});
