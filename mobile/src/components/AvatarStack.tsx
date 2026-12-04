import { Pressable, View } from 'react-native';

import type { UserSummary } from '@/api/types';
import {
  avatarInitials,
  avatarSizes,
  avatarStack,
  touchTarget,
  useTheme,
  type AvatarSize,
  type ColorTokens,
} from '@/theme';

import { Avatar } from './Avatar';
import { Text } from './Text';

const MAX_VISIBLE = 3;

export interface AvatarStackProps {
  users: UserSummary[];
  /** A name of `avatarSizes` for each picture, ring excluded (charter 4.11): `xs` 24 by default. */
  size?: AvatarSize;
  /** Pictures shown before the « +N » bubble. */
  max?: number;
  /**
   * Colour of the ring that cuts each picture from its neighbour: the surface the stack sits on,
   * `surface` (a card) by default; `background` when it sits on the screen itself.
   */
  ringColor?: keyof ColorTokens;
  /** Read by screen readers for the whole stack (its pictures are then hidden from them). */
  accessibilityLabel: string;
  accessibilityHint?: string;
  /** Makes the stack a button. */
  onPress?: () => void;
  testID?: string;
}

/**
 * Overlapping pictures of people, the first one underneath: at most `max`, then a
 * « +N » bubble for the rest. It reads as one element, with the label given.
 */
export function AvatarStack({
  users,
  size = 'xs',
  max = MAX_VISIBLE,
  ringColor = 'surface',
  accessibilityLabel,
  accessibilityHint,
  onPress,
  testID,
}: AvatarStackProps) {
  const { colors, radii } = useTheme();
  const diameter = avatarSizes[size];
  const visible = users.slice(0, max);
  const hidden = users.length - visible.length;
  const overlap = Math.round(diameter * avatarStack.overlap);
  const outer = diameter + avatarStack.ring * 2;
  const ring = {
    padding: avatarStack.ring,
    borderRadius: radii.pill,
    backgroundColor: colors[ringColor],
  };

  const content = (
    <View testID={testID} style={{ flexDirection: 'row', alignItems: 'center' }}>
      {visible.map((user, index) => (
        <View key={user.id} style={[ring, index > 0 && { marginLeft: -overlap }]}>
          <Avatar name={user.displayName} photo={user} size={size} decorative />
        </View>
      ))}
      {hidden > 0 ? (
        <View style={[ring, { marginLeft: -overlap }]}>
          <View
            testID="avatar-stack-more"
            style={{
              width: diameter,
              height: diameter,
              borderRadius: radii.pill,
              backgroundColor: colors.surfaceMuted,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Text
              allowFontScaling={false}
              style={{ color: colors.text, ...avatarInitials[size], includeFontPadding: false }}
            >
              {`+${hidden}`}
            </Text>
          </View>
        </View>
      ) : null}
    </View>
  );

  return (
    <Pressable
      accessible
      accessibilityRole={onPress ? 'button' : 'image'}
      accessibilityLabel={accessibilityLabel}
      accessibilityHint={onPress ? accessibilityHint : undefined}
      disabled={!onPress}
      onPress={onPress}
      // A stack that opens something has a touch target of the platform's minimum, centred on the pictures.
      style={{
        minHeight: onPress ? Math.max(outer, touchTarget) : outer,
        justifyContent: 'center',
      }}
    >
      {content}
    </Pressable>
  );
}
