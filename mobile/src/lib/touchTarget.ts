import { Platform, type Insets } from 'react-native';

import { touchTargets } from '@/theme/tokens';

/**
 * The minimum touch target of the running platform (44 on iOS, 48 elsewhere), read when called
 * rather than when the module loads, so that it follows the platform of a test.
 */
export function currentTouchTarget(): number {
  return Platform.OS === 'ios' ? touchTargets.ios : touchTargets.android;
}

/**
 * The `hitSlop` that lifts a control drawn `height` high to the touch target (charter 3.5), or
 * `undefined` when it already reaches it. The layout does not change.
 */
export function hitSlopFor(height: number): Insets | undefined {
  const missing = currentTouchTarget() - height;
  if (missing <= 0) return undefined;
  const side = Math.ceil(missing / 2);
  return { top: side, bottom: side };
}
