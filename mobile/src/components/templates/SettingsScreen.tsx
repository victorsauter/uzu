import type { PropsWithChildren } from 'react';
import type { Edge } from 'react-native-safe-area-context';

import { useTheme } from '@/theme';

import { ListGroup } from '../ListGroup';
import { ListRow } from '../ListRow';
import { Screen } from '../Screen';
import { stateSlot, type ScreenStateProps } from './states';

/** The destructive action at the bottom of a settings screen. */
export interface SettingsDestructiveAction {
  /** « Supprimer mon compte ». */
  label: string;
  /** Opens the confirmation step, where the filled red button is. */
  onPress: () => void;
  accessibilityLabel?: string;
  /** Read after the label: what the action does. */
  accessibilityHint?: string;
}

export interface SettingsScreenProps extends ScreenStateProps {
  /** At the bottom, as plain `danger` text in its own group (charter 5.4). */
  destructive?: SettingsDestructiveAction;
  edges?: Edge[];
  testID?: string;
}

/**
 * The settings template (charter 5.4): groups of rows (one `list` card each, a `ListGroup` of
 * `ListRow`s of 56), each introduced by a `SectionHeader` outside the card, and the destructive
 * action at the bottom as plain red text. Filled red appears only in the confirmation step.
 */
export function SettingsScreen({
  destructive,
  edges = ['left', 'right', 'bottom'],
  testID,
  children,
  ...states
}: PropsWithChildren<SettingsScreenProps>) {
  const { spacing } = useTheme();
  const slot = stateSlot(states);
  if (slot !== null) {
    return (
      <Screen scroll={false} edges={edges} testID={testID}>
        {slot}
      </Screen>
    );
  }
  return (
    <Screen edges={edges} contentStyle={{ gap: 0 }} testID={testID}>
      {children}
      {destructive ? (
        <ListGroup testID="settings-destructive" style={{ marginTop: spacing.xl }}>
          <ListRow
            title={destructive.label}
            accessibilityLabel={destructive.accessibilityLabel}
            accessibilityHint={destructive.accessibilityHint}
            onPress={destructive.onPress}
            chevron={false}
            danger
          />
        </ListGroup>
      ) : null}
    </Screen>
  );
}
