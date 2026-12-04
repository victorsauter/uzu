import { useState } from 'react';
import { View } from 'react-native';

import { avatarSource, type AvatarPhotoFields } from '@/api/photo';
import { format, t } from '@/strings';
import { useTheme, type ColorTokens } from '@/theme';

import { Icon, type IconName } from './Icon';
import { RemoteImage } from './RemoteImage';
import { Text } from './Text';

export interface AvatarProps {
  /** Person or dog name: used for the initials and the accessibility label. */
  name: string;
  /**
   * The member, dog, organisation or place as the API returned it (or any object with its
   * `photoUrl`, `photoThumbnailUrl` and `photoPlaceholder`): the 256 px variant is requested when
   * there is one, with its blurred preview, else the original. `photoUrl` can also be an
   * absolute or local URI (a photo just picked on the device).
   */
  photo?: AvatarPhotoFields | null;
  size?: number;
  /** Shown instead of initials while `name` is empty (e.g. a dog not named yet). */
  placeholderIcon?: IconName;
  /**
   * Fill behind the initials when there is no photo, `primarySoft` by default.
   * On a background already tinted `primarySoft`, pass `surface` so the circle shows.
   */
  background?: keyof ColorTokens;
  /** The picture sits in a parent that already carries the accessible name: it is skipped by screen readers. */
  decorative?: boolean;
}

export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  const letters = parts.length > 1 ? [parts[0], parts[parts.length - 1]] : parts;
  return letters
    .map((part) => part?.charAt(0) ?? '')
    .join('')
    .toLocaleUpperCase('fr-FR');
}

export function Avatar({
  name,
  photo,
  size = 48,
  placeholderIcon = 'person',
  background = 'primarySoft',
  decorative = false,
}: AvatarProps) {
  const { colors } = useTheme();
  const { uri: source, placeholder } = avatarSource(photo);
  // A picture the server cannot serve (file gone, offline) falls back to the initials (a new URI is tried again).
  const [failedUri, setFailedUri] = useState<string | undefined>();
  const uri = source && source !== failedUri ? source : undefined;
  // `flexShrink: 0`: a row of enlarged text must squeeze the text, not the picture.
  const shape = { width: size, height: size, borderRadius: size / 2, flexShrink: 0 };
  const letters = initials(name);
  const label = letters ? format(t.a11y.avatarOf, { name: name.trim() }) : t.a11y.photo;
  // A line height proportional to the font size: the `body` variant's fixed
  // line height (22) is smaller than the scaled font and clips the letters.
  const fontSize = Math.round(size * 0.4);

  if (uri) {
    return (
      <RemoteImage
        uri={uri}
        placeholder={placeholder}
        style={shape}
        accessible={decorative ? false : undefined}
        accessibilityRole={decorative ? undefined : 'image'}
        accessibilityLabel={decorative ? undefined : label}
        onError={() => setFailedUri(uri)}
      />
    );
  }
  return (
    <View
      accessible={decorative ? false : undefined}
      accessibilityRole={decorative ? undefined : 'image'}
      accessibilityLabel={decorative ? undefined : label}
      style={[
        shape,
        { backgroundColor: colors[background], alignItems: 'center', justifyContent: 'center' },
      ]}
    >
      {letters ? (
        <Text
          // The letters sit in a fixed circle: they follow `size`, not the system text size.
          allowFontScaling={false}
          style={{
            color: colors.primary,
            fontSize,
            lineHeight: Math.round(fontSize * 1.25),
            fontWeight: '700',
            includeFontPadding: false,
            textAlignVertical: 'center',
          }}
        >
          {letters}
        </Text>
      ) : (
        <Icon name={placeholderIcon} size={Math.round(size * 0.45)} color="primary" />
      )}
    </View>
  );
}
