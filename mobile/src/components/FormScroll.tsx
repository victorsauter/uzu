import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  type PropsWithChildren,
  type RefObject,
} from 'react';
import { type ScrollViewInstance, type ViewInstance, type ViewProps } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSequence,
  withTiming,
} from 'react-native-reanimated';

import { haptics } from '@/lib/haptics';
import { useTheme } from '@/theme';

/** Measures the vertical position of a field inside the scroll content; `null` if unknown. */
export type FieldMeasurer = () => Promise<number | null>;

/** Space kept above the field scrolled to, so its label stays visible. */
const SCROLL_MARGIN = 24;
const MEASURE_TIMEOUT_MS = 500;

/** Shakes a field once (charter 7); does nothing when Reduce Motion is on. */
export type FieldShaker = () => void;

/**
 * Registry of the fields of a form, by name, and the logic that picks the
 * first one in error (the highest on screen). Kept free of React for tests.
 */
export function createFieldRegistry() {
  const fields = new Map<string, { measure: FieldMeasurer; shake?: FieldShaker }>();
  const firstError = async (
    errors: Record<string, unknown>,
  ): Promise<{ name: string; offset: number } | null> => {
    const names = Object.keys(errors).filter((name) => Boolean(errors[name]));
    const positions = await Promise.all(
      names.map((name) => fields.get(name)?.measure() ?? Promise.resolve(null)),
    );
    let first: { name: string; y: number } | null = null;
    positions.forEach((y, index) => {
      if (y !== null && (first === null || y < first.y)) first = { name: names[index]!, y };
    });
    if (first === null) return null;
    const { name, y } = first as { name: string; y: number };
    return { name, offset: Math.max(0, y - SCROLL_MARGIN) };
  };
  return {
    register(name: string, measure: FieldMeasurer, shake?: FieldShaker) {
      const entry = { measure, shake };
      fields.set(name, entry);
      return () => {
        if (fields.get(name) === entry) fields.delete(name);
      };
    },
    /** The first field in error (the highest on screen) and the offset to scroll to, or `null`. */
    firstError,
    /** Offset to scroll to for the first field in error, or `null` when none is registered. */
    async firstErrorOffset(errors: Record<string, unknown>): Promise<number | null> {
      return (await firstError(errors))?.offset ?? null;
    },
    /** Shakes the field `name` once. */
    shake(name: string) {
      fields.get(name)?.shake?.();
    },
  };
}

type FieldRegistry = ReturnType<typeof createFieldRegistry>;

interface FormScrollContextValue {
  registry: FieldRegistry;
  scrollRef: RefObject<ScrollViewInstance | null>;
}

const FormScrollContext = createContext<FormScrollContextValue | null>(null);

/** Provided by `Screen` around its scroll view. */
export function FormScrollProvider({
  scrollRef,
  registry: given,
  children,
}: PropsWithChildren<{
  scrollRef: RefObject<ScrollViewInstance | null>;
  /** Tests give their own registry. */
  registry?: FieldRegistry;
}>) {
  const registry = useMemo(() => given ?? createFieldRegistry(), [given]);
  const value = useMemo(() => ({ registry, scrollRef }), [registry, scrollRef]);
  return <FormScrollContext.Provider value={value}>{children}</FormScrollContext.Provider>;
}

/**
 * Returns the function that answers a failed submit. Call it with the form's errors after a failed
 * validation (client or server): `scrollToFirstError(errors)`. Once per call, the error haptic is
 * requested (never once per field); then the screen scrolls to the first field in error, which
 * shakes once (charter 7; no shake with Reduce Motion, the haptic and the scroll stay). Outside a
 * scrolling `Screen` only the haptic is requested. Does nothing when `errors` holds none.
 */
export function useScrollToFirstError() {
  const context = useContext(FormScrollContext);
  return useCallback(
    async (errors: Record<string, unknown>) => {
      if (!Object.values(errors).some(Boolean)) return;
      haptics.error();
      if (!context) return;
      const first = await context.registry.firstError(errors);
      if (first === null) return;
      context.scrollRef.current?.scrollTo({ y: first.offset, animated: true });
      context.registry.shake(first.name);
    },
    [context],
  );
}

/** The sideways swing of one shake, from the tokens: left, right, back halfway, at rest. */
export function shakeSteps(distance: number): number[] {
  return [-distance, distance, -distance / 2, 0];
}

export interface FieldAnchorProps extends ViewProps {
  /** Name of the field in the form's errors (`title`, `allowedSizes`…). */
  name?: string;
}

/**
 * Wraps a form field so `useScrollToFirstError()` can find it. `TextField` and
 * `DateField` use it through their `name` prop; wrap other fields (chip groups,
 * map pickers) directly.
 */
export function FieldAnchor({
  name,
  children,
  style,
  ...props
}: PropsWithChildren<FieldAnchorProps>) {
  const context = useContext(FormScrollContext);
  const ref = useRef<ViewInstance>(null);
  const { motion } = useTheme();
  const reducedMotion = useReducedMotion();
  const offset = useSharedValue(0);
  const shakeStyle = useAnimatedStyle(() => ({ transform: [{ translateX: offset.value }] }));

  useEffect(() => {
    if (!context || !name) return;
    const steps = shakeSteps(motion.shake.distance);
    const stepDuration = motion.shake.duration / steps.length;
    return context.registry.register(
      name,
      () =>
        new Promise((resolve) => {
          // Never leave the caller waiting if the native side does not answer.
          const timeout = setTimeout(() => resolve(null), MEASURE_TIMEOUT_MS);
          const done = (y: number | null) => {
            clearTimeout(timeout);
            resolve(y);
          };
          const field = ref.current;
          const content = context.scrollRef.current?.getInnerViewRef?.();
          if (!field || !content) return done(null);
          field.measureLayout(
            content,
            (_x: number, y: number) => done(y),
            () => done(null),
          );
        }),
      () => {
        if (reducedMotion) return;
        offset.set(withSequence(...steps.map((x) => withTiming(x, { duration: stepDuration }))));
      },
    );
  }, [context, name, motion, offset, reducedMotion]);

  return (
    <Animated.View ref={ref} collapsable={false} style={[style, shakeStyle]} {...props}>
      {children}
    </Animated.View>
  );
}

type ScrollToErrors = (errors: Record<string, unknown>) => Promise<void>;

/** Hands the scroll-to-first-error function of the screen (it needs the screen's context) to the form. */
function ScrollBridge({ onReady }: { onReady: (scroll: ScrollToErrors) => void }) {
  const scrollToFirstError = useScrollToFirstError();
  useEffect(() => onReady(scrollToFirstError), [onReady, scrollToFirstError]);
  return null;
}

/**
 * `useScrollToFirstError()` for a form that renders its own `FormScreen`: the scroll context
 * only exists inside the screen, while the submit handler lives outside it. Render `bridge` as the
 * first child of the screen and call `scrollToFirstError(errors)` from the handler.
 */
export function useScrollToErrorsBridge() {
  const target = useRef<ScrollToErrors>(async () => {});
  const onReady = useCallback((scroll: ScrollToErrors) => {
    target.current = scroll;
  }, []);
  const scrollToFirstError = useCallback(
    (errors: Record<string, unknown>) => target.current(errors),
    [],
  );
  const bridge = useMemo(() => <ScrollBridge onReady={onReady} />, [onReady]);
  return { scrollToFirstError, bridge };
}
