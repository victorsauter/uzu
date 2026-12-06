import { Stack } from 'expo-router';
import type { PropsWithChildren, ReactNode, RefObject } from 'react';
import type { ScrollViewInstance } from 'react-native';
import type { Edge } from 'react-native-safe-area-context';

import { formHeaderLayout, formHeaderOptions, type FormHeaderLayout } from '@/lib/stackHeader';
import { useTheme } from '@/theme';

import { ActionBar, type ActionBarProps } from '../ActionBar';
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
  return <Stack.Screen options={formHeaderOptions({ title, onCancel, theme })} />;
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
  const header = title ? <FormHeader title={title} onCancel={onCancel} /> : null;
  const slot = stateSlot(states);
  if (slot !== null) {
    return (
      <>
        {header}
        <Screen scroll={false} edges={edges} testID={testID}>
          {slot}
        </Screen>
      </>
    );
  }
  return (
    <>
      {header}
      <Screen
        edges={edges}
        contentStyle={{ gap: 0 }}
        scrollRef={scrollRef}
        testID={testID}
        footer={actionBar ? <ActionBar {...actionBar} /> : undefined}
      >
        {preview}
        {children}
      </Screen>
    </>
  );
}
