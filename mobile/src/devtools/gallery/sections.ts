import type { ComponentType } from 'react';

import { ActionsSection } from './ActionsSection';
import { AvatarsSection } from './AvatarsSection';
import { BadgesSection } from './BadgesSection';
import { ButtonsSection } from './ButtonsSection';
import { CardsListsSection } from './CardsListsSection';
import { ChipsSection } from './ChipsSection';
import { ColoursSection } from './ColoursSection';
import { FactsSection } from './FactsSection';
import { FieldsSection } from './FieldsSection';
import { MascotSection } from './MascotSection';
import { PawSection } from './PawSection';
import { ScalesSection } from './ScalesSection';
import { TypographySection } from './TypographySection';

export interface GallerySection {
  /** Stable identifier, also the test ID suffix of the section (`gallery-section-<id>`). */
  id: string;
  /** Row title of the index (developer text, English). */
  title: string;
  Component: ComponentType;
}

/**
 * The sections of the gallery, in the order of the index. A later pull request that adds a
 * primitive adds one file in this folder (`ButtonSection.tsx`, drawn with `Section`) and one line here.
 */
export const gallerySections: GallerySection[] = [
  { id: 'colours', title: 'Colours', Component: ColoursSection },
  { id: 'typography', title: 'Type roles', Component: TypographySection },
  { id: 'scales', title: 'Scales', Component: ScalesSection },
  { id: 'buttons', title: 'Buttons', Component: ButtonsSection },
  { id: 'badges', title: 'Badges and banners', Component: BadgesSection },
  { id: 'fields', title: 'Fields', Component: FieldsSection },
  { id: 'chips', title: 'Chips and segmented control', Component: ChipsSection },
  { id: 'cards-lists', title: 'Cards and lists', Component: CardsListsSection },
  { id: 'facts', title: 'Facts and agenda row', Component: FactsSection },
  { id: 'mascot', title: 'Mascot and coat block', Component: MascotSection },
  { id: 'paw', title: 'Paw reaction', Component: PawSection },
  { id: 'avatars', title: 'Avatars and icons', Component: AvatarsSection },
  {
    id: 'actions',
    title: 'Action bar, toast, selector, slots, templates',
    Component: ActionsSection,
  },
];
