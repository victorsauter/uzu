import type { Care } from '@/api/types';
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

/** A sample care of the gallery, two days from now, for `AgendaEntryRow`. */
export function galleryCare(overrides: Partial<Care> = {}): Care {
  const person = {
    displayName: 'Hugo Bernard',
    photoUrl: null,
    photoThumbnailUrl: null,
    photoPlaceholder: null,
  };
  const day = (hour: number) => {
    const date = new Date();
    date.setDate(date.getDate() + 2);
    date.setHours(hour, 0, 0, 0);
    return date.toISOString();
  };
  return {
    id: 'gallery-care',
    careRequestId: 'gallery-care-request',
    kind: 'DayCare',
    place: 'CarerHome',
    carer: { id: 'gallery-carer', ...person },
    createdBy: { id: 'gallery-owner', ...person, displayName: 'Camille Test' },
    dogs: [
      {
        id: 'biscotte',
        name: 'Biscotte',
        photoUrl: null,
        photoThumbnailUrl: null,
        photoPlaceholder: null,
        size: 'Small',
        legalCategory: 'None',
      },
    ],
    startsAt: day(9),
    endsAt: day(17),
    status: 'Scheduled',
    cancelledBy: null,
    cancelReason: null,
    ...overrides,
  };
}
