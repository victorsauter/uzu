import type { DogSelectorDog, SlotsSummaryDog } from '@/components';

/** Sample dogs of the gallery, without photos (the demo photos are not published, ADR 0061). */
export const galleryDogs: DogSelectorDog[] = [
  { id: 'filou', name: 'Filou', detail: 'Moyen' },
  { id: 'biscotte', name: 'Biscotte', detail: 'Petit' },
  { id: 'pixel', name: 'Pixel', detail: 'Petit' },
  { id: 'rex', name: 'Rex', detail: 'Grand', unavailableReason: 'Taille non acceptée' },
];

/** Registered dogs of a sample walk; the second one is the member's own. */
export const gallerySlotDogs: SlotsSummaryDog[] = Array.from({ length: 10 }, (_, index) => ({
  id: `slot-${index}`,
  name: `Chien ${index + 1}`,
  mine: index === 1,
}));
