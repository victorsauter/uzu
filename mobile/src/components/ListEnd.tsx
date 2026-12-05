import { View } from 'react-native';

import { t } from '@/strings';
import { useTheme } from '@/theme';

import { Mascot } from './Mascot';
import { Text } from './Text';

export interface ListEndProps {
  testID?: string;
}

/**
 * The end of a list or a feed (charter 5.3, 4.21): the asleep mascot (44) on a sand disc of 56, then
 * « Tu es à jour. ». 24 under the last card: the gap of the list (12) and 12 more. The mascot is
 * decorative, the sentence says it all.
 */
export function ListEnd({ testID = 'list-end' }: ListEndProps) {
  const { colors, mascotSizes, radii, spacing } = useTheme();
  return (
    <View
      testID={testID}
      style={{ paddingTop: spacing.xl - spacing.md, alignItems: 'center', gap: spacing.sm }}
    >
      <View
        testID={`${testID}-disc`}
        style={{
          width: mascotSizes.md,
          height: mascotSizes.md,
          borderRadius: radii.pill,
          backgroundColor: colors.infoSoft,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Mascot expression="asleep" size="sm" />
      </View>
      <Text variant="caption" color="textMuted" align="center">
        {t.states.upToDate}
      </Text>
    </View>
  );
}
