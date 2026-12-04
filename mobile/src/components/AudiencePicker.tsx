import { View } from 'react-native';

import { enumValues, type SouvenirAudience } from '@/api/enums';
import { enumLabel, t } from '@/strings';
import { useTheme } from '@/theme';

import { SegmentedControl } from './SegmentedControl';
import { Text } from './Text';

export interface AudiencePickerProps {
  value: SouvenirAudience;
  onChange: (audience: SouvenirAudience) => void;
}

const hints: Record<SouvenirAudience, string> = {
  Members: t.souvenir.audienceMembersHint,
  Friends: t.souvenir.audienceFriendsHint,
};

/**
 * « Tous les membres » or « Amis seulement »: a choice between two named options, so a segmented
 * control (charter 4.10), with a line saying who then sees the souvenir.
 */
export function AudiencePicker({ value, onChange }: AudiencePickerProps) {
  const { spacing } = useTheme();
  return (
    <View style={{ gap: spacing.sm }}>
      <SegmentedControl
        accessibilityLabel={t.souvenir.audienceGroup}
        options={enumValues.SouvenirAudience.map((audience) => ({
          value: audience,
          label: enumLabel('SouvenirAudience', audience),
        }))}
        value={value}
        onChange={onChange}
      />
      <Text variant="caption" color="textMuted">
        {hints[value]}
      </Text>
    </View>
  );
}
