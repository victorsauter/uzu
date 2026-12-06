import { ScrollView, View } from 'react-native';

import type { AvatarPhotoFields } from '@/api/photo';
import { currentTouchTarget } from '@/lib/touchTarget';
import { format, t } from '@/strings';
import { useLineLimit, useTheme } from '@/theme';

import { Avatar } from './Avatar';
import { Icon } from './Icon';
import { PressableScale } from './PressableScale';
import { Text } from './Text';

/** One dog of the selector. */
export interface DogSelectorDog {
  id: string;
  name: string;
  /** The dog as the API returned it, for its photo; without one the paw on sand is drawn. */
  photo?: AvatarPhotoFields | null;
  /** Read after the name (« Moyen »): its size, usually. */
  detail?: string;
  /** Why it cannot be chosen (« Déjà inscrit »): the toggle is then disabled and reads the reason. */
  unavailableReason?: string | null;
  /**
   * Already registered on the walk by me (mock-ups « Balade, inscrit »): drawn chosen, with the ring
   * and the check, and read « inscrit »; pressing it calls `onToggle` (the caller offers to cancel).
   */
  registered?: boolean;
}

export interface DogSelectorProps {
  dogs: DogSelectorDog[];
  /** The ids of the chosen dogs (controlled). */
  selected: readonly string[];
  /** Called with the dog pressed: the caller adds or removes it. */
  onToggle: (dogId: string) => void;
  /** Shows each name under its avatar (default). `false` in the action bar, where the line is short. */
  showNames?: boolean;
  testID?: string;
}

/**
 * What a screen reader reads for a dog of the selector (charter 4.12): « Filou, Moyen, choisi »;
 * an unavailable dog reads its reason instead of being chosen.
 */
export function dogSelectorLabel(dog: DogSelectorDog, selected: boolean): string {
  const base = dog.detail
    ? format(t.dogSelector.withDetail, { name: dog.name, detail: dog.detail })
    : dog.name;
  if (dog.unavailableReason) {
    return format(t.dogSelector.unavailable, { label: base, reason: dog.unavailableReason });
  }
  if (dog.registered) return format(t.dogSelector.registered, { label: base });
  return selected ? format(t.dogSelector.selected, { label: base }) : base;
}

/**
 * The member's dogs as round avatars of 44 on one line, each a toggle (charter 4.12). A chosen dog
 * gets a fawn ring and a check, and so does a dog already registered (`registered`); a dog without
 * a photo shows the paw on sand. The line scrolls when
 * the dogs do not fit. Controlled: `selected` and `onToggle`.
 */
export function DogSelector({
  dogs,
  selected,
  onToggle,
  showNames = true,
  testID,
}: DogSelectorProps) {
  const { avatarMarks, avatarSizes, colors, opacity, radii, spacing } = useTheme();
  const nameLines = useLineLimit(1);
  const ringed = avatarSizes.md + avatarMarks.ring * 4;
  const cell = Math.max(ringed, currentTouchTarget());

  return (
    <ScrollView
      horizontal
      testID={testID}
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={{ gap: spacing.sm }}
    >
      {dogs.map((dog) => {
        const disabled = Boolean(dog.unavailableReason);
        const isSelected = selected.includes(dog.id) || (Boolean(dog.registered) && !disabled);
        return (
          <PressableScale
            key={dog.id}
            testID={`dog-selector-${dog.id}`}
            accessibilityRole="checkbox"
            accessibilityLabel={dogSelectorLabel(dog, isSelected)}
            accessibilityState={{ checked: isSelected, disabled }}
            disabled={disabled}
            onPress={() => onToggle(dog.id)}
            ripple={{ borderless: true, radius: cell / 2 }}
            style={{
              alignItems: 'center',
              gap: spacing.xs,
              minWidth: cell,
              maxWidth: showNames ? cell + spacing.lg : undefined,
              opacity: disabled ? opacity.disabled : 1,
            }}
          >
            <View
              testID={`dog-selector-ring-${dog.id}`}
              style={{
                width: ringed,
                height: ringed,
                borderRadius: radii.pill,
                borderWidth: avatarMarks.ring,
                borderColor: isSelected ? colors.primary : 'transparent',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Avatar name={dog.name} photo={dog.photo} kind="dog" size="md" decorative />
              {isSelected ? (
                <View
                  testID={`dog-selector-check-${dog.id}`}
                  style={{
                    position: 'absolute',
                    right: 0,
                    bottom: 0,
                    width: avatarMarks.check,
                    height: avatarMarks.check,
                    borderRadius: radii.pill,
                    backgroundColor: colors.primary,
                    borderWidth: avatarMarks.ring,
                    borderColor: colors.surface,
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <Icon name="check" size="sm" color="onPrimary" />
                </View>
              ) : null}
            </View>
            {showNames ? (
              <Text
                variant="caption"
                color={isSelected ? 'text' : 'textMuted'}
                numberOfLines={nameLines}
                align="center"
                importantForAccessibility="no"
                accessibilityElementsHidden
              >
                {dog.name}
              </Text>
            ) : null}
          </PressableScale>
        );
      })}
    </ScrollView>
  );
}
