import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { StyleProp, ViewStyle } from 'react-native';

import { useTheme } from '@/theme';

import { PawStamp } from './PawButton';
import { PressableScale } from './PressableScale';

export interface PhotoTargetProps {
  accessibilityLabel: string;
  /** A single tap: opens the photo. */
  onOpen: () => void;
  /**
   * A double tap: gives a paw (charter 4.22) and stamps one on the photo. Left out, every tap
   * opens the photo at once; given, a tap waits `motion.doubleTapWindow` for a second one.
   */
  onDoubleTap?: () => void;
  style?: StyleProp<ViewStyle>;
  children: ReactNode;
}

/**
 * A photo that opens the viewer when it is touched and, when `onDoubleTap` is given, reacts to a
 * double tap with a paw stamped on it. It is one button for a screen reader (a double tap there is
 * the activation: it opens the photo, and the paw button is the accessible reaction).
 */
export function PhotoTarget({
  accessibilityLabel,
  onOpen,
  onDoubleTap,
  style,
  children,
}: PhotoTargetProps) {
  const { motion } = useTheme();
  const [stamp, setStamp] = useState(0);
  const waiting = useRef<ReturnType<typeof setTimeout> | null>(null);
  const leaving = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latest = useRef({ onOpen, onDoubleTap });
  useEffect(() => {
    latest.current = { onOpen, onDoubleTap };
  });

  useEffect(
    () => () => {
      if (waiting.current) clearTimeout(waiting.current);
      if (leaving.current) clearTimeout(leaving.current);
    },
    [],
  );

  function press() {
    if (!latest.current.onDoubleTap) {
      latest.current.onOpen();
      return;
    }
    if (waiting.current === null) {
      waiting.current = setTimeout(() => {
        waiting.current = null;
        latest.current.onOpen();
      }, motion.doubleTapWindow);
      return;
    }
    clearTimeout(waiting.current);
    waiting.current = null;
    latest.current.onDoubleTap();
    // A new stamp replaces the one still showing.
    setStamp((n) => n + 1);
    if (leaving.current) clearTimeout(leaving.current);
    leaving.current = setTimeout(() => setStamp(0), motion.pawStamp.hold + motion.durations.fade);
  }

  return (
    <PressableScale
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      onPress={press}
      style={style}
    >
      {children}
      {stamp > 0 ? <PawStamp key={stamp} /> : null}
    </PressableScale>
  );
}
