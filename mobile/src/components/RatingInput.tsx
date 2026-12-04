import { View } from 'react-native';

import type { ReviewSummary } from '@/api/types';
import { haptics } from '@/lib/haptics';
import { formatAverage, ratingValues } from '@/lib/reviews';
import { format, plural, t } from '@/strings';
import { useTheme, type IconSize } from '@/theme';

import { Icon } from './Icon';
import { PressableScale } from './PressableScale';
import { Text } from './Text';

export interface RatingInputProps {
  /** The chosen rating, 1 to 5; `null` before the person chose. */
  value: number | null;
  onChange: (value: number) => void;
  /** Accessible name of the group (« Ta note »). */
  accessibilityLabel?: string;
}

/**
 * The rating of a review: five paws, a radio group. Each value is its own radio, announced « 4 sur
 * 5 »; the chosen one and those before it are filled (« 4 sur 5 » fills four paws). A filled paw
 * differs from an empty one by its shape, not only by its colour, and each radio is a target of at
 * least `touchTarget`.
 */
export function RatingInput({
  value,
  onChange,
  accessibilityLabel = t.review.ratingLabel,
}: RatingInputProps) {
  const { spacing, touchTarget } = useTheme();
  return (
    <View
      accessibilityRole="radiogroup"
      accessibilityLabel={accessibilityLabel}
      style={{ flexDirection: 'row', gap: spacing.xs }}
    >
      {ratingValues.map((rating) => {
        const filled = value !== null && rating <= value;
        const selected = value === rating;
        return (
          <PressableScale
            key={rating}
            accessibilityRole="radio"
            accessibilityLabel={format(t.review.ratingOption, { value: rating })}
            accessibilityState={{ selected, checked: selected }}
            onPress={() => {
              haptics.selection();
              onChange(rating);
            }}
            style={{
              minWidth: touchTarget,
              minHeight: touchTarget,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Icon
              name={filled ? 'pawFilled' : 'paw'}
              size="xl"
              color={filled ? 'primary' : 'textMuted'}
            />
          </PressableScale>
        );
      })}
    </View>
  );
}

export interface RatingPawsProps {
  value: number;
  size?: IconSize;
}

/** A rating shown, not editable: « Note : 4 sur 5 » for a screen reader, the paws for the eyes. */
export function RatingPaws({ value, size = 'sm' }: RatingPawsProps) {
  const { spacing } = useTheme();
  return (
    <View
      accessible
      accessibilityLabel={format(t.review.ratingA11y, { value })}
      style={{ flexDirection: 'row', gap: spacing.xs / 2 }}
    >
      {ratingValues.map((rating) => (
        <Icon
          key={rating}
          name={rating <= value ? 'pawFilled' : 'paw'}
          size={size}
          color={rating <= value ? 'primary' : 'textMuted'}
        />
      ))}
    </View>
  );
}

export interface RatingSummaryProps {
  summary: ReviewSummary;
}

/** « 4,5 · 12 avis » with a filled paw: the average and the count of a person's reviews. */
export function RatingSummary({ summary }: RatingSummaryProps) {
  const { spacing } = useTheme();
  if (summary.count === 0 || summary.average === null) return null;
  const average = formatAverage(summary.average);
  return (
    <View
      accessible
      accessibilityLabel={format(t.review.summaryA11y, { count: summary.count, average })}
      style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.xs }}
    >
      <Icon name="pawFilled" size="sm" color="primary" />
      <Text variant="label">{average}</Text>
      <Text variant="caption" color="textMuted">
        {plural(t.review.count, summary.count)}
      </Text>
    </View>
  );
}
