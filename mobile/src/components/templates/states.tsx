import type { ReactNode } from 'react';
import { RefreshControl } from 'react-native';

import { useTheme } from '@/theme';

import { LoadingState } from '../LoadingState';

/** What a template shows: its content, or one of the three states in its place (charter 5, « States »). */
export type ScreenStatus = 'ready' | 'loading' | 'empty' | 'error';

/** The state slots shared by the templates. */
export interface ScreenStateProps {
  /** `ready` (default) shows the content; the other values show their slot instead. */
  status?: ScreenStatus;
  /** Shown while `loading`; a skeleton of the real size where there is one (default: `LoadingState`). */
  loading?: ReactNode;
  /** Shown when `empty`: an `EmptyState`. */
  empty?: ReactNode;
  /** Shown on `error`: an `ErrorState` with its retry. */
  error?: ReactNode;
}

/**
 * The slot a template shows in place of its content, or `null` to show the content: `ready`, or a
 * state whose slot was not given (an empty list may simply draw nothing in its place).
 */
export function stateSlot({
  status = 'ready',
  loading,
  empty,
  error,
}: ScreenStateProps): ReactNode {
  switch (status) {
    case 'loading':
      return loading ?? <LoadingState />;
    case 'empty':
      return empty ?? null;
    case 'error':
      return error ?? null;
    default:
      return null;
  }
}

/** Pull to refresh, in the theme's colour; `undefined` without `onRefresh`. */
export function useRefreshControl(
  refreshing: boolean | undefined,
  onRefresh: (() => void) | undefined,
) {
  const { colors } = useTheme();
  if (!onRefresh) return undefined;
  return (
    <RefreshControl
      refreshing={Boolean(refreshing)}
      onRefresh={onRefresh}
      tintColor={colors.primary}
      colors={[colors.primary]}
    />
  );
}
