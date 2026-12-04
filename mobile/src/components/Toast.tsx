import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type PropsWithChildren,
} from 'react';
import { AccessibilityInfo, Platform, StyleSheet, View } from 'react-native';
import Animated, {
  FadeIn,
  FadeInDown,
  FadeOut,
  ReduceMotion,
  useReducedMotion,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { NavigationContext } from 'expo-router/react-navigation';

import { haptics } from '@/lib/haptics';
import { useTheme, type Theme } from '@/theme';

import { Button } from './Button';
import { Icon } from './Icon';
import { Material } from './Material';
import { Text } from './Text';

/** `success` (default): a check and the success haptic (charter 4.16). `info`: the message alone, no haptic. */
export type ToastKind = 'success' | 'info';

export interface ToastAction {
  /** One short verb: « Annuler ». */
  label: string;
  onPress: () => void;
}

export interface ToastOptions {
  /** A short message: « Souvenir publié ». */
  message: string;
  kind?: ToastKind;
  /** At most one action; the toast then stays longer. There is never a close button. */
  action?: ToastAction;
}

export interface ToastApi {
  /** Shows a toast, replacing the one on screen: one at a time. */
  show: (options: ToastOptions) => void;
  /** Takes the toast away before its time. */
  hide: () => void;
}

const noop: ToastApi = { show: () => undefined, hide: () => undefined };
const ToastContext = createContext<ToastApi>(noop);

interface ClearanceRegistry {
  set: (id: string, height: number) => void;
  remove: (id: string) => void;
}
const ClearanceContext = createContext<ClearanceRegistry | null>(null);

/** Shows and hides the toast. Outside `ToastProvider` it does nothing. */
export function useToast(): ToastApi {
  return useContext(ToastContext);
}

/** How long a toast stays: longer when it holds an action, so that there is time to reach it. */
export function toastDuration(
  options: Pick<ToastOptions, 'action'>,
  motion: Theme['motion'],
): number {
  return options.action ? motion.durations.toastWithAction : motion.durations.toast;
}

/**
 * Distance of the toast from the bottom of the screen: above the highest bar registered with
 * `useToastClearance` (the docked action bar, the tab bar), or above the bottom safe area, with
 * `gap` between.
 */
export function toastBottom({
  safeBottom,
  clearance,
  gap,
}: {
  safeBottom: number;
  clearance: number;
  gap: number;
}): number {
  return (clearance > 0 ? clearance : safeBottom) + gap;
}

/**
 * How the toast comes in: it rises and fades in over `slow` (320 ms, the success moment of
 * charter 7); with « Réduire les animations » it only fades, over the same time.
 */
export function toastMotion(
  reducedMotion: boolean,
  motion: Theme['motion'],
): { enter: 'rise' | 'fade'; duration: number } {
  return { enter: reducedMotion ? 'fade' : 'rise', duration: motion.durations.slow };
}

/** Whether the screen that holds the caller is the one on top (true outside a navigator). */
function useScreenFocused(): boolean {
  const navigation = useContext(NavigationContext);
  const [focused, setFocused] = useState(() => navigation?.isFocused() ?? true);
  useEffect(() => {
    if (!navigation) return;
    const unsubscribers = [
      navigation.addListener('focus', () => setFocused(true)),
      navigation.addListener('blur', () => setFocused(false)),
    ];
    return () => unsubscribers.forEach((unsubscribe) => unsubscribe());
  }, [navigation]);
  return focused;
}

/**
 * Keeps the toast above a bar of `height` docked at the bottom of the screen (safe area included)
 * while the screen that holds it is on top. The `ActionBar` calls it; the tab bar will too.
 */
export function useToastClearance(height: number): void {
  const registry = useContext(ClearanceContext);
  const id = useId();
  const focused = useScreenFocused();
  useEffect(() => {
    if (!registry) return;
    if (focused && height > 0) registry.set(id, height);
    else registry.remove(id);
    return () => registry.remove(id);
  }, [registry, id, height, focused]);
}

interface Shown {
  id: number;
  options: ToastOptions;
}

/**
 * Holds the toast of the app (charter 4.16): mounted once, at the root layout. `useToast().show()`
 * draws one floating capsule (glass on iOS, opaque on Android) near the bottom, above the docked
 * action bar or the tab bar; it leaves by itself. It is announced to the screen reader: an
 * announcement on iOS, a polite live region on Android.
 */
export function ToastProvider({ children }: PropsWithChildren) {
  const { motion } = useTheme();
  const [shown, setShown] = useState<Shown | null>(null);
  const [clearances, setClearances] = useState<Record<string, number>>({});
  const nextId = useRef(0);

  const hide = useCallback(() => setShown(null), []);
  const show = useCallback((options: ToastOptions) => {
    nextId.current += 1;
    setShown({ id: nextId.current, options });
    if ((options.kind ?? 'success') === 'success') haptics.success();
    if (Platform.OS === 'ios') AccessibilityInfo.announceForAccessibility(options.message);
  }, []);

  // Leaves by itself; a new toast starts its own time.
  useEffect(() => {
    if (!shown) return;
    const timer = setTimeout(hide, toastDuration(shown.options, motion));
    return () => clearTimeout(timer);
  }, [shown, hide, motion]);

  const api = useMemo(() => ({ show, hide }), [show, hide]);
  const registry = useMemo<ClearanceRegistry>(
    () => ({
      set: (id, height) =>
        setClearances((current) =>
          current[id] === height ? current : { ...current, [id]: height },
        ),
      remove: (id) =>
        setClearances((current) => {
          if (!(id in current)) return current;
          const { [id]: _removed, ...rest } = current;
          return rest;
        }),
    }),
    [],
  );
  const clearance = Math.max(0, ...Object.values(clearances));

  return (
    <ToastContext.Provider value={api}>
      <ClearanceContext.Provider value={registry}>
        {children}
        <ToastHost shown={shown} clearance={clearance} onAction={hide} />
      </ClearanceContext.Provider>
    </ToastContext.Provider>
  );
}

function ToastHost({
  shown,
  clearance,
  onAction,
}: {
  shown: Shown | null;
  clearance: number;
  onAction: () => void;
}) {
  const { motion, radii, spacing, controlHeights, iconSizes } = useTheme();
  const insets = useSafeAreaInsets();
  const reducedMotion = useReducedMotion();
  const { enter, duration } = toastMotion(reducedMotion, motion);
  // Reanimated skips layout animations under « Réduire les animations »: the fade is kept on purpose.
  const entering =
    enter === 'fade'
      ? FadeIn.duration(duration).reduceMotion(ReduceMotion.Never)
      : FadeInDown.duration(duration);
  const exiting = FadeOut.duration(motion.durations.fade).reduceMotion(ReduceMotion.Never);
  const options = shown?.options;
  const kind = options?.kind ?? 'success';

  return (
    // Always mounted, so that Android announces the message as the live region's content changes.
    <View
      pointerEvents="box-none"
      accessibilityLiveRegion="polite"
      testID="toast-host"
      style={[
        styles.host,
        {
          bottom: toastBottom({ safeBottom: insets.bottom, clearance, gap: spacing.md }),
          paddingHorizontal: spacing.lg,
        },
      ]}
    >
      {shown && options ? (
        <Animated.View key={shown.id} entering={entering} exiting={exiting} testID="toast">
          <Material
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: spacing.sm,
              minHeight: controlHeights.md,
              borderRadius: radii.pill,
              paddingLeft: spacing.lg,
              paddingRight: options.action ? spacing.xs : spacing.lg,
              paddingVertical: spacing.xs,
            }}
          >
            {kind === 'success' ? <Icon name="check" size={iconSizes.md} color="success" /> : null}
            <Text variant="label" style={{ flexShrink: 1 }}>
              {options.message}
            </Text>
            {options.action ? (
              <Button
                variant="plain"
                size="sm"
                label={options.action.label}
                onPress={() => {
                  options.action?.onPress();
                  onAction();
                }}
              />
            ) : null}
          </Material>
        </Animated.View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  host: {
    position: 'absolute',
    left: 0,
    right: 0,
    alignItems: 'center',
  },
});
