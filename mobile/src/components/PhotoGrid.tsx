import { useState } from 'react';
import { View } from 'react-native';

import { gridPhotoSource } from '@/api/photo';
import type { Photo } from '@/api/types';
import { format, t } from '@/strings';
import { useTheme } from '@/theme';

import { PhotoViewer, type PhotoViewerProps } from './PhotoViewer';
import { PressableScale } from './PressableScale';
import { RemoteImage } from './RemoteImage';

export interface PhotoGridProps extends Pick<
  PhotoViewerProps,
  'onDelete' | 'onReport' | 'canDelete' | 'canReport'
> {
  photos: readonly Photo[];
  /** Photos per row (3 by default). */
  columns?: number;
  /**
   * Edge to edge, as in a `media` card: square corners and a hairline of `borderWidths.thin`
   * between the photos. The caller's container clips the outer edge.
   */
  flush?: boolean;
}

/**
 * Square thumbnails in rows. Touching one opens the full-screen viewer on the
 * original photo, from that one on; `onDelete` and `onReport` (and the rights
 * `canDelete`, `canReport`) are those of the viewer.
 */
export function PhotoGrid({ photos, columns = 3, flush = false, ...actions }: PhotoGridProps) {
  const { colors, radii, spacing, borderWidths } = useTheme();
  const [opened, setOpened] = useState<number | null>(null);
  const gap = flush ? borderWidths.thin : spacing.xs;

  return (
    <>
      <View
        accessibilityLabel={t.photo.gridLabel}
        // The cells carry half a gap on each side: pulled back, the grid lines up with its container.
        style={{ flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: -gap / 2 }}
      >
        {photos.map((photo, index) => (
          <View key={photo.id} style={{ width: `${100 / columns}%`, padding: gap / 2 }}>
            <PressableScale
              accessibilityRole="button"
              accessibilityLabel={format(t.photo.openPhoto, {
                index: index + 1,
                total: photos.length,
              })}
              onPress={() => setOpened(index)}
              style={{
                aspectRatio: 1,
                borderRadius: flush ? 0 : radii.sm,
                overflow: 'hidden',
                backgroundColor: colors.surfaceMuted,
              }}
            >
              <RemoteImage
                {...gridPhotoSource(photo)}
                testID="photo-thumbnail"
                recyclingKey={photo.id}
                accessibilityIgnoresInvertColors
                // Decorative: the parent carries the accessible name.
                accessible={false}
                style={{ width: '100%', height: '100%' }}
              />
            </PressableScale>
          </View>
        ))}
      </View>
      <PhotoViewer
        photos={photos}
        visible={opened !== null}
        initialIndex={opened ?? 0}
        onClose={() => setOpened(null)}
        {...actions}
      />
    </>
  );
}
