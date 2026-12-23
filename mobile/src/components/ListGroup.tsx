import { Children, createContext, useContext, type PropsWithChildren } from 'react';
import type { StyleProp, ViewStyle } from 'react-native';

import { Card } from './Card';

interface ListGroupPosition {
  /** The first row of a group draws no hairline above it; a row outside a group draws none either. */
  first: boolean;
  /** The group is on a sheet (`onSheet`): the fills of its card and of its pressed rows change in dark. */
  onSheet?: boolean;
}

const ListGroupContext = createContext<ListGroupPosition>({ first: true });

/** What a `ListRow` reads from its group: whether a hairline goes above it, and where the group is. */
export function useListGroupPosition(): ListGroupPosition {
  return useContext(ListGroupContext);
}

export interface ListGroupProps {
  testID?: string;
  /** Outside the card only (margins); the card itself is drawn by the `list` variant. */
  style?: StyleProp<ViewStyle>;
  /** On the walk sheet: see `CardProps.onSheet`. */
  onSheet?: boolean;
}

/**
 * A list is one grouped card, not a card per row (charter 4.8): a `list` `Card` (`surface`, radius
 * 20, soft shadow, no padding, corners clipped) that holds `ListRow`s. Each row draws the hairline
 * above itself, inset from the left (past its icon or avatar), except the first one: the group
 * owns the order, the rows own the inset.
 *
 * Children are the rows, directly: `null`, `false` and `undefined` are skipped, but a fragment
 * counts as one row (give the group its rows inline or in an array, not wrapped).
 */
export function ListGroup({ children, testID, style, onSheet }: PropsWithChildren<ListGroupProps>) {
  const rows = Children.toArray(children);
  return (
    <Card variant="list" testID={testID} style={style} onSheet={onSheet}>
      {rows.map((row, index) => (
        <ListGroupContext.Provider
          // `Children.toArray` gave every child a key.
          key={(row as { key?: string | null }).key ?? index}
          value={{ first: index === 0, onSheet }}
        >
          {row}
        </ListGroupContext.Provider>
      ))}
    </Card>
  );
}
