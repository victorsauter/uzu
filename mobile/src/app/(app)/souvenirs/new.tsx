import { useLocalSearchParams } from 'expo-router';
import { useRef, useState } from 'react';
import { View } from 'react-native';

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
  DogTagPicker,
  FieldFrame,
  FormScreen,
  Icon,
  ListGroup,
  ListRow,
  PhotoPicker,
  SectionHeader,
  SwitchRow,
  Text,
  TextField,
  useToast,
} from '@/components';
import { journalRights } from '@/lib/care';
import { formatWalkStart } from '@/lib/dates';
import { useFocusedRouter } from '@/lib/hooks';
import { pickPhotos } from '@/lib/photoPicker';
import { attendedWalks, draftPhotoIds, publishBlocker, type PhotoDraft } from '@/lib/souvenirs';
import { useFormSubmit } from '@/lib/useFormSubmit';
import { format, t } from '@/strings';
import { useTheme } from '@/theme';

/** The most recent walks offered for linking: older ones are rarely the subject of a new souvenir. */
const WALK_CHOICES = 10;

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
  const { spacing } = useTheme();
  const router = useFocusedRouter();
  const create = useCreateSouvenir();
  const toast = useToast();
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

  const { formError, submitting, bridge, handleSubmit } = useFormSubmit({
    // What is missing disables the button (`blocker`), and no field here shows a refusal.
    validate: () => ({}),
    fieldErrors: () => ({}),
    submit: async () => {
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
        toast.show({ message: t.toast.souvenirPublished });
        if (careParam) router.back();
        else router.replace({ pathname: '/souvenirs/[id]', params: { id: souvenir.id } });
      } catch (error) {
        cleanup.release();
        throw error;
      }
    },
  });

  const walks = attendedWalks(organized.data, joined.data).slice(0, WALK_CHOICES);
  const walksLoading = organized.isPending || joined.isPending;
  // Only when they were never read: the walk chosen stays when they cannot be read again.
  const walksFailed = organized.isLoadingError || joined.isLoadingError;
  const section = { gap: spacing.md } as const;

  return (
    <FormScreen
      title={careParam ? t.careJournal.composerTitle : t.souvenir.newTitle}
      onCancel={() => router.back()}
      actionBar={{
        primary: {
          label: t.souvenir.publish,
          disabled: blocker !== null,
          loading: submitting,
          onPress: () => (blocker ? undefined : handleSubmit(undefined)),
        },
        reason: blocker ?? undefined,
        error: formError,
      }}
    >
      {bridge}
      {careParam ? <Banner tone="info" message={t.careJournal.composerNote} /> : null}
      {careParam && care.isLoadingError ? (
        <Text color="danger" accessibilityLiveRegion="polite">
          {t.careJournal.careFailed}
        </Text>
      ) : null}

      <SectionHeader title={t.souvenir.photosTitle} first={!careParam} />
      <View style={section}>
        <View style={{ gap: spacing.xs }}>
          <Text color="textMuted">
            {format(t.souvenir.photosHint, { max: SOUVENIR_MAX_PHOTOS })}
          </Text>
          <Text variant="caption" color="textMuted">
            {t.souvenir.photosPeopleNotice}
          </Text>
        </View>
        <PhotoPicker
          variant="gallery"
          max={SOUVENIR_MAX_PHOTOS}
          tiles={drafts.map((draft) => ({
            key: draft.localId,
            uri: draft.picked.uri,
            status: draft.status,
            onRemove: () => removeDraft(draft),
            onRetry: () => void uploadDraft(draft.localId, draft.picked),
          }))}
          onAdd={() => void addPhotos()}
          error={pickError}
          labels={{
            group: t.souvenir.photosTitle,
            add: t.souvenir.addPhotos,
            addMore: t.souvenir.addMorePhotos,
            full: format(t.souvenir.photosFull, { max: SOUVENIR_MAX_PHOTOS }),
            uploadingCount: (done, total) =>
              format(t.souvenir.photoUploadingCount, { done, total }),
            uploading: t.souvenir.photoUploading,
            failed: t.souvenir.photoFailed,
            retry: t.souvenir.photoRetry,
            remove: (index) => format(t.souvenir.photoRemoveA11y, { index }),
            preview: (index, total) => format(t.souvenir.photoPreviewA11y, { index, total }),
          }}
        />
      </View>

      <SectionHeader title={t.souvenir.sectionSouvenir} />
      <View style={section}>
        <TextField
          label={t.souvenir.textLabel}
          optional
          placeholder={t.souvenir.textPlaceholder}
          value={text}
          onChangeText={setText}
          maxLength={SOUVENIR_TEXT_MAX}
          multiline
        />
        <FieldFrame label={t.souvenir.dogsTitle} optional hint={t.souvenir.dogsHint}>
          <DogTagPicker dogs={taggableDogs} value={dogIds} onChange={setDogIds} />
        </FieldFrame>
        {careParam ? null : (
          <FieldFrame label={t.souvenir.walkTitle} optional hint={t.souvenir.walkHint}>
            {walksLoading ? (
              <Text color="textMuted">{t.souvenir.walkLoading}</Text>
            ) : walksFailed ? (
              <Text color="danger" accessibilityLiveRegion="polite">
                {t.souvenir.walkFailed}
              </Text>
            ) : walks.length === 0 ? (
              <Text color="textMuted">{t.souvenir.walkNoneYet}</Text>
            ) : (
              <ListGroup>
                {walks.map((walk) => {
                  const selected = walk.id === walkId;
                  return (
                    <ListRow
                      key={walk.id}
                      title={walk.title}
                      subtitle={formatWalkStart(walk.startsAt)}
                      accessibilityLabel={`${walk.title}, ${formatWalkStart(walk.startsAt)}`}
                      role="radio"
                      selected={selected}
                      trailing={
                        selected ? <Icon name="check" size="md" color="primary" /> : undefined
                      }
                      onPress={() => setWalkId(selected ? null : walk.id)}
                    />
                  );
                })}
              </ListGroup>
            )}
            {walkId ? (
              <Button label={t.souvenir.walkNone} variant="tonal" onPress={() => setWalkId(null)} />
            ) : null}
          </FieldFrame>
        )}
      </View>

      <SectionHeader title={t.souvenir.audienceTitle} />
      <View style={section}>
        <AudiencePicker value={audience} onChange={setAudience} />
        <SwitchRow
          label={t.souvenir.showInFeed}
          description={t.souvenir.showInFeedHint}
          value={showInFeed}
          onValueChange={setShowInFeed}
        />
      </View>
    </FormScreen>
  );
}
