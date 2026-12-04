import { View } from 'react-native';

import { useOutingSoon } from '@/api/agenda';
import { useGuardedRouter } from '@/lib/navigation';
import { t } from '@/strings';
import { useTheme } from '@/theme';

import { Icon } from './Icon';
import { IconButton } from './IconButton';
import { PressableScale } from './PressableScale';

export interface AgendaButtonProps {
  /**
   * `header` (default): a plain calendar icon in the top row of a screen. `floating`: a round
   * button on the floating material, like the map's own controls, for the map and for a cover photo.
   */
  variant?: 'header' | 'floating';
}

/**
 * The calendar button at the top right of every tab: it opens the Agenda, a screen pushed above
 * the tabs (ADR 0058). A small dot says a walk or a care starts within the next 24 hours; it comes
 * from the Agenda's own queries.
 */
export function AgendaButton({ variant = 'header' }: AgendaButtonProps) {
  const router = useGuardedRouter();
  const soon = useOutingSoon();
  const { colors, minTouchSize } = useTheme();
  const label = soon ? t.agenda.soonA11y : t.agenda.buttonA11y;
  const dot = soon ? (
    <View
      testID="agenda-dot"
      style={{
        position: 'absolute',
        top: variant === 'floating' ? 6 : 8,
        right: variant === 'floating' ? 6 : 8,
        width: 10,
        height: 10,
        borderRadius: 5,
        backgroundColor: colors.danger,
        borderWidth: 1.5,
        borderColor: colors.background,
      }}
    />
  ) : null;

  if (variant === 'floating') {
    return (
      <IconButton
        testID="agenda-button"
        icon="calendar"
        variant="material"
        accessibilityLabel={label}
        onPress={() => router.push('/agenda')}
        overlay={dot}
      />
    );
  }

  return (
    <PressableScale
      testID="agenda-button"
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={() => router.push('/agenda')}
      style={{
        width: minTouchSize,
        height: minTouchSize,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <View
        style={{
          width: minTouchSize,
          height: minTouchSize,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Icon name="calendar" size="lg" color="primary" />
        {dot}
      </View>
    </PressableScale>
  );
}
