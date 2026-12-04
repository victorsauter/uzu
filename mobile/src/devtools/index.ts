import { createElement, type ComponentType, type ReactElement } from 'react';

import { config } from '@/lib/config';

import type { DemoDataSectionProps } from './DemoDataSection';

/**
 * Development tools, kept apart from the app: the demo data section of the
 * sign-in screen (ADR 0027) and the design gallery. Required only when the test sign-in is on
 * (`config.devLogin`: development build with `EXPO_PUBLIC_DEV_LOGIN=true`, or
 * demo build, ADR 0043); otherwise none of this code runs.
 */
export function loadDemoDataSection(): ComponentType<DemoDataSectionProps> | null {
  if (!config.devLogin) return null;
  // eslint-disable-next-line @typescript-eslint/no-require-imports -- lazy: builds with the test sign-in only
  return (require('./DemoDataSection') as typeof import('./DemoDataSection')).DemoDataSection;
}

/**
 * The design gallery screen (`src/devtools/gallery/`, route `src/app/gallery.tsx`): charter
 * foundations as the code has them, and every primitive from phase B. Same gate as the demo data
 * section: nothing is loaded unless `config.devLogin` is true. It returns the element rather than
 * the component, so that the route can call it while rendering and follow the switch.
 */
export function renderGalleryScreen(): ReactElement | null {
  if (!config.devLogin) return null;
  type GalleryModule = typeof import('./gallery/GalleryScreen');
  // eslint-disable-next-line @typescript-eslint/no-require-imports -- lazy: builds with the test sign-in only
  const gallery = require('./gallery/GalleryScreen') as GalleryModule;
  return createElement(gallery.GalleryScreen);
}

/** The « open the gallery » button of the sign-in screen, under the same gate. */
export function loadGalleryLink(): ComponentType | null {
  if (!config.devLogin) return null;
  // eslint-disable-next-line @typescript-eslint/no-require-imports -- lazy: builds with the test sign-in only
  return (require('./gallery/GalleryLink') as typeof import('./gallery/GalleryLink')).GalleryLink;
}
