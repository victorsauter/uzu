import { useEffect, useState } from 'react';
import {
  FlatList,
  Modal,
  View,
  useWindowDimensions,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native';

import {
  GestureDetector,
  GestureHandlerRootView,
  usePanGesture,
  usePinchGesture,
  useSimultaneousGestures,
  useTapGesture,
} from 'react-native-gesture-handler';
import Animated, {
  useAnimatedReaction,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { errorMessage } from '@/api/errors';
import { fullPhotoSource } from '@/api/photo';
import type { Photo } from '@/api/types';
import { confirmDestructive } from '@/lib/confirm';
import { clampOffset, clampScale, fittedSize, offsetAround, offsetLimit } from '@/lib/photoZoom';
import { useWindowInsets } from '@/lib/windowInsets';
import { format, t } from '@/strings';
import { photoZoom, useTheme, viewerColors } from '@/theme';

import { Button } from './Button';
import { Icon } from './Icon';
import { useIconButtonMetrics } from './IconButton';
import { PressableScale } from './PressableScale';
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
 * caller's rights allow. Deleting asks for a confirmation. A photo zooms with a pinch or a double
 * tap and moves, within its edges, while it is zoomed (paging waits until it is back to fit); it
 * is back to fit when the photo changes and when the viewer closes.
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
  const { box: closeBox, drawn: closeDrawn } = useIconButtonMetrics('material');
  const window = useWindowDimensions();
  const insets = useWindowInsets();
  const [index, setIndex] = useState(initialIndex);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [zoomed, setZoomed] = useState(false);

  // The set shrinks when a photo is deleted: stay on the same place, or on the last photo.
  const current = Math.min(Math.max(index, 0), photos.length - 1);
  const photo = photos[current]!;
  const showDelete = onDelete !== undefined && (canDelete?.(photo) ?? true);
  const showReport = onReport !== undefined && (canReport?.(photo) ?? true);

  function onScrollEnd(event: NativeSyntheticEvent<NativeScrollEvent>) {
    setIndex(Math.round(event.nativeEvent.contentOffset.x / window.width));
    setError(null);
    setZoomed(false);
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
    confirmDestructive({
      title: t.photo.removeConfirmTitle,
      message: t.photo.removeConfirmMessage,
      confirmLabel: t.photo.removeConfirm,
      onConfirm: () => void remove(),
    });
  }

  const counter = format(t.photo.viewerCounter, { index: current + 1, total: photos.length });
  return (
    // A modal is a root of its own on Android: the gestures need a root inside it.
    <GestureHandlerRootView
      accessibilityViewIsModal
      accessibilityLabel={t.photo.viewerLabel}
      style={{ flex: 1, backgroundColor: viewerColors.background }}
    >
      <FlatList
        testID="photo-pager"
        // The photo moves under the finger while it is zoomed.
        scrollEnabled={!zoomed}
        extraData={current}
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
        renderItem={({ item, index: i }) => (
          <ZoomablePhoto
            photo={item}
            active={i === current}
            width={window.width}
            height={window.height}
            onZoomChange={setZoomed}
          />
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
        <PressableScale
          testID="viewer-close"
          accessibilityRole="button"
          accessibilityLabel={t.photo.viewerClose}
          onPress={onClose}
          ripple={{ color: viewerColors.foreground, borderless: true, radius: closeBox / 2 }}
          style={{
            width: closeBox,
            height: closeBox,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          {/* Not the glass of the other floating controls: on black it turns tan. A white veil and a
              white cross read the same in both themes. */}
          <View
            style={{
              width: closeDrawn,
              height: closeDrawn,
              borderRadius: closeDrawn / 2,
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: viewerColors.control,
            }}
          >
            <Icon name="close" size="md" color={viewerColors.foreground} />
          </View>
        </PressableScale>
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
    </GestureHandlerRootView>
  );
}

interface ZoomablePhotoProps {
  photo: Photo;
  /** The photo on show: the others are kept at fit. */
  active: boolean;
  width: number;
  height: number;
  /** Tells whether the photo is zoomed in (paging is off then). */
  onZoomChange: (zoomed: boolean) => void;
}

/**
 * One page of the viewer: the original photo, fitted to the page. A pinch zooms about the fingers
 * (up to `photoZoom.max`), a double tap goes to `photoZoom.doubleTap` about the tap and back to
 * fit, and one finger moves the photo while it is zoomed, never past its edges. With Reduce Motion
 * the double tap changes the zoom at once.
 */
function ZoomablePhoto({ photo, active, width, height, onZoomChange }: ZoomablePhotoProps) {
  const { motion } = useTheme();
  const reducedMotion = useReducedMotion();
  const shown = fittedSize({ width, height }, photo);
  const shownWidth = shown.width;
  const shownHeight = shown.height;

  const scale = useSharedValue(1);
  const x = useSharedValue(0);
  const y = useSharedValue(0);
  const baseScale = useSharedValue(1);
  const baseX = useSharedValue(0);
  const baseY = useSharedValue(0);
  const zoomed = useSharedValue(false);
  // The same, for the pan to switch on: a plain boolean (a shared value asks the gesture handler
  // for a listener that the test runtime of Reanimated does not have).
  const [isZoomed, setIsZoomed] = useState(false);

  useAnimatedReaction(
    () => zoomed.get(),
    (now, before) => {
      // `before` is null on the first run: the photo starts fitted.
      if (now === (before ?? false)) return;
      scheduleOnRN(setIsZoomed, now);
      scheduleOnRN(onZoomChange, now);
    },
  );

  // Back to fit when another photo is on show.
  useEffect(() => {
    if (active) return;
    scale.set(1);
    x.set(0);
    y.set(0);
    zoomed.set(false);
  }, [active, scale, x, y, zoomed]);

  const pinch = usePinchGesture({
    testID: `photo-pinch-${photo.id}`,
    onActivate: () => {
      'worklet';
      baseScale.set(scale.get());
      baseX.set(x.get());
      baseY.set(y.get());
    },
    onUpdate: (event) => {
      'worklet';
      const next = clampScale(baseScale.get() * event.scale, photoZoom.max);
      const focalX = event.focalX - width / 2;
      const focalY = event.focalY - height / 2;
      scale.set(next);
      x.set(
        clampOffset(
          offsetAround(focalX, baseX.get(), baseScale.get(), next),
          offsetLimit(next, width, shownWidth),
        ),
      );
      y.set(
        clampOffset(
          offsetAround(focalY, baseY.get(), baseScale.get(), next),
          offsetLimit(next, height, shownHeight),
        ),
      );
      zoomed.set(next > 1);
    },
    onDeactivate: () => {
      'worklet';
      // Hardly zoomed: back to fit rather than a few percent off.
      if (scale.get() < 1 + 1 / 64) {
        scale.set(1);
        x.set(0);
        y.set(0);
        zoomed.set(false);
      }
    },
  });

  const pan = usePanGesture({
    testID: `photo-pan-${photo.id}`,
    enabled: isZoomed,
    maxPointers: 1,
    onActivate: () => {
      'worklet';
      baseX.set(x.get());
      baseY.set(y.get());
    },
    onUpdate: (event) => {
      'worklet';
      x.set(
        clampOffset(baseX.get() + event.translationX, offsetLimit(scale.get(), width, shownWidth)),
      );
      y.set(
        clampOffset(
          baseY.get() + event.translationY,
          offsetLimit(scale.get(), height, shownHeight),
        ),
      );
    },
  });

  const doubleTap = useTapGesture({
    testID: `photo-double-tap-${photo.id}`,
    numberOfTaps: 2,
    onActivate: (event) => {
      'worklet';
      const zoomOut = scale.get() > 1;
      const nextScale = zoomOut ? 1 : photoZoom.doubleTap;
      const nextX = zoomOut
        ? 0
        : clampOffset(
            offsetAround(event.x - width / 2, 0, 1, nextScale),
            offsetLimit(nextScale, width, shownWidth),
          );
      const nextY = zoomOut
        ? 0
        : clampOffset(
            offsetAround(event.y - height / 2, 0, 1, nextScale),
            offsetLimit(nextScale, height, shownHeight),
          );
      if (reducedMotion) {
        scale.set(nextScale);
        x.set(nextX);
        y.set(nextY);
      } else {
        const timing = { duration: motion.durations.base };
        scale.set(withTiming(nextScale, timing));
        x.set(withTiming(nextX, timing));
        y.set(withTiming(nextY, timing));
      }
      zoomed.set(!zoomOut);
    },
  });

  const gesture = useSimultaneousGestures(doubleTap, pinch, pan);
  const style = useAnimatedStyle(() => ({
    transform: [{ translateX: x.get() }, { translateY: y.get() }, { scale: scale.get() }],
  }));

  return (
    <GestureDetector gesture={gesture}>
      <View style={{ width, height }}>
        <Animated.View testID={`photo-zoomable-${photo.id}`} style={[{ width, height }, style]}>
          <RemoteImage
            {...fullPhotoSource(photo)}
            testID="photo-original"
            fit="contain"
            recyclingKey={photo.id}
            priority="high"
            accessibilityRole="image"
            accessibilityLabel={t.a11y.photo}
            // Seen on black: no grey box while the photo loads.
            style={{ width: '100%', height: '100%', backgroundColor: 'transparent' }}
          />
        </Animated.View>
      </View>
    </GestureDetector>
  );
}
