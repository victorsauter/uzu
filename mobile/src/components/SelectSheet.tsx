import { useRef } from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  type ScrollViewInstance,
  StyleSheet,
  useWindowDimensions,
  View,
  type LayoutChangeEvent,
} from 'react-native';
import Animated, { FadeIn, SlideInDown, useReducedMotion } from 'react-native-reanimated';

import { haptics } from '@/lib/haptics';
import { useWindowInsets } from '@/lib/windowInsets';
import { useTheme } from '@/theme';

import { Icon } from './Icon';
import { SheetHandle } from './SheetChrome';
import { Text } from './Text';

export interface SelectSheetOption<T extends string | number> {
  value: T;
  label: string;
}

export interface SelectSheetProps<T extends string | number> {
  /** Title of the sheet and its accessible name (« Durée »). */
  title: string;
  options: readonly SelectSheetOption<T>[];
  /** A line under the title: the rule of the values (« Entre 15 min et 8 h. »). */
  hint?: string;
  /** The chosen option: checked, and scrolled into view when the sheet opens. */
  value: T;
  /** The person chose an option: the sheet closes with it. */
  onSelect: (value: T) => void;
  onClose: () => void;
  testID?: string;
}

/** Share of the window the list may take: a sheet never covers all of the screen. */
const MAX_HEIGHT_SHARE = 0.6;

/**
 * A list of values to choose one from, in a sheet rising from the bottom (charter 4.20): opaque
 * `surface`, top radius 28, the drag handle, a dimmed backdrop that closes it, like every sheet of
 * the app. It is drawn in a `Modal` so that a screen can open it from anywhere in its content
 * (the duration of a walk: 32 values, too many for a menu). Choosing a value applies it and
 * closes the sheet; the Android back button and a touch on the backdrop close it without a choice.
 */
export function SelectSheet<T extends string | number>({
  title,
  hint,
  options,
  value,
  onSelect,
  onClose,
  testID = 'select-sheet',
}: SelectSheetProps<T>) {
  const { colors, radii, spacing, touchTarget, sheet, motion } = useTheme();
  const window = useWindowDimensions();
  const insets = useWindowInsets();
  const reducedMotion = useReducedMotion();
  const scroll = useRef<ScrollViewInstance>(null);

  const index = Math.max(
    0,
    options.findIndex((option) => option.value === value),
  );

  /** Brings the chosen value into view (two rows above it stay visible). */
  function revealChosen(event: LayoutChangeEvent) {
    if (event.nativeEvent.layout.height <= 0) return;
    scroll.current?.scrollTo({ y: Math.max(0, index - 2) * touchTarget, animated: false });
  }

  return (
    <Modal
      testID={testID}
      visible
      transparent
      animationType="none"
      statusBarTranslucent
      navigationBarTranslucent
      supportedOrientations={['portrait', 'landscape']}
      onRequestClose={onClose}
    >
      <Animated.View
        entering={reducedMotion ? undefined : FadeIn.duration(motion.durations.base)}
        style={StyleSheet.absoluteFill}
      >
        <Pressable
          testID={`${testID}-backdrop`}
          accessible={false}
          importantForAccessibility="no"
          onPress={onClose}
          style={[StyleSheet.absoluteFill, { backgroundColor: sheet.scrim }]}
        />
      </Animated.View>
      <View pointerEvents="box-none" style={{ flex: 1, justifyContent: 'flex-end' }}>
        <Animated.View
          accessibilityViewIsModal
          accessibilityLabel={title}
          entering={reducedMotion ? undefined : SlideInDown.duration(motion.durations.base)}
          style={{
            backgroundColor: colors.surface,
            borderTopLeftRadius: radii.xl,
            borderTopRightRadius: radii.xl,
            paddingBottom: insets.bottom + spacing.sm,
          }}
        >
          <SheetHandle />
          <Text
            variant="subheading"
            accessibilityRole="header"
            style={{ paddingHorizontal: spacing.lg, paddingBottom: hint ? 0 : spacing.sm }}
          >
            {title}
          </Text>
          {hint ? (
            <Text
              variant="caption"
              color="textMuted"
              style={{ paddingHorizontal: spacing.lg, paddingBottom: spacing.sm }}
            >
              {hint}
            </Text>
          ) : null}
          <ScrollView
            ref={scroll}
            testID={`${testID}-list`}
            onLayout={revealChosen}
            style={{ maxHeight: window.height * MAX_HEIGHT_SHARE }}
          >
            {options.map((option) => {
              const chosen = option.value === value;
              return (
                <Pressable
                  key={String(option.value)}
                  accessibilityRole="menuitem"
                  accessibilityLabel={option.label}
                  accessibilityState={{ selected: chosen, checked: chosen }}
                  android_ripple={{ color: colors.primarySoft }}
                  onPress={() => {
                    haptics.selection();
                    onSelect(option.value);
                  }}
                  style={({ pressed }) => ({
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: spacing.sm,
                    minHeight: touchTarget,
                    paddingHorizontal: spacing.lg,
                    backgroundColor: pressed ? colors.primarySoft : 'transparent',
                  })}
                >
                  <Text
                    variant={chosen ? 'label' : 'body'}
                    color={chosen ? 'primary' : 'text'}
                    style={{ flex: 1 }}
                  >
                    {option.label}
                  </Text>
                  {chosen ? <Icon name="check" size="md" color="primary" /> : null}
                </Pressable>
              );
            })}
          </ScrollView>
        </Animated.View>
      </View>
    </Modal>
  );
}
