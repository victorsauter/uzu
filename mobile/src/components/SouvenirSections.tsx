import { View } from 'react-native';

import { flattenPages } from '@/api/friends';
import { gridPhotoSource } from '@/api/photo';
import { useGallery, useSouvenirs, type SouvenirOwner } from '@/api/souvenirs';
import { useGuardedRouter } from '@/lib/navigation';
import { t } from '@/strings';
import { useTheme } from '@/theme';

import { Button } from './Button';
import { isDefinitiveError } from './ErrorState';
import { PressableScale } from './PressableScale';
import { RemoteImage } from './RemoteImage';
import { SectionHeader } from './SectionHeader';
import { SkeletonList } from './Skeleton';
import { SouvenirCard } from './SouvenirCard';
import { Text } from './Text';

const GALLERY_COLUMNS = 3;

export interface SouvenirsSectionProps {
  /** Whose souvenirs: a person's, or those that tag a dog. */
  owner: SouvenirOwner;
  /**
   * « + Souvenir »: given where the person may publish (my profile, my dog's page). It is the
   * action of the section's title (a `TextLink`, charter 4.9), not a button in the content.
   */
  onAdd?: () => void;
  /** What an empty list says. */
  emptyMessage: string;
}

/**
 * « Souvenirs » of a profile or of a dog page: the cards, newest first, more on demand. A list that
 * the API refuses for good (a person or a dog that is gone or hidden) leaves no trace; a failure
 * that may pass (network) offers « Réessayer ».
 */
export function SouvenirsSection({ owner, onAdd, emptyMessage }: SouvenirsSectionProps) {
  const { spacing } = useTheme();
  const router = useGuardedRouter();
  const souvenirs = useSouvenirs(owner);
  const items = flattenPages(souvenirs.data);

  if (souvenirs.isError && isDefinitiveError(souvenirs.error)) return null;
  return (
    <View>
      <SectionHeader
        first
        title={t.souvenir.sectionTitle}
        action={
          onAdd
            ? { label: t.souvenir.add, accessibilityLabel: t.souvenir.addA11y, onPress: onAdd }
            : undefined
        }
      />
      {items.length > 0 ? (
        <View style={{ gap: spacing.md }}>
          {items.map((souvenir) => (
            <SouvenirCard
              key={souvenir.id}
              souvenir={souvenir}
              onOpen={() =>
                router.push({ pathname: '/souvenirs/[id]', params: { id: souvenir.id } })
              }
            />
          ))}
          {souvenirs.hasNextPage ? (
            <Button
              label={t.souvenir.loadMore}
              variant="tonal"
              loading={souvenirs.isFetchingNextPage}
              onPress={() => souvenirs.fetchNextPage()}
            />
          ) : null}
        </View>
      ) : souvenirs.isPending ? (
        <SkeletonList shape="card" count={1} testID="souvenirs-skeleton" />
      ) : souvenirs.isError ? (
        <View style={{ gap: spacing.sm }}>
          <Text color="danger" accessibilityLiveRegion="polite">
            {t.souvenir.loadFailed}
          </Text>
          <Button label={t.common.retry} variant="tonal" onPress={() => souvenirs.refetch()} />
        </View>
      ) : (
        <Text color="textMuted">{emptyMessage}</Text>
      )}
    </View>
  );
}

export interface GallerySectionProps {
  owner: SouvenirOwner;
}

/**
 * « Photos »: the gallery of a person or of a dog, derived from their visible souvenirs. A
 * thumbnail opens the souvenir it belongs to. Absent while empty, and when the list is refused.
 */
export function GallerySection({ owner }: GallerySectionProps) {
  const { colors, radii, spacing } = useTheme();
  const router = useGuardedRouter();
  const gallery = useGallery(owner);
  const items = flattenPages(gallery.data);
  const gap = spacing.xs;

  if (gallery.isPending || gallery.isError || items.length === 0) return null;
  return (
    <View>
      <SectionHeader first title={t.souvenir.galleryTitle} />
      <View
        accessibilityLabel={t.souvenir.galleryTitle}
        style={{ flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: -gap / 2 }}
      >
        {items.map(({ photo, souvenirId }) => (
          <View key={photo.id} style={{ width: `${100 / GALLERY_COLUMNS}%`, padding: gap / 2 }}>
            <PressableScale
              accessibilityRole="button"
              accessibilityLabel={t.souvenir.openPhoto}
              onPress={() =>
                router.push({ pathname: '/souvenirs/[id]', params: { id: souvenirId } })
              }
              style={{
                aspectRatio: 1,
                borderRadius: radii.sm,
                overflow: 'hidden',
                backgroundColor: colors.surfaceMuted,
              }}
            >
              <RemoteImage
                {...gridPhotoSource(photo)}
                testID="gallery-thumbnail"
                recyclingKey={photo.id}
                accessibilityIgnoresInvertColors
                // Decorative: the parent carries the accessible name.
                accessible={false}
                style={{ width: '100%', height: '100%' }}
              />
            </PressableScale>
          </View>
        ))}
      </View>
      {gallery.hasNextPage ? (
        <View style={{ marginTop: spacing.md }}>
          <Button
            label={t.souvenir.loadMorePhotos}
            variant="tonal"
            loading={gallery.isFetchingNextPage}
            onPress={() => gallery.fetchNextPage()}
          />
        </View>
      ) : null}
    </View>
  );
}
