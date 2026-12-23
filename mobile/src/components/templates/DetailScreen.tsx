import type { PropsWithChildren, ReactNode, RefObject } from 'react';
import { Platform, View, type ScrollViewInstance } from 'react-native';
import type { Edge } from 'react-native-safe-area-context';

import { withAlpha } from '@/lib/color';
import { useTheme, type ColorTokens } from '@/theme';

import { ActionBar, type ActionBarProps } from '../ActionBar';
import { Screen } from '../Screen';
import { stateSlot, useRefreshControl, type ScreenStateProps } from './states';

export interface DetailScreenProps extends ScreenStateProps {
  /** Edge to edge at the top: the map with its pin for a walk (never a cover photo), a photo otherwise. */
  media?: ReactNode;
  /** Under the media, inset: sticker badge, title (`title`), metadata line, facts. */
  header?: ReactNode;
  /**
   * The content rises over the media as a sheet (charter 5.1, mock-ups « Balade »): top radius 28,
   * `detailMap.overlap` over the bottom of the media, `background` in light and `surface` in dark
   * (the page behind takes the same colour), `detailMap.sheetPaddingTop` above its content, and the
   * drag handle at its top on Android. Without it the content starts under the media, 16 below.
   */
  sheet?: boolean;
  /** With `sheet`: drawn astride the top edge of the sheet (the « Chaque semaine » sticker badge). */
  sheetEdge?: ReactNode;
  /** The vertical offset of the scroll, each time it changes: the compact title bar appears from it. */
  onScrollOffset?: (y: number) => void;
  /** The docked primary action (charter 4.17). */
  actionBar?: ActionBarProps;
  refreshing?: boolean;
  onRefresh?: () => void;
  /** Safe-area edges; a pushed screen under a header drops `top` (default). */
  edges?: Edge[];
  scrollRef?: RefObject<ScrollViewInstance | null>;
  /** Scrolls back to the top each time it becomes set: the refusal shown there (see `Screen`). */
  scrollToTopOn?: string | null;
  testID?: string;
}

/**
 * The detail template (charter 5.1): media header edge to edge, then the inset header (badge,
 * title, metadata, facts) and the sections, each opened by a `SectionHeader` (24 apart), and the
 * docked `ActionBar` with the primary action. Secondary actions go in the « … » menu of the
 * navigation layer, or as a `tonal` button in the content. Loading, empty and error replace the
 * content (and the bar).
 */
export function DetailScreen({
  media,
  header,
  sheet = false,
  sheetEdge,
  onScrollOffset,
  actionBar,
  refreshing,
  onRefresh,
  edges = ['left', 'right', 'bottom'],
  scrollRef,
  scrollToTopOn,
  testID,
  children,
  ...states
}: PropsWithChildren<DetailScreenProps>) {
  const { dark, colors, radii, spacing, detailMap, sheet: sheetSize } = useTheme();
  const sheetColor: keyof ColorTokens = dark ? 'surface' : 'background';
  const refreshControl = useRefreshControl(refreshing, onRefresh);
  const slot = stateSlot(states);
  if (slot !== null) {
    return (
      <Screen scroll={false} edges={edges} testID={testID}>
        {slot}
      </Screen>
    );
  }
  return (
    <Screen
      edges={edges}
      padded={false}
      contentStyle={{ gap: 0, paddingBottom: spacing.xl }}
      refreshControl={refreshControl}
      scrollRef={scrollRef}
      scrollToTopOn={scrollToTopOn}
      testID={testID}
      footer={actionBar ? <ActionBar {...actionBar} /> : undefined}
      onScrollOffset={onScrollOffset}
      background={sheet ? sheetColor : undefined}
    >
      {media}
      {sheet ? (
        <View
          testID="detail-sheet"
          style={{
            flexGrow: 1,
            marginTop: -detailMap.overlap,
            borderTopLeftRadius: radii.xl,
            borderTopRightRadius: radii.xl,
            backgroundColor: colors[sheetColor],
            paddingHorizontal: spacing.lg,
            paddingTop: detailMap.sheetPaddingTop,
          }}
        >
          {Platform.OS === 'android' ? (
            <View
              pointerEvents="none"
              style={{
                position: 'absolute',
                top: detailMap.handleTop,
                left: 0,
                right: 0,
                alignItems: 'center',
              }}
            >
              <View
                testID="detail-sheet-handle"
                style={{
                  width: sheetSize.handleWidth,
                  height: sheetSize.handleHeight,
                  borderRadius: radii.pill,
                  backgroundColor: withAlpha(colors.textMuted, detailMap.handleOpacity),
                }}
              />
            </View>
          ) : null}
          {sheetEdge ? (
            <View
              testID="detail-sheet-edge"
              style={{
                position: 'absolute',
                top: detailMap.stickerTop,
                left: detailMap.stickerLeft,
              }}
            >
              {sheetEdge}
            </View>
          ) : null}
          {header}
          {children}
        </View>
      ) : (
        <View
          testID="detail-body"
          style={{ paddingHorizontal: spacing.lg, paddingTop: spacing.lg }}
        >
          {header}
          {children}
        </View>
      )}
    </Screen>
  );
}
