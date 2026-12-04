import { Stack } from 'expo-router';
import type { PropsWithChildren, ReactNode, RefObject } from 'react';
import { Platform, type ScrollViewInstance } from 'react-native';
import type { Edge } from 'react-native-safe-area-context';

import { t } from '@/strings';

import { ActionBar, type ActionBarProps } from '../ActionBar';
import { Button } from '../Button';
import { IconButton } from '../IconButton';
import { Screen } from '../Screen';
import { stateSlot, type ScreenStateProps } from './states';

/** How the form header is drawn on a platform (charter 5.2 and 9). */
export interface FormHeaderLayout {
  titleAlign: 'center' | 'left';
  /** « Annuler » as text (iOS) or a close icon (Android), at the left. */
  cancel: 'text' | 'icon';
}

/** iOS: « Annuler » at the left and a centred title. Android: a close icon and a left-aligned title. */
export function formHeaderLayout(os: typeof Platform.OS): FormHeaderLayout {
  return os === 'ios'
    ? { titleAlign: 'center', cancel: 'text' }
    : { titleAlign: 'left', cancel: 'icon' };
}

/** The control at the left of a form header, for the running platform. */
export function FormCancel({ onCancel }: { onCancel: () => void }) {
  if (formHeaderLayout(Platform.OS).cancel === 'text') {
    return <Button variant="plain" size="sm" label={t.common.cancel} onPress={onCancel} />;
  }
  return (
    <IconButton
      icon="close"
      variant="compact"
      accessibilityLabel={t.common.close}
      onPress={onCancel}
    />
  );
}

/**
 * The options of the native header of a form (charter 5.2): its title, aligned by platform, and
 * « Annuler » or the close icon at the left in place of the back button. Nothing at the right.
 */
export function formHeaderOptions({ title, onCancel }: { title: string; onCancel?: () => void }) {
  const { titleAlign } = formHeaderLayout(Platform.OS);
  return {
    title,
    headerTitleAlign: titleAlign,
    headerRight: () => null,
    ...(onCancel
      ? { headerBackVisible: false, headerLeft: () => <FormCancel onCancel={onCancel} /> }
      : {}),
  };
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
  const header = title ? <Stack.Screen options={formHeaderOptions({ title, onCancel })} /> : null;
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
