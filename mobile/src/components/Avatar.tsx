import { useState } from 'react';
import { View } from 'react-native';

import { avatarSource, type AvatarPhotoFields } from '@/api/photo';
import { LOCALE } from '@/lib/dates';
import { format, t } from '@/strings';
import {
  avatarGlyphs,
  avatarInitials,
  avatarSizes,
  dogTag,
  participantsBlock,
  postCard,
  useTheme,
  type AvatarFaceSize,
  type ColorTokens,
} from '@/theme';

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
  /** A name of `avatarSizes` (charter 3.5): `xs` 24, `sm` 32, `md` 44 (default), `lg` 64, `xl` 96. `tag` (20) is the thumbnail inside a dog tag and the owner badge on a dog's picture: an exception of the charter (`dogTag.thumbnail`). `post` (40) and `postTag` (24) are the author and the dog tag of a post card (`postCard`, mock-up M-Fil). `slot` (34) is a slot of the participants summary (`participantsBlock.slot`, mock-ups « Balade, inscrit »). */
  size?: AvatarFaceSize;
  /**
   * What the picture shows (charter 4.11): a person without a photo gets its initials, a dog
   * gets the paw, always.
   */
  kind?: 'person' | 'dog';
  /** Shown instead of initials while `name` is empty (a place, an organisation, a walk). */
  placeholderIcon?: IconName;
  /**
   * Fill behind the initials or the glyph when there is no photo, sand (`infoSoft`) by default.
   * On a background that is already sand, pass `surface` so the circle shows.
   */
  background?: keyof ColorTokens;
  /**
   * Colour of the initials or the glyph when there is no photo (default: `text` for initials and
   * `info` for the glyph, charter 4.11). A fawn circle (a walk) passes `onPrimary`.
   */
  foreground?: keyof ColorTokens;
  /** The picture sits in a parent that already carries the accessible name: it is skipped by screen readers. */
  decorative?: boolean;
}

export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  const letters = parts.length > 1 ? [parts[0], parts[parts.length - 1]] : parts;
  return letters
    .map((part) => part?.charAt(0) ?? '')
    .join('')
    .toLocaleUpperCase(LOCALE);
}

export function Avatar({
  name,
  photo,
  size = 'md',
  kind = 'person',
  placeholderIcon = 'person',
  background = 'infoSoft',
  foreground,
  decorative = false,
}: AvatarProps) {
  const { colors, dark } = useTheme();
  const diameter =
    size === 'tag'
      ? dogTag.thumbnail
      : size === 'post'
        ? postCard.avatar
        : size === 'postTag'
          ? postCard.tag.thumbnail
          : size === 'slot'
            ? participantsBlock.slot
            : avatarSizes[size];
  const { uri: source, placeholder } = avatarSource(photo);
  // A picture the server cannot serve (file gone, offline) falls back to the initials (a new URI is tried again).
  const [failedUri, setFailedUri] = useState<string | undefined>();
  const uri = source && source !== failedUri ? source : undefined;
  // `flexShrink: 0`: a row of enlarged text must squeeze the text, not the picture.
  const shape = { width: diameter, height: diameter, borderRadius: diameter / 2, flexShrink: 0 };
  const letters = initials(name);
  const label = letters ? format(t.a11y.avatarOf, { name: name.trim() }) : t.a11y.photo;
  // Light: initials in warm black, the glyph in `info`; dark: both in `info` (charter 4.11).
  const lettersColor = foreground ? colors[foreground] : dark ? colors.info : colors.text;

  if (uri) {
    return (
      <RemoteImage
        uri={uri}
        placeholder={placeholder}
        style={shape}
        accessible={!decorative}
        accessibilityRole={decorative ? undefined : 'image'}
        accessibilityLabel={decorative ? undefined : label}
        onError={() => setFailedUri(uri)}
      />
    );
  }
  return (
    <View
      accessible={!decorative}
      accessibilityRole={decorative ? undefined : 'image'}
      accessibilityLabel={decorative ? undefined : label}
      style={[
        shape,
        { backgroundColor: colors[background], alignItems: 'center', justifyContent: 'center' },
      ]}
    >
      {letters && kind === 'person' ? (
        <Text
          // The letters sit in a fixed circle: they follow `size`, not the system text size.
          allowFontScaling={false}
          style={{
            color: lettersColor,
            ...avatarInitials[size],
            includeFontPadding: false,
            textAlignVertical: 'center',
          }}
        >
          {letters}
        </Text>
      ) : (
        <Icon
          name={kind === 'dog' ? 'paw' : placeholderIcon}
          size={avatarGlyphs[size]}
          color={foreground ?? 'info'}
        />
      )}
    </View>
  );
}
