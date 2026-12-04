import { useState } from 'react';
import {
  Alert,
  FlatList,
  Modal,
  View,
  useWindowDimensions,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native';

import { errorMessage } from '@/api/errors';
import { fullPhotoSource } from '@/api/photo';
import type { Photo } from '@/api/types';
import { useWindowInsets } from '@/lib/windowInsets';
import { format, t } from '@/strings';
import { useTheme, viewerColors } from '@/theme';

import { Button } from './Button';
import { IconButton, useIconButtonMetrics } from './IconButton';
import { RemoteImage } from './RemoteImage';
import { Text } from './Text';

export interface PhotoViewerProps {
  /** The photos to page through; the original (`url`) is shown, not the thumbnail, behind the blurred preview of the photo while it loads. */
  photos: readonly Photo[];
  visible: boolean;
  /** Photo shown when the viewer opens. */
  initialIndex?: number;
  onClose: () => void;
  /**
   * Deletes a photo. The « Supprimer » action shows when it is given (and
   * `canDelete` allows it), and asks for a confirmation first. The caller
   * removes the photo from `photos` once it is deleted; a rejection is shown
   * in the viewer.
   */
  onDelete?: (photo: Photo) => void | Promise<unknown>;
  /** Opens the report of a photo: the « Signaler » action shows when it is given (and `canReport` allows it). */
  onReport?: (photo: Photo) => void;
  /** Rights per photo (« my photo »): both default to « yes » for every photo. */
  canDelete?: (photo: Photo) => boolean;
  canReport?: (photo: Photo) => boolean;
}

/**
 * Full-screen viewer of a set of photos: swipe sideways between them, with a
 * counter, « Fermer », and the « Supprimer » and « Signaler » actions that the
 * caller's rights allow. Deleting asks for a confirmation.
 */
export function PhotoViewer({ visible, photos, ...props }: PhotoViewerProps) {
  if (!visible || photos.length === 0) return null;
  return (
    <Modal
      visible
      animationType="fade"
      statusBarTranslucent
      navigationBarTranslucent
      supportedOrientations={['portrait', 'landscape']}
      onRequestClose={props.onClose}
    >
      <ViewerBody photos={photos} {...props} />
    </Modal>
  );
}

function ViewerBody({
  photos,
  initialIndex = 0,
  onClose,
  onDelete,
  onReport,
  canDelete,
  canReport,
}: Omit<PhotoViewerProps, 'visible'>) {
  const { spacing } = useTheme();
  const closeBox = useIconButtonMetrics('material').box;
  const window = useWindowDimensions();
  const insets = useWindowInsets();
  const [index, setIndex] = useState(initialIndex);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // The set shrinks when a photo is deleted: stay on the same place, or on the last photo.
  const current = Math.min(Math.max(index, 0), photos.length - 1);
  const photo = photos[current]!;
  const showDelete = onDelete !== undefined && (canDelete?.(photo) ?? true);
  const showReport = onReport !== undefined && (canReport?.(photo) ?? true);

  function onScrollEnd(event: NativeSyntheticEvent<NativeScrollEvent>) {
    setIndex(Math.round(event.nativeEvent.contentOffset.x / window.width));
    setError(null);
  }

  async function remove() {
    setError(null);
    setDeleting(true);
    try {
      await onDelete?.(photo);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setDeleting(false);
    }
  }

  function confirmDelete() {
    Alert.alert(t.photo.removeConfirmTitle, t.photo.removeConfirmMessage, [
      { text: t.common.cancel, style: 'cancel' },
      { text: t.photo.removeConfirm, style: 'destructive', onPress: () => void remove() },
    ]);
  }

  const counter = format(t.photo.viewerCounter, { index: current + 1, total: photos.length });
  return (
    <View
      accessibilityViewIsModal
      accessibilityLabel={t.photo.viewerLabel}
      style={{ flex: 1, backgroundColor: viewerColors.background }}
    >
      <FlatList
        testID="photo-pager"
        // Remounted when the set changes size, so that it scrolls back to `current`.
        key={photos.length}
        data={photos}
        keyExtractor={(item) => item.id}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        initialScrollIndex={current}
        getItemLayout={(_, i) => ({ length: window.width, offset: window.width * i, index: i })}
        onMomentumScrollEnd={onScrollEnd}
        renderItem={({ item }) => (
          <View style={{ width: window.width, height: window.height }}>
            <RemoteImage
              {...fullPhotoSource(item)}
              testID="photo-original"
              fit="contain"
              recyclingKey={item.id}
              priority="high"
              accessibilityRole="image"
              accessibilityLabel={t.a11y.photo}
              // Seen on black: no grey box while the photo loads.
              style={{ width: '100%', height: '100%', backgroundColor: 'transparent' }}
            />
          </View>
        )}
      />
      <View
        pointerEvents="box-none"
        style={{
          position: 'absolute',
          top: 0,
          left: 0,
          right: 0,
          paddingTop: insets.top,
          paddingHorizontal: spacing.sm,
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
        }}
      >
        <IconButton
          icon="close"
          variant="material"
          accessibilityLabel={t.photo.viewerClose}
          onPress={onClose}
        />
        <Text
          accessibilityLabel={counter}
          style={{ color: viewerColors.foreground }}
          allowFontScaling={false}
        >
          {`${current + 1} / ${photos.length}`}
        </Text>
        {/* Same width as the close button: keeps the counter centred. */}
        <View style={{ width: closeBox }} />
      </View>
      {showDelete || showReport || error ? (
        <View
          style={{
            position: 'absolute',
            left: 0,
            right: 0,
            bottom: 0,
            paddingBottom: insets.bottom + spacing.lg,
            paddingHorizontal: spacing.lg,
            gap: spacing.md,
          }}
        >
          {error ? (
            <Text
              variant="caption"
              align="center"
              accessibilityLiveRegion="polite"
              style={{ color: viewerColors.foreground }}
            >
              {error}
            </Text>
          ) : null}
          <View style={{ flexDirection: 'row', gap: spacing.md }}>
            {showReport ? (
              <View style={{ flex: 1 }}>
                <Button
                  label={t.photo.viewerReport}
                  variant="tonal"
                  disabled={deleting}
                  onPress={() => onReport?.(photo)}
                />
              </View>
            ) : null}
            {showDelete ? (
              <View style={{ flex: 1 }}>
                <Button
                  label={t.photo.viewerDelete}
                  variant="danger"
                  loading={deleting}
                  onPress={confirmDelete}
                />
              </View>
            ) : null}
          </View>
        </View>
      ) : null}
    </View>
  );
}
