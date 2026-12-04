import type { ComponentType } from 'react';

import { ActionsSection } from './ActionsSection';
import { AvatarsSection } from './AvatarsSection';
import { BadgesSection } from './BadgesSection';
import { ButtonsSection } from './ButtonsSection';
import { CardsListsSection } from './CardsListsSection';
import { ChipsSection } from './ChipsSection';
import { ColoursSection } from './ColoursSection';
import { FieldsSection } from './FieldsSection';
import { MascotSection } from './MascotSection';
import { ScalesSection } from './ScalesSection';
import { TypographySection } from './TypographySection';

export interface GallerySection {
  /** Stable identifier, also the test ID suffix of the section (`gallery-section-<id>`). */
  id: string;
  Component: ComponentType;
}

/**
 * The sections of the gallery, in the order they are drawn. A later pull request that adds a
 * primitive adds one file in this folder (`ButtonSection.tsx`, drawn with `Section`) and one line here.
 */
export const gallerySections: GallerySection[] = [
  { id: 'colours', Component: ColoursSection },
  { id: 'typography', Component: TypographySection },
  { id: 'scales', Component: ScalesSection },
  { id: 'buttons', Component: ButtonsSection },
  { id: 'badges', Component: BadgesSection },
  { id: 'fields', Component: FieldsSection },
  { id: 'chips', Component: ChipsSection },
  { id: 'cards-lists', Component: CardsListsSection },
  { id: 'mascot', Component: MascotSection },
  { id: 'avatars', Component: AvatarsSection },
  { id: 'actions', Component: ActionsSection },
];
