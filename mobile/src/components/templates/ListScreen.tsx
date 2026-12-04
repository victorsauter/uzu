import type { PropsWithChildren, ReactNode, RefObject } from 'react';
import { View, type ScrollViewInstance } from 'react-native';
import type { Edge } from 'react-native-safe-area-context';

import { t } from '@/strings';
import { useTheme } from '@/theme';

import { Mascot } from '../Mascot';
import { Screen } from '../Screen';
import { Text } from '../Text';
import { stateSlot, useRefreshControl, type ScreenStateProps } from './states';

export interface ListScreenProps extends ScreenStateProps {
  /** The large title (`display` 34). */
  title?: string;
  /** In place of the title: the greeting row. */
  greeting?: ReactNode;
  /** The filter chips (a `ChipRow`, which runs to the screen edge with a fade). */
  filters?: ReactNode;
  /** The end of the list, 24 under the last card: the asleep mascot and « Tu es à jour. ». */
  endOfList?: boolean;
  refreshing?: boolean;
  onRefresh?: () => void;
  /** Safe-area edges: a tab screen keeps `top` and leaves `bottom` to the tab bar (default). */
  edges?: Edge[];
  scrollRef?: RefObject<ScrollViewInstance | null>;
  testID?: string;
}

/**
 * The list and feed template (charter 5.3): large title or greeting, filter chips, the cards 12
 * apart (each fully tappable), and the end of the list. Pull to refresh; loading, empty and error
 * take the place of the cards, under the title and the chips. The cards are the children: a long
 * or endless list that needs virtualisation keeps its own `FlatList` for now.
 */
export function ListScreen({
  title,
  greeting,
  filters,
  endOfList = false,
  refreshing,
  onRefresh,
  edges = ['top', 'left', 'right'],
  scrollRef,
  testID,
  children,
  ...states
}: PropsWithChildren<ListScreenProps>) {
  const { colors, mascotSizes, radii, spacing } = useTheme();
  const refreshControl = useRefreshControl(refreshing, onRefresh);
  const slot = stateSlot(states);
  return (
    <Screen
      edges={edges}
      contentStyle={{ gap: spacing.md }}
      refreshControl={refreshControl}
      scrollRef={scrollRef}
      testID={testID}
    >
      {greeting ??
        (title ? (
          <Text variant="display" accessibilityRole="header">
            {title}
          </Text>
        ) : null)}
      {filters}
      {slot ?? (
        <>
          {children}
          {endOfList ? (
            // 24 under the last card: the gap of the list (12) and 12 more. The asleep mascot (44)
            // on a sand disc of 56, then « Tu es à jour. » (charter 5.3).
            <View
              testID="list-end"
              style={{ paddingTop: spacing.xl - spacing.md, alignItems: 'center', gap: spacing.sm }}
            >
              <View
                testID="list-end-disc"
                style={{
                  width: mascotSizes.md,
                  height: mascotSizes.md,
                  borderRadius: radii.pill,
                  backgroundColor: colors.infoSoft,
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <Mascot expression="asleep" size="sm" />
              </View>
              <Text variant="caption" color="textMuted" align="center">
                {t.states.upToDate}
              </Text>
            </View>
          ) : null}
        </>
      )}
    </Screen>
  );
}
