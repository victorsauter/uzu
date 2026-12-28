import { useEffect, useState, type ReactNode } from 'react';
import { Keyboard, Platform, View, type LayoutChangeEvent } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { dockRadius, useLargeText, useTheme } from '@/theme';

import { Button } from './Button';
import type { IconName } from './Icon';
import { Material } from './Material';
import { SuccessCapsule } from './SuccessCapsule';
import { Text } from './Text';
import { useToastClearance } from './Toast';

/** One button of the bar. */
export interface ActionBarAction {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  loading?: boolean;
  icon?: IconName;
  accessibilityLabel?: string;
  /**
   * For `primary` only: `tonal` draws the main action of a screen that has no primary to offer, such
   * as « Modifier mon inscription » on a walk I joined (mock-ups « Balade, inscrit », #81).
   * `dangerSoft` draws the main action of a screen whose purpose is to take something back
   * (« Retirer la validation »): reversible, so soft red and never the filled `danger`.
   */
  variant?: 'primary' | 'tonal' | 'dangerSoft';
}

export interface ActionBarProps {
  /** The one primary action of the screen: a `primary` button of 52. */
  primary: ActionBarAction;
  /** An optional second action, drawn `tonal` at the left of the primary (a pair is tonal + primary). */
  secondary?: ActionBarAction;
  /**
   * Why the primary button is disabled (« Choisis au moins un chien »): a `caption` just above the
   * buttons, never under them. Shown only while `primary.disabled` is true.
   */
  reason?: string;
  /**
   * Why the last press was refused, when no field of the form shows it (network down, 403, a limit
   * reached): a `caption` in `danger` at the same place, before `reason` and `summary`.
   */
  error?: string | null;
  /** A short summary above the buttons when there is no reason to show (« 2 chiens choisis »). */
  summary?: string;
  /**
   * The primary action is done: its place is taken by the success capsule (« Inscrit », charter
   * 6.2), in place. `animate` is true when the user just pressed the button.
   */
  done?: { label: string; animate?: boolean };
  /** Drawn on the line of the primary button, at its left: the dog selector (charter 4.17). */
  leading?: ReactNode;
  /** The height of the whole bar, safe area included, each time it changes: a scroll view pads its content by it. */
  onHeightChange?: (height: number) => void;
  testID?: string;
}

/** How the content of the bar is laid out: one button, a line (two buttons, or leading + button), or stacked. */
export type ActionBarLayout = 'single' | 'row' | 'stack';

/**
 * The layout of the bar: a lone primary button fills the width; two elements share a line, and
 * stack (primary on top, just under its reason) once the text is enlarged to 130 % and more,
 * where two labels no longer fit side by side (charter 10).
 */
export function actionBarLayout({
  hasSecondary,
  hasLeading,
  largeText,
}: {
  hasSecondary: boolean;
  hasLeading: boolean;
  largeText: boolean;
}): ActionBarLayout {
  if (!hasSecondary && !hasLeading) return 'single';
  return largeText ? 'stack' : 'row';
}

/**
 * The space under the buttons. The bar runs to the bottom edge of the screen (its material shows
 * behind the home indicator), so its content keeps clear of the bottom safe area, and of at least
 * `minimum`. While the keyboard is up the bar sits on it (the screen pads itself by the keyboard's
 * height): the safe area is under the keyboard, only `minimum` stays.
 */
export function actionBarBottomPadding({
  safeBottom,
  keyboardVisible,
  minimum,
}: {
  safeBottom: number;
  keyboardVisible: boolean;
  minimum: number;
}): number {
  if (keyboardVisible) return minimum;
  return Math.max(safeBottom, minimum);
}

/**
 * Whether the software keyboard is up. Read when it is about to show on iOS (`keyboardWill*`,
 * so that the bar changes with the keyboard), once it has shown on Android, where only the
 * `keyboardDid*` events exist.
 */
export function useKeyboardVisible(): boolean {
  const [visible, setVisible] = useState(() => Keyboard.isVisible());
  useEffect(() => {
    const ios = Platform.OS === 'ios';
    const subscriptions = [
      Keyboard.addListener(ios ? 'keyboardWillShow' : 'keyboardDidShow', () => setVisible(true)),
      Keyboard.addListener(ios ? 'keyboardWillHide' : 'keyboardDidHide', () => setVisible(false)),
    ];
    return () => subscriptions.forEach((subscription) => subscription.remove());
  }, []);
  return visible;
}

/**
 * The docked action bar of a form or a detail screen (charter 4.17): over the content at the
 * bottom of the screen, glass on iOS and opaque `surface` with a top hairline and an upward shadow
 * on Android (`Material` `dock`). It holds the primary button (52), or one line of a leading
 * element (dog selector) and the primary button, with an optional tonal secondary. The reason of a
 * disabled primary shows just above it.
 *
 * Place it with `Screen`'s `footer` (or a template's `actionBar`): the screen positions it, pads
 * its scroll content by its height and lifts it with the keyboard. It keeps the toast above it.
 */
export function ActionBar({
  primary,
  secondary,
  reason,
  error,
  summary,
  leading,
  done,
  onHeightChange,
  testID,
}: ActionBarProps) {
  const { spacing, borderWidths } = useTheme();
  const insets = useSafeAreaInsets();
  const keyboardVisible = useKeyboardVisible();
  const largeText = useLargeText();
  const [height, setHeight] = useState(0);
  useToastClearance(height);

  const layout = actionBarLayout({
    hasSecondary: Boolean(secondary),
    hasLeading: Boolean(leading),
    largeText,
  });
  const note = error || (!done && primary.disabled && reason ? reason : summary);
  const stacked = layout === 'stack';

  function onLayout(event: LayoutChangeEvent) {
    const next = Math.round(event.nativeEvent.layout.height);
    if (next === height) return;
    setHeight(next);
    onHeightChange?.(next);
  }

  // Beside a leading element the primary button keeps the width of its label (it never shrinks
  // below it, so the label stays on one line); the leading element gives way and scrolls instead.
  const primaryButton = (
    <View
      testID="action-bar-primary-slot"
      style={stacked ? null : leading ? { flexGrow: 1, flexShrink: 0 } : { flex: 1 }}
    >
      {done ? (
        <SuccessCapsule label={done.label} animate={done.animate} testID="action-bar-done" />
      ) : (
        <Button
          size="lg"
          variant={primary.variant ?? 'primary'}
          label={primary.label}
          onPress={primary.onPress}
          disabled={primary.disabled}
          loading={primary.loading}
          icon={primary.icon}
          accessibilityLabel={primary.accessibilityLabel}
          testID="action-bar-primary"
        />
      )}
    </View>
  );
  const secondaryButton = secondary ? (
    <View style={stacked ? null : { flex: 1 }}>
      <Button
        size="lg"
        variant="tonal"
        label={secondary.label}
        onPress={secondary.onPress}
        disabled={secondary.disabled}
        loading={secondary.loading}
        icon={secondary.icon}
        accessibilityLabel={secondary.accessibilityLabel}
        testID="action-bar-secondary"
      />
    </View>
  ) : null;
  const leadingElement = leading ? (
    <View testID="action-bar-leading" style={stacked ? null : { flexShrink: 1, minWidth: 0 }}>
      {leading}
    </View>
  ) : null;

  const noteText = note ? (
    <Text
      variant="caption"
      color={error ? 'danger' : 'textMuted'}
      align="center"
      testID="action-bar-note"
      accessibilityLiveRegion="polite"
    >
      {note}
    </Text>
  ) : null;

  return (
    <View onLayout={onLayout} testID={testID}>
      <Material
        variant="dock"
        style={{
          // iOS: the glass-like bar has rounded top corners (24); Android's is square.
          ...(Platform.OS === 'ios'
            ? { borderTopLeftRadius: dockRadius, borderTopRightRadius: dockRadius }
            : null),
          // Android: 15 + the 1 px border of the mock-up, so 16 from the top edge; iOS: 12.
          paddingTop: Platform.OS === 'android' ? spacing.lg - borderWidths.thin : spacing.md,
          paddingHorizontal: spacing.lg,
          paddingBottom: actionBarBottomPadding({
            safeBottom: insets.bottom,
            keyboardVisible,
            minimum: spacing.md,
          }),
          gap: spacing.sm,
        }}
      >
        {stacked ? (
          // Stacked: the leading element on top, then the reason just above the primary button.
          <View testID="action-bar-buttons" style={{ gap: spacing.sm }}>
            {leadingElement}
            {noteText}
            {primaryButton}
            {secondaryButton}
          </View>
        ) : (
          <>
            {noteText}
            {/* 12 between the elements of the line, as in every docked bar of the mock-ups. */}
            <View
              testID="action-bar-buttons"
              style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}
            >
              {leadingElement}
              {secondaryButton}
              {primaryButton}
            </View>
          </>
        )}
      </Material>
    </View>
  );
}
