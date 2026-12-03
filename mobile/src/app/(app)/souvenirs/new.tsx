import { Stack, useLocalSearchParams } from 'expo-router';
import { useRef, useState } from 'react';
import { ActivityIndicator, Image, Pressable, View } from 'react-native';

import { useCare } from '@/api/care';
import { useMyDogs } from '@/api/dogs';
import { errorMessage } from '@/api/errors';
import type { SouvenirAudience } from '@/api/enums';
import type { PickedPhoto } from '@/api/photoUpload';
import { useDeleteDraftPhoto, useDraftPhotoCleanup, useUploadDraftPhoto } from '@/api/photos';
import { SOUVENIR_MAX_PHOTOS, SOUVENIR_TEXT_MAX, useCreateSouvenir } from '@/api/souvenirs';
import { useMyWalks } from '@/api/walks';
import { useSession } from '@/auth';
import {
  AudiencePicker,
  Banner,
  Button,
  Card,
  DogTagPicker,
  Icon,
  ListItem,
  Screen,
  SwitchRow,
  Text,
  TextField,
} from '@/components';
import { journalRights } from '@/lib/care';
import { formatWalkStart } from '@/lib/dates';
import { useFocusedRouter } from '@/lib/hooks';
import { pickPhotos } from '@/lib/photoPicker';
import { attendedWalks, draftPhotoIds, publishBlocker, type PhotoDraft } from '@/lib/souvenirs';
import { format, t } from '@/strings';
import { useTheme } from '@/theme';

/** The most recent walks offered for linking: older ones are rarely the subject of a new souvenir. */
const WALK_CHOICES = 10;
const GRID_COLUMNS = 3;

/**
 * « Nouveau souvenir »: 1 to 6 photos (each uploaded as a draft as soon as it is chosen, with its
 * progress, and removable before publishing), a text, the dogs on the photos, a walk I attended,
 * the audience (« Tous les membres » by default) and « Afficher dans le fil ». « Publier » stays
 * inactive until there is at least one photo and every upload has finished. The `walkId` and
 * `dogId` parameters preselect the walk or the dog the person came from. The `careId` parameter
 * makes it an entry of the care journal (« Nouvelle de garde »): the care's dogs I may tag are
 * preselected, the walk choice is left out (a souvenir has a walk or a care, never both), and
 * publishing goes back to the care.
 */
export default function NewSouvenirScreen() {
  const {
    walkId: walkParam,
    dogId: dogParam,
    careId: careParam,
  } = useLocalSearchParams<{
    walkId?: string;
    dogId?: string;
    careId?: string;
  }>();
  const { user } = useSession();
  const { colors, spacing } = useTheme();
  const router = useFocusedRouter();
  const create = useCreateSouvenir();
  const myDogs = useMyDogs();
  const organized = useMyWalks('Organizer', 'Past');
  const joined = useMyWalks('Participant', 'Past');
  const care = useCare(careParam ?? '', !!careParam);

  const [drafts, setDrafts] = useState<PhotoDraft[]>([]);
  const [pickError, setPickError] = useState<string | null>(null);
  const [text, setText] = useState('');
  // `null` until the person chooses: then the dogs the screen came with (the care's dogs I may tag).
  const [chosenDogIds, setDogIds] = useState<string[] | null>(dogParam ? [dogParam] : null);
  const [walkId, setWalkId] = useState<string | null>(careParam ? null : (walkParam ?? null));
  const [audience, setAudience] = useState<SouvenirAudience>('Members');
  const [showInFeed, setShowInFeed] = useState(true);
  const [formError, setFormError] = useState<string | null>(null);

  const upload = useUploadDraftPhoto();
  const deleteDraft = useDeleteDraftPhoto();
  // The drafts still unused when the composer is left are deleted, so they do not count toward the cap.
  const cleanup = useDraftPhotoCleanup();
  const nextId = useRef(0);
  // Photos removed while their upload was still under way: the draft they became is deleted when it arrives.
  const removed = useRef(new Set<string>());

  const patch = (localId: string, changes: Partial<PhotoDraft>) =>
    setDrafts((current) =>
      current.map((draft) => (draft.localId === localId ? { ...draft, ...changes } : draft)),
    );

  async function uploadDraft(localId: string, picked: PickedPhoto) {
    patch(localId, { status: 'uploading', error: undefined });
    try {
      const photo = await upload.mutateAsync(picked);
      if (removed.current.has(localId)) deleteDraft.mutate(photo.id);
      else {
        cleanup.track(photo.id);
        patch(localId, { status: 'done', photo });
      }
    } catch (error) {
      if (!removed.current.has(localId)) {
        patch(localId, { status: 'failed', error: errorMessage(error) });
      }
    }
  }

  async function addPhotos() {
    setPickError(null);
    let picked: PickedPhoto[];
    try {
      picked = await pickPhotos(SOUVENIR_MAX_PHOTOS - drafts.length);
    } catch {
      setPickError(t.souvenir.pickFailed);
      return;
    }
    const added = picked.map<PhotoDraft>((photo) => ({
      localId: `draft-${nextId.current++}`,
      picked: photo,
      status: 'uploading',
    }));
    if (added.length === 0) return;
    setDrafts((current) => [...current, ...added].slice(0, SOUVENIR_MAX_PHOTOS));
    // One after the other: the API processes one image at a time, and the order stays the chosen one.
    for (const draft of added) await uploadDraft(draft.localId, draft.picked);
  }

  function removeDraft(draft: PhotoDraft) {
    if (draft.status === 'uploading') removed.current.add(draft.localId);
    if (draft.photo) {
      deleteDraft.mutate(draft.photo.id);
      cleanup.forget(draft.photo.id);
    }
    setDrafts((current) => current.filter((item) => item.localId !== draft.localId));
  }

  // A care journal entry tags the care's dogs I may tag; while the care loads (or if it cannot be read), my dogs.
  const careDogs =
    careParam && care.data
      ? journalRights(care.data, user?.id, myDogs.data ?? []).taggableDogs
      : null;
  const taggableDogs = careDogs ?? myDogs.data ?? [];
  const dogIds = chosenDogIds ?? careDogs?.map((dog) => dog.id) ?? [];
  const careLoading = !!careParam && care.isPending;
  const blocker = careLoading ? t.careJournal.careLoading : publishBlocker(drafts);
  const uploaded = drafts.filter((draft) => draft.status === 'done').length;
  const uploading = drafts.some((draft) => draft.status === 'uploading');

  async function publish() {
    if (blocker) return;
    setFormError(null);
    // The drafts belong to the souvenir from here on: leaving the screen must not delete them.
    cleanup.hold();
    try {
      const souvenir = await create.mutateAsync({
        text: text.trim(),
        photoIds: draftPhotoIds(drafts),
        dogIds,
        walkId: careParam ? undefined : (walkId ?? undefined),
        careId: careParam || undefined,
        audience,
        showInFeed,
      });
      if (careParam) router.back();
      else router.replace({ pathname: '/souvenirs/[id]', params: { id: souvenir.id } });
    } catch (error) {
      cleanup.release();
      setFormError(errorMessage(error));
    }
  }

  const walks = attendedWalks(organized.data, joined.data).slice(0, WALK_CHOICES);
  const walksLoading = organized.isPending || joined.isPending;
  const walksFailed = organized.isError || joined.isError;
  const room = SOUVENIR_MAX_PHOTOS - drafts.length;

  return (
    <Screen edges={['left', 'right', 'bottom']}>
      <Stack.Screen
        options={{ title: careParam ? t.careJournal.composerTitle : t.souvenir.newTitle }}
      />
      {careParam ? <Banner tone="info" message={t.careJournal.composerNote} /> : null}
      {careParam && care.isError ? (
        <Text color="danger" accessibilityLiveRegion="polite">
          {t.careJournal.careFailed}
        </Text>
      ) : null}

      <View style={{ gap: spacing.sm }}>
        <Text variant="heading">{t.souvenir.photosTitle}</Text>
        <Text color="textMuted">{format(t.souvenir.photosHint, { max: SOUVENIR_MAX_PHOTOS })}</Text>
        <Text variant="caption" color="textMuted">
          {t.souvenir.photosPeopleNotice}
        </Text>
        {drafts.length > 0 ? (
          <DraftGrid drafts={drafts} onRemove={removeDraft} onRetry={uploadDraft} />
        ) : null}
        {uploading ? (
          <Text
            variant="caption"
            color="textMuted"
            accessibilityRole="progressbar"
            accessibilityLiveRegion="polite"
          >
            {format(t.souvenir.photoUploadingCount, { done: uploaded, total: drafts.length })}
          </Text>
        ) : null}
        {room > 0 ? (
          <Button
            label={drafts.length === 0 ? t.souvenir.addPhotos : t.souvenir.addMorePhotos}
            variant="secondary"
            onPress={() => void addPhotos()}
          />
        ) : (
          <Text variant="caption" color="textMuted">
            {format(t.souvenir.photosFull, { max: SOUVENIR_MAX_PHOTOS })}
          </Text>
        )}
        {pickError ? (
          <Text variant="caption" color="danger" accessibilityLiveRegion="polite">
            {pickError}
          </Text>
        ) : null}
      </View>

      <TextField
        label={t.souvenir.textLabel}
        hint={t.souvenir.textHint}
        placeholder={t.souvenir.textPlaceholder}
        value={text}
        onChangeText={setText}
        maxLength={SOUVENIR_TEXT_MAX}
        multiline
      />

      <View style={{ gap: spacing.sm }}>
        <Text variant="heading">{t.souvenir.dogsTitle}</Text>
        <Text color="textMuted">{t.souvenir.dogsHint}</Text>
        <DogTagPicker dogs={taggableDogs} value={dogIds} onChange={setDogIds} />
      </View>

      {careParam ? null : (
        <View style={{ gap: spacing.sm }}>
          <Text variant="heading">{t.souvenir.walkTitle}</Text>
          <Text color="textMuted">{t.souvenir.walkHint}</Text>
          {walksLoading ? (
            <Text color="textMuted">{t.souvenir.walkLoading}</Text>
          ) : walksFailed ? (
            <Text color="danger" accessibilityLiveRegion="polite">
              {t.souvenir.walkFailed}
            </Text>
          ) : walks.length === 0 ? (
            <Text color="textMuted">{t.souvenir.walkNoneYet}</Text>
          ) : (
            <Card style={{ padding: 0, overflow: 'hidden', gap: 0 }}>
              {walks.map((walk, index) => {
                const selected = walk.id === walkId;
                return (
                  <View
                    key={walk.id}
                    style={
                      index > 0 ? { borderTopWidth: 1, borderTopColor: colors.border } : undefined
                    }
                  >
                    <ListItem
                      title={walk.title}
                      subtitle={formatWalkStart(walk.startsAt)}
                      accessibilityLabel={`${walk.title}, ${formatWalkStart(walk.startsAt)}`}
                      role="radio"
                      selected={selected}
                      right={selected ? <Icon name="check" size={18} color="primary" /> : undefined}
                      onPress={() => setWalkId(selected ? null : walk.id)}
                    />
                  </View>
                );
              })}
            </Card>
          )}
          {walkId ? (
            <Button
              label={t.souvenir.walkNone}
              variant="secondary"
              onPress={() => setWalkId(null)}
            />
          ) : null}
        </View>
      )}

      <View style={{ gap: spacing.sm }}>
        <Text variant="heading">{t.souvenir.audienceTitle}</Text>
        <AudiencePicker value={audience} onChange={setAudience} />
        <SwitchRow
          label={t.souvenir.showInFeed}
          description={t.souvenir.showInFeedHint}
          value={showInFeed}
          onValueChange={setShowInFeed}
        />
      </View>

      {formError ? (
        <Text color="danger" accessibilityLiveRegion="polite">
          {formError}
        </Text>
      ) : null}
      <View style={{ gap: spacing.sm }}>
        <Button
          label={t.souvenir.publish}
          disabled={blocker !== null}
          loading={create.isPending}
          onPress={() => void publish()}
        />
        {blocker ? (
          <Text variant="caption" color="textMuted" align="center">
            {blocker}
          </Text>
        ) : null}
      </View>
    </Screen>
  );
}

interface DraftGridProps {
  drafts: readonly PhotoDraft[];
  onRemove: (draft: PhotoDraft) => void;
  onRetry: (localId: string, picked: PickedPhoto) => void;
}

/** The chosen photos as small squares: upload in progress, failure with « Réessayer », and a button to remove each. */
function DraftGrid({ drafts, onRemove, onRetry }: DraftGridProps) {
  const { colors, radii, spacing } = useTheme();
  const gap = spacing.xs;
  return (
    <View
      accessibilityLabel={t.souvenir.photosTitle}
      style={{ flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: -gap / 2 }}
    >
      {drafts.map((draft, index) => {
        const position = index + 1;
        return (
          <View key={draft.localId} style={{ width: `${100 / GRID_COLUMNS}%`, padding: gap / 2 }}>
            <View
              accessible
              accessibilityLabel={format(t.souvenir.photoPreviewA11y, {
                index: position,
                total: drafts.length,
              })}
              style={{
                aspectRatio: 1,
                borderRadius: radii.sm,
                overflow: 'hidden',
                borderWidth: draft.status === 'failed' ? 2 : 0,
                borderColor: colors.danger,
                backgroundColor: colors.surfaceMuted,
              }}
            >
              <Image
                source={{ uri: draft.picked.uri }}
                resizeMode="cover"
                accessibilityIgnoresInvertColors
                // Decorative: the parent carries the accessible name.
                accessible={false}
                style={{ width: '100%', height: '100%' }}
              />
              {draft.status === 'uploading' ? (
                <View
                  accessibilityLabel={t.souvenir.photoUploading}
                  style={{
                    ...fill,
                    alignItems: 'center',
                    justifyContent: 'center',
                    backgroundColor: colors.materialFallback,
                  }}
                >
                  <ActivityIndicator color={colors.primary} />
                </View>
              ) : null}
              {draft.status === 'failed' ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`${t.souvenir.photoFailed} ${t.souvenir.photoRetry}`}
                  onPress={() => onRetry(draft.localId, draft.picked)}
                  style={{
                    ...fill,
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: spacing.xs,
                    padding: spacing.xs,
                    backgroundColor: colors.dangerSoft,
                  }}
                >
                  <Icon name="refresh" size={20} color="danger" />
                  <Text variant="caption" color="danger" align="center">
                    {t.souvenir.photoRetry}
                  </Text>
                </Pressable>
              ) : null}
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={format(t.souvenir.photoRemoveA11y, { index: position })}
              hitSlop={8}
              onPress={() => onRemove(draft)}
              style={{
                position: 'absolute',
                top: gap / 2 + 4,
                right: gap / 2 + 4,
                width: 28,
                height: 28,
                borderRadius: 14,
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor: colors.surface,
                borderWidth: 1,
                borderColor: colors.border,
              }}
            >
              <Icon name="close" size={14} color="text" />
            </Pressable>
          </View>
        );
      })}
    </View>
  );
}

const fill = { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 } as const;
