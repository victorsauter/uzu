import { renderGalleryScreen } from '@/devtools';

import NotFoundScreen from './+not-found';

/**
 * Development gallery (`src/devtools/gallery/`). It sits at the root, beside the `(legal)` group, so
 * it opens from the sign-in screen and from a signed-in one alike. Without the test sign-in
 * (`config.devLogin`, the same switch as the demo data tools) nothing of the gallery is loaded and
 * the address answers like any unknown one.
 *
 * Declared after the groups in the root layout: Expo Router sorts a group first, then the static
 * routes by name length (ADR 0026, checked by `navigation-order.test.ts`).
 */
export default function GalleryRoute() {
  return renderGalleryScreen() ?? <NotFoundScreen />;
}
