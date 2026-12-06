import { View } from 'react-native';

import { useOutingSoon } from '@/api/agenda';
import { useGuardedRouter } from '@/lib/navigation';
import { t } from '@/strings';
import { useTheme } from '@/theme';

import { IconButton } from './IconButton';

export interface AgendaButtonProps {
  /**
   * `header` (default): the round tonal button in the top row of a screen (feed, inbox).
   * `floating`: the round cream button of the map's own controls (`IconButton` variant `map`).
   */
  variant?: 'header' | 'floating';
}

/**
 * The calendar button at the top right of every tab: it opens the Agenda, a screen pushed above
 * the tabs (ADR 0058). Always a round `IconButton` (charter 4.2, 4.19): tonal in a header, on
 * material over a map. A small dot says a walk or a care starts within the next 24 hours; it comes
 * from the Agenda's own queries.
 */
export function AgendaButton({ variant = 'header' }: AgendaButtonProps) {
  const router = useGuardedRouter();
  const soon = useOutingSoon();
  const { colors, radii, borderWidths, statusDot } = useTheme();
  const dot = soon ? (
    <View
      testID="agenda-dot"
      style={{
        position: 'absolute',
        top: statusDot.inset,
        right: statusDot.inset,
        width: statusDot.size,
        height: statusDot.size,
        borderRadius: radii.pill,
        backgroundColor: colors.danger,
        borderWidth: borderWidths.control,
        borderColor: colors.background,
      }}
    />
  ) : null;

  return (
    <IconButton
      testID="agenda-button"
      // Over a map the mock-up draws its own calendar, the same on both platforms.
      icon={variant === 'floating' ? 'calendarMark' : 'calendar'}
      variant={variant === 'floating' ? 'map' : 'tonal'}
      accessibilityLabel={soon ? t.agenda.soonA11y : t.agenda.buttonA11y}
      onPress={() => router.push('/agenda')}
      overlay={dot}
    />
  );
}
