import { useState } from 'react';
import { View } from 'react-native';

import { gridPhotoSource } from '@/api/photo';
import type { Photo } from '@/api/types';
import { format, t } from '@/strings';
import { useTheme } from '@/theme';

import { PhotoViewer, type PhotoViewerProps } from './PhotoViewer';
import { PhotoTarget } from './PhotoTarget';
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
  /**
   * A double tap on a photo (a paw, charter 4.22). Given, it stamps a paw on the photo and a single
   * tap waits a moment for a second one before it opens the viewer.
   */
  onDoubleTap?: (photo: Photo) => void;
  /**
   * A fixed height for every photo, in place of squares (a pair of photos 180 high in a post card).
   * With it the grid is one row high and the gap `gap` (2) is only between the photos.
   */
  cellHeight?: number;
  /** The gap between the photos, in place of the hairline (flush) or `spacing.xs`. */
  gap?: number;
}

/**
 * Square thumbnails in rows. Touching one opens the full-screen viewer on the
 * original photo, from that one on; `onDelete` and `onReport` (and the rights
 * `canDelete`, `canReport`) are those of the viewer.
 */
export function PhotoGrid({
  photos,
  columns = 3,
  flush = false,
  onDoubleTap,
  cellHeight,
  gap: gapOverride,
  ...actions
}: PhotoGridProps) {
  const { colors, radii, spacing, borderWidths } = useTheme();
  const [opened, setOpened] = useState<number | null>(null);
  const gap = gapOverride ?? (flush ? borderWidths.thin : spacing.xs);

  return (
    <>
      <View
        accessibilityLabel={t.photo.gridLabel}
        // The cells carry half a gap on each side: pulled back, the grid lines up with its container.
        style={{
          flexDirection: 'row',
          flexWrap: 'wrap',
          marginHorizontal: -gap / 2,
          // A fixed height has no row above or below to space from: the grid is exactly that high.
          ...(cellHeight === undefined ? null : { marginVertical: -gap / 2 }),
        }}
      >
        {photos.map((photo, index) => (
          <View key={photo.id} style={{ width: `${100 / columns}%`, padding: gap / 2 }}>
            <PhotoTarget
              accessibilityLabel={format(t.photo.openPhoto, {
                index: index + 1,
                total: photos.length,
              })}
              onOpen={() => setOpened(index)}
              onDoubleTap={onDoubleTap ? () => onDoubleTap(photo) : undefined}
              style={{
                ...(cellHeight === undefined ? { aspectRatio: 1 } : { height: cellHeight }),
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
            </PhotoTarget>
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
