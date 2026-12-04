import { isValidElement, type ReactNode } from 'react';
import { RefreshControl } from 'react-native';

import { useTheme } from '@/theme';

import { EmptyState, type EmptyStateProps } from '../EmptyState';
import { ErrorState, type ErrorStateProps } from '../ErrorState';
import { LoadingState } from '../LoadingState';

/** What a template shows: its content, or one of the three states in its place (charter 5, « States »). */
export type ScreenStatus = 'ready' | 'loading' | 'empty' | 'error';

/** The state slots shared by the templates. */
export interface ScreenStateProps {
  /** `ready` (default) shows the content; the other values show their slot instead. */
  status?: ScreenStatus;
  /** Shown while `loading`; a skeleton of the real size where there is one (default: `LoadingState`). */
  loading?: ReactNode;
  /**
   * Shown when `empty`: an element, or the props of the default `EmptyState` (the curious mascot,
   * a title, one sentence, at most one primary button).
   */
  empty?: ReactNode | EmptyStateProps;
  /** Shown on `error`: an element, or the props of the default `ErrorState` (`error`, `onRetry`). */
  error?: ReactNode | ErrorStateProps;
}

/** A slot given as props for the default component, rather than as an element to draw. */
function isDefaultProps<P extends object>(slot: ReactNode | P): slot is P {
  return typeof slot === 'object' && slot !== null && !isValidElement(slot) && !Array.isArray(slot);
}

/**
 * The slot a template shows in place of its content, or `null` to show the content (`ready`).
 * Without a slot, each state has its default: `LoadingState`, `EmptyState`, `ErrorState`.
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
      if (empty === undefined || empty === null) return <EmptyState />;
      return isDefaultProps<EmptyStateProps>(empty) ? <EmptyState {...empty} /> : empty;
    case 'error':
      if (error === undefined || error === null) return <ErrorState />;
      return isDefaultProps<ErrorStateProps>(error) ? <ErrorState {...error} /> : error;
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
