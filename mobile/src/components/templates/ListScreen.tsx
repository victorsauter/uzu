import type { PropsWithChildren, ReactNode, RefObject } from 'react';
import type { ScrollViewInstance } from 'react-native';
import type { Edge } from 'react-native-safe-area-context';

import { useTheme } from '@/theme';

import { ListEnd } from '../ListEnd';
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
  /** Scrolls back to the top each time it becomes set: the refusal shown there (see `Screen`). */
  scrollToTopOn?: string | null;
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
  scrollToTopOn,
  testID,
  children,
  ...states
}: PropsWithChildren<ListScreenProps>) {
  const { spacing } = useTheme();
  const refreshControl = useRefreshControl(refreshing, onRefresh);
  const slot = stateSlot(states);
  return (
    <Screen
      edges={edges}
      contentStyle={{ gap: spacing.md }}
      refreshControl={refreshControl}
      scrollRef={scrollRef}
      scrollToTopOn={scrollToTopOn}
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
          {endOfList ? <ListEnd /> : null}
        </>
      )}
    </Screen>
  );
}
