import type { Href } from 'expo-router';

import { Button } from '@/components';
import { useGuardedRouter } from '@/lib/navigation';

/** Route of the gallery (`src/app/gallery.tsx`). */
export const GALLERY_HREF = '/gallery' as Href;

/** The entry of the gallery on the sign-in screen, next to the demo data tools. Developer text, in English. */
export function GalleryLink() {
  const router = useGuardedRouter();
  return (
    <Button
      label="Open the design gallery"
      variant="secondary"
      onPress={() => router.push(GALLERY_HREF)}
    />
  );
}
