import { Stack } from 'expo-router';
import type { PropsWithChildren, ReactNode, RefObject } from 'react';
import { Platform, type ScrollViewInstance } from 'react-native';
import type { Edge } from 'react-native-safe-area-context';

import { formHeaderLayout, formHeaderOptions, type FormHeaderLayout } from '@/lib/stackHeader';
import { useTheme, type Theme } from '@/theme';

import { ActionBar, type ActionBarProps } from '../ActionBar';
import { useHeaderEdge } from '../HeaderEdge';
import { Screen } from '../Screen';
import { stateSlot, type ScreenStateProps } from './states';

export { formHeaderLayout, formHeaderOptions, type FormHeaderLayout };

export interface FormHeaderProps {
  title: string;
  /** « Annuler » (iOS) or the close icon (Android) at the left. */
  onCancel?: () => void;
}

/**
 * The native header of a form, for a screen that is not on `FormScreen` (it sets its options from
 * the theme: the colour of « Annuler » and of the Android bar).
 */
export function FormHeader({ title, onCancel }: FormHeaderProps) {
  const theme = useTheme();
  // iOS: the edge of the header at rest, drawn by the `Screen` that holds this header.
  useHeaderEdge();
  return <Stack.Screen options={formHeaderOptions({ title, onCancel, theme })} />;
}

/**
 * The space between the iOS glass header and the preview block: 8, as the mock-ups « Formulaire »
 * draw it (the form starts 8 under the header bar), where the screen inset is 16. The system
 * insets the scroll content below the header by itself, so this is only what comes on top of that.
 * Without a preview the first section title keeps the inset of 16; Android has a flat bar and
 * keeps it too.
 */
export function formTopPadding({
  preview,
  spacing,
  os = Platform.OS,
}: {
  preview: boolean;
  spacing: Pick<Theme['spacing'], 'sm'>;
  os?: typeof Platform.OS;
}): { paddingTop?: number } {
  return os === 'ios' && preview ? { paddingTop: spacing.sm } : {};
}

export interface FormScreenProps extends ScreenStateProps {
  /** Title of the native header; the template then sets the header (`formHeaderOptions`). */
  title?: string;
  /** « Annuler » (iOS) or close (Android) at the left of the header. */
  onCancel?: () => void;
  /** An optional preview coat block, above the sections: the strong element of the screen. */
  preview?: ReactNode;
  /** The docked `primary` button (52), with the reason above it while it is disabled. */
  actionBar?: ActionBarProps;
  edges?: Edge[];
  scrollRef?: RefObject<ScrollViewInstance | null>;
  testID?: string;
}

/**
 * The form template (charter 5.2): header (« Annuler » and a centred title on iOS, close and a
 * left-aligned title on Android), optional preview, the sections (each opened by a
 * `SectionHeader`, fields of 52 with their label above) and the docked `ActionBar`. The keyboard
 * and the safe areas are handled here once: the bar rides on the keyboard, the scroll content is
 * padded by its height, and `useScrollToFirstError()` works inside.
 */
export function FormScreen({
  title,
  onCancel,
  preview,
  actionBar,
  edges = ['left', 'right', 'bottom'],
  scrollRef,
  testID,
  children,
  ...states
}: PropsWithChildren<FormScreenProps>) {
  const { spacing } = useTheme();
  // Inside the `Screen`, which draws the header's iOS edge on its behalf (`useHeaderEdge`).
  const header = title ? <FormHeader title={title} onCancel={onCancel} /> : null;
  const slot = stateSlot(states);
  if (slot !== null) {
    return (
      <Screen scroll={false} edges={edges} testID={testID}>
        {header}
        {slot}
      </Screen>
    );
  }
  return (
    <Screen
      edges={edges}
      contentStyle={{ gap: 0, ...formTopPadding({ preview: preview != null, spacing }) }}
      scrollRef={scrollRef}
      testID={testID}
      footer={actionBar ? <ActionBar {...actionBar} /> : undefined}
    >
      {header}
      {preview}
      {children}
    </Screen>
  );
}
