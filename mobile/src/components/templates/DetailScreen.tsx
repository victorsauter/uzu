import type { PropsWithChildren, ReactNode, RefObject } from 'react';
import { View, type ScrollViewInstance } from 'react-native';
import type { Edge } from 'react-native-safe-area-context';

import { useTheme } from '@/theme';

import { ActionBar, type ActionBarProps } from '../ActionBar';
import { Screen } from '../Screen';
import { stateSlot, useRefreshControl, type ScreenStateProps } from './states';

export interface DetailScreenProps extends ScreenStateProps {
  /** Edge to edge at the top: the map with its pin for a walk (never a cover photo), a photo otherwise. */
  media?: ReactNode;
  /** Under the media, inset: sticker badge, title (`title`), metadata line, facts. */
  header?: ReactNode;
  /** The docked primary action (charter 4.17). */
  actionBar?: ActionBarProps;
  refreshing?: boolean;
  onRefresh?: () => void;
  /** Safe-area edges; a pushed screen under a header drops `top` (default). */
  edges?: Edge[];
  scrollRef?: RefObject<ScrollViewInstance | null>;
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
  actionBar,
  refreshing,
  onRefresh,
  edges = ['left', 'right', 'bottom'],
  scrollRef,
  testID,
  children,
  ...states
}: PropsWithChildren<DetailScreenProps>) {
  const { spacing } = useTheme();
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
      testID={testID}
      footer={actionBar ? <ActionBar {...actionBar} /> : undefined}
    >
      {media}
      <View testID="detail-body" style={{ paddingHorizontal: spacing.lg, paddingTop: spacing.lg }}>
        {header}
        {children}
      </View>
    </Screen>
  );
}
