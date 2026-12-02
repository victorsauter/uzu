import { View } from 'react-native';

import { enumValues, type SouvenirAudience } from '@/api/enums';
import { enumLabel, t } from '@/strings';
import { useTheme } from '@/theme';

import { ChoiceGroup } from './Chip';
import { Text } from './Text';

export interface AudiencePickerProps {
  value: SouvenirAudience;
  onChange: (audience: SouvenirAudience) => void;
}

const hints: Record<SouvenirAudience, string> = {
  Members: t.souvenir.audienceMembersHint,
  Friends: t.souvenir.audienceFriendsHint,
};

/** « Tous les membres » or « Amis seulement », with a line saying who then sees the souvenir. */
export function AudiencePicker({ value, onChange }: AudiencePickerProps) {
  const { spacing } = useTheme();
  return (
    <View style={{ gap: spacing.sm }}>
      <ChoiceGroup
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
