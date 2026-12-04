import { Image, type ImageProps } from 'expo-image';

import { useTheme } from '@/theme';

import { useReduceMotion } from './Skeleton';

/** Duration of the fade from the neutral background to the photo. */
export const IMAGE_FADE_MS = 150;

export interface RemoteImageProps extends Pick<
  ImageProps,
  | 'accessible'
  | 'accessibilityRole'
  | 'accessibilityLabel'
  | 'accessibilityIgnoresInvertColors'
  | 'testID'
  | 'style'
  | 'priority'
  | 'onError'
  | 'onLoad'
> {
  /** Absolute URI (`photoUri(...)`): a photo of the API, or a file picked on the device. Nothing is drawn without one. */
  uri: string | undefined;
  /** How the photo fills its box (`resizeMode` of React Native's `Image`): `cover` by default. */
  fit?: 'cover' | 'contain';
  /**
   * A stable identity of what the box shows (a photo id) for rows that are reused: when it changes
   * the previous photo is cleared before the new one loads.
   */
  recyclingKey?: string;
  /**
   * What to show until the photo is there: `{ thumbhash }` (the `placeholder` of a `PhotoSource`,
   * see `src/api/photo.ts`), a blurhash, or an image source. It fills the box the way the photo
   * does (`placeholderContentFit` follows `fit`).
   */
  placeholder?: ImageProps['placeholder'];
}

/**
 * The one component every photo of the API goes through (`expo-image`): decoded images kept in
 * memory and on disk (`memory-disk`: a photo never changes under the same name, so it is
 * downloaded once), a short fade from a neutral themed background (no fade with « Réduire les
 * animations », and none when the photo is already in memory), `placeholder` and `recyclingKey`
 * for lists. Sizes, shapes and accessibility are the caller's, as with React Native's `Image`.
 */
export function RemoteImage({
  uri,
  fit = 'cover',
  recyclingKey,
  placeholder,
  style,
  ...props
}: RemoteImageProps) {
  const { colors } = useTheme();
  const reduceMotion = useReduceMotion();
  return (
    <Image
      {...props}
      source={uri ? { uri } : null}
      contentFit={fit}
      cachePolicy="memory-disk"
      recyclingKey={recyclingKey}
      placeholder={placeholder}
      placeholderContentFit={fit}
      // `null` until the system has answered: nothing moves before the setting is known.
      transition={{
        duration: reduceMotion === false ? IMAGE_FADE_MS : 0,
        effect: 'cross-dissolve',
        skipOnCacheHit: 'memory',
      }}
      style={[{ backgroundColor: colors.surfaceMuted }, style]}
    />
  );
}
