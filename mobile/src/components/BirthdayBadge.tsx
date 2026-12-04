import { View } from 'react-native';

import { nearBirthday } from '@/lib/age';
import { format, plural, t } from '@/strings';
import { useTheme } from '@/theme';

import { Icon } from './Icon';
import { Text } from './Text';

export interface BirthdayBadgeProps {
  /** The dog's `birthDate` (`AAAA-MM-JJ`), when known. */
  birthDate: string | null | undefined;
  /** The current day; today by default (tests give a fixed one). */
  now?: Date;
}

/**
 * Highlight of the dog page when its birthday is today or within the week: « C’est son
 * anniversaire aujourd’hui ! », « Son anniversaire, c’est demain ! », « … est dans 5 jours »,
 * with the age it reaches. A dog born on 29 February celebrates on the 28th in the years
 * without a 29 February (`nearBirthday`). Shows nothing otherwise.
 */
export function BirthdayBadge({ birthDate, now }: BirthdayBadgeProps) {
  const { colors, radii, spacing } = useTheme();
  const birthday = nearBirthday(birthDate, now);
  if (!birthday) return null;

  const { daysUntil, turns } = birthday;
  const title =
    daysUntil === 0
      ? t.dog.birthdayToday
      : daysUntil === 1
        ? t.dog.birthdayTomorrow
        : format(t.dog.birthdaySoon, { count: daysUntil });
  const detail = format(daysUntil === 0 ? t.dog.birthdayTurnsToday : t.dog.birthdayTurnsSoon, {
    age: plural(t.dog.ageYears, turns),
  });

  return (
    <View
      testID="dog-birthday"
      accessible
      accessibilityLabel={`${title} ${detail}`}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: spacing.md,
        padding: spacing.md,
        borderRadius: radii.lg,
        backgroundColor: colors.primarySoft,
      }}
    >
      <Icon name="gift" size="lg" color="primary" />
      <View style={{ flex: 1 }}>
        <Text variant="subheading" color="primary">
          {title}
        </Text>
        <Text color="primary">{detail}</Text>
      </View>
    </View>
  );
}
