import { Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Alert, View } from 'react-native';

import { useMyDogs } from '@/api/dogs';
import { errorMessage } from '@/api/errors';
import type { SouvenirAudience } from '@/api/enums';
import {
  SOUVENIR_TEXT_MAX,
  commentsOldestFirst,
  useCreateComment,
  useDeleteComment,
  useDeleteSouvenir,
  useSouvenir,
  useSouvenirComments,
  useSouvenirPaws,
  useUntagDog,
  useUpdateSouvenir,
} from '@/api/souvenirs';
import type { Comment, Souvenir } from '@/api/types';
import { useSession } from '@/auth';
import {
  ActionBar,
  ActionMenu,
  AudiencePicker,
  Avatar,
  Banner,
  Button,
  Card,
  CommentComposer,
  CommentRow,
  ErrorState,
  InlineLoading,
  isNotFoundError,
  ListGroup,
  ListRow,
  Screen,
  SectionHeader,
  SkeletonList,
  SouvenirCard,
  SwitchRow,
  Text,
  TextField,
  useRefreshControl,
  type ActionMenuAction,
  type ScreenProps,
} from '@/components';
import { isDogOwner } from '@/lib/dogMembers';
import { useFocusedRouter, usePullToRefresh } from '@/lib/hooks';
import { useGuardedRouter } from '@/lib/navigation';
import { reportHref } from '@/lib/report';
import { format, plural, t } from '@/strings';
import { useTheme } from '@/theme';

/**
 * A souvenir in full, on the detail template: the card (`SouvenirCard`, as it is), then the dogs
 * that may be untagged, the people who put a paw and the comments, with the comment composer docked
 * at the bottom as in a thread (« Publier » is the one primary button). The author's tools (edit
 * the text, the audience and « Afficher dans le fil », delete) and « Signaler » are in the « … »
 * menu; while the author edits, the edit form takes the place of the whole detail and the docked
 * bar is « Enregistrer » (primary) and « Annuler » instead of the composer. The refusal of an action
 * is a banner at the top. A souvenir that was deleted, removed or is hidden from me (404) says it
 * is no longer available.
 */
export default function SouvenirScreen() {
  const { id, edit } = useLocalSearchParams<{ id: string; edit?: string }>();
  const souvenir = useSouvenir(id);
  const comments = useSouvenirComments(id);
  const pull = usePullToRefresh(() => Promise.all([souvenir.refetch(), comments.refetch()]));
  const refreshControl = useRefreshControl(pull.refreshing, pull.onRefresh);

  if (souvenir.isPending) {
    return (
      <Screen scroll={false}>
        <SkeletonList shape="detail" count={1} testID="souvenir-skeleton" />
      </Screen>
    );
  }
  if (souvenir.isError) {
    return (
      <Screen scroll={false}>
        <Stack.Screen options={{ title: t.souvenir.detailTitle }} />
        <ErrorState
          error={souvenir.error}
          notFoundTitle={t.souvenir.unavailableTitle}
          message={isNotFoundError(souvenir.error) ? t.souvenir.unavailableMessage : undefined}
          onRetry={() => souvenir.refetch()}
        />
      </Screen>
    );
  }
  return (
    <SouvenirContent
      souvenir={souvenir.data}
      // « Modifier le souvenir » of the feed card opens the souvenir in edit mode (the author only).
      editOnOpen={edit === '1'}
      refreshControl={refreshControl}
    />
  );
}

interface EditChanges {
  text: string;
  audience: SouvenirAudience;
  showInFeed: boolean;
}

function SouvenirContent({
  souvenir,
  editOnOpen,
  refreshControl,
}: {
  souvenir: Souvenir;
  /** Open on the edit form (ignored when I am not the author). */
  editOnOpen: boolean;
  refreshControl: ScreenProps['refreshControl'];
}) {
  const { spacing } = useTheme();
  const router = useGuardedRouter();
  const focusedRouter = useFocusedRouter();
  const { user } = useSession();
  const myDogs = useMyDogs();
  const update = useUpdateSouvenir(souvenir.id);
  const remove = useDeleteSouvenir(souvenir.id);
  const untag = useUntagDog(souvenir.id);
  const create = useCreateComment(souvenir.id);
  const [editing, setEditing] = useState(editOnOpen && user?.id === souvenir.author.id);
  // The fields of the edit form, read from the souvenir when the author starts editing.
  const [draft, setDraft] = useState<EditChanges>({
    text: souvenir.text,
    audience: souvenir.audience,
    showInFeed: souvenir.showInFeed,
  });
  const [actionError, setActionError] = useState<string | null>(null);
  const [composeError, setComposeError] = useState<string | null>(null);

  const mine = user?.id === souvenir.author.id;
  // I may remove the tag of a dog I own, or any tag on my own souvenir.
  const myOwnedDogIds = new Set(
    (myDogs.data ?? []).filter((dog) => isDogOwner(dog, user?.id)).map((dog) => dog.id),
  );
  const untaggable = souvenir.dogs.filter((dog) => mine || myOwnedDogIds.has(dog.id));

  function confirmDelete() {
    setActionError(null);
    Alert.alert(t.souvenir.deleteConfirmTitle, t.souvenir.deleteConfirmMessage, [
      { text: t.common.cancel, style: 'cancel' },
      {
        text: t.common.delete,
        style: 'destructive',
        onPress: () =>
          remove.mutate(undefined, {
            onSuccess: () => focusedRouter.back(),
            onError: (error) => setActionError(errorMessage(error)),
          }),
      },
    ]);
  }

  function confirmUntag(dogId: string, name: string) {
    setActionError(null);
    Alert.alert(format(t.souvenir.untagConfirmTitle, { name }), t.souvenir.untagConfirmMessage, [
      { text: t.common.cancel, style: 'cancel' },
      {
        text: t.souvenir.untag,
        style: 'destructive',
        onPress: () =>
          untag.mutate(dogId, { onError: (error) => setActionError(errorMessage(error)) }),
      },
    ]);
  }

  function startEditing() {
    setActionError(null);
    update.reset();
    setDraft({ text: souvenir.text, audience: souvenir.audience, showInFeed: souvenir.showInFeed });
    setEditing(true);
  }

  function stopEditing() {
    update.reset();
    setEditing(false);
  }

  // The author's tools and « Signaler » are in the « … » menu (charter 5.1).
  const menuActions: ActionMenuAction[] = mine
    ? [
        { id: 'edit', label: t.souvenir.edit },
        { id: 'delete', label: t.souvenir.delete, destructive: true },
      ]
    : [{ id: 'report', label: t.souvenir.report }];
  function onMenuAction(action: string) {
    if (action === 'edit') startEditing();
    else if (action === 'delete') confirmDelete();
    else if (action === 'report')
      router.push(reportHref('souvenir', souvenir.id, souvenir.author.displayName));
  }

  // One refusal at a time: of the edit while editing, of an action on the detail otherwise.
  const refusal = editing ? (update.isError ? errorMessage(update.error) : null) : actionError;

  return (
    <Screen
      testID="souvenir-detail"
      scrollToTopOn={refusal}
      edges={['left', 'right', 'bottom']}
      refreshControl={refreshControl}
      contentStyle={{ gap: 0 }}
      footer={
        editing ? (
          <ActionBar
            primary={{
              label: t.souvenir.save,
              loading: update.isPending,
              onPress: () =>
                update.mutate(
                  { ...draft, text: draft.text.trim() },
                  { onSuccess: () => setEditing(false) },
                ),
            }}
            secondary={{ label: t.common.cancel, disabled: update.isPending, onPress: stopEditing }}
          />
        ) : (
          <CommentComposer
            error={composeError}
            onSubmit={async (text) => {
              setComposeError(null);
              try {
                await create.mutateAsync(text);
              } catch (cause) {
                setComposeError(errorMessage(cause));
                throw cause;
              }
            }}
          />
        )
      }
    >
      <Stack.Screen options={{ title: t.souvenir.detailTitle }} />

      {refusal ? (
        <View style={{ marginBottom: spacing.lg }}>
          <Banner live message={refusal} />
        </View>
      ) : null}

      {editing ? (
        <View>
          <SectionHeader first title={t.souvenir.editTitle} />
          <EditForm draft={draft} onChange={setDraft} />
        </View>
      ) : (
        <>
          <View style={{ gap: spacing.md }}>
            <View style={{ alignSelf: 'flex-end' }}>
              <ActionMenu
                testID="souvenir-menu"
                label={format(t.souvenir.actionsA11y, { name: souvenir.author.displayName })}
                actions={menuActions}
                onAction={onMenuAction}
              />
            </View>
            <SouvenirCard souvenir={souvenir} />
          </View>

          {untaggable.length > 0 ? (
            <View>
              <SectionHeader title={t.souvenir.dogsOfSouvenir} />
              <ListGroup>
                {untaggable.map((dog) => (
                  <ListRow
                    key={dog.id}
                    title={dog.name}
                    accessibilityLabel={dog.name}
                    trailing={
                      <Button
                        label={t.souvenir.untag}
                        accessibilityLabel={format(t.souvenir.untagA11y, { name: dog.name })}
                        variant="dangerSoft"
                        size="sm"
                        loading={untag.isPending && untag.variables === dog.id}
                        onPress={() => confirmUntag(dog.id, dog.name)}
                      />
                    }
                  />
                ))}
              </ListGroup>
            </View>
          ) : null}

          <Paws souvenir={souvenir} />
          <Comments souvenir={souvenir} mine={mine} onRefusal={setActionError} />
        </>
      )}
    </Screen>
  );
}

/** The three things the author may change after publishing: the text, the audience, « Afficher dans le fil ». */
function EditForm({
  draft,
  onChange,
}: {
  draft: EditChanges;
  onChange: (draft: EditChanges) => void;
}) {
  const { spacing } = useTheme();
  return (
    <Card style={{ gap: spacing.md }}>
      <TextField
        label={t.souvenir.textLabel}
        value={draft.text}
        onChangeText={(text) => onChange({ ...draft, text })}
        maxLength={SOUVENIR_TEXT_MAX}
        multiline
      />
      <View style={{ gap: spacing.sm }}>
        <Text variant="label">{t.souvenir.audienceTitle}</Text>
        <AudiencePicker
          value={draft.audience}
          onChange={(audience) => onChange({ ...draft, audience })}
        />
      </View>
      <SwitchRow
        label={t.souvenir.showInFeed}
        description={t.souvenir.showInFeedHint}
        value={draft.showInFeed}
        onValueChange={(showInFeed) => onChange({ ...draft, showInFeed })}
      />
    </Card>
  );
}

/** Placeholders drawn while the people who put a paw are read, at most. */
const PAWS_SKELETON_MAX = 4;

/** « Voir qui a mis une patte »: the people, read only when asked for. */
function Paws({ souvenir }: { souvenir: Souvenir }) {
  const router = useGuardedRouter();
  const [shown, setShown] = useState(false);
  const paws = useSouvenirPaws(souvenir.id, shown);
  if (souvenir.pawCount === 0) return null;
  const toggle = shown ? t.souvenir.hidePaws : t.souvenir.showPaws;
  return (
    <View>
      <SectionHeader
        title={t.souvenir.pawsTitle}
        action={{
          label: toggle,
          accessibilityLabel: `${toggle} (${plural(t.souvenir.pawCount, souvenir.pawCount)})`,
          onPress: () => setShown((current) => !current),
        }}
      />
      {shown ? (
        paws.isPending ? (
          <SkeletonList
            shape="listItem"
            count={Math.min(souvenir.pawCount, PAWS_SKELETON_MAX)}
            testID="paws-skeleton"
          />
        ) : paws.isError ? (
          <Text color="danger" accessibilityLiveRegion="polite">
            {t.souvenir.pawsFailed}
          </Text>
        ) : paws.data.length === 0 ? (
          <Text color="textMuted">{t.souvenir.pawsEmpty}</Text>
        ) : (
          <ListGroup>
            {paws.data.map((person) => (
              <ListRow
                key={person.id}
                title={person.displayName}
                avatar={<Avatar name={person.displayName} photo={person} size="md" />}
                accessibilityLabel={format(t.souvenir.authorA11y, { name: person.displayName })}
                onPress={() => router.push({ pathname: '/users/[id]', params: { id: person.id } })}
              />
            ))}
          </ListGroup>
        )
      ) : null}
    </View>
  );
}

/** The comments, oldest first, with the older pages on demand. The composer is the docked bar. */
function Comments({
  souvenir,
  mine,
  onRefusal,
}: {
  souvenir: Souvenir;
  mine: boolean;
  /** The API refused to delete a comment (`null` when a new attempt starts): shown by the screen. */
  onRefusal: (message: string | null) => void;
}) {
  const router = useGuardedRouter();
  const { spacing } = useTheme();
  const comments = useSouvenirComments(souvenir.id);
  const remove = useDeleteComment(souvenir.id);
  const items = commentsOldestFirst(comments.data);

  function confirmDelete(comment: Comment) {
    onRefusal(null);
    Alert.alert(t.souvenir.commentDeleteTitle, t.souvenir.commentDeleteMessage, [
      { text: t.common.cancel, style: 'cancel' },
      {
        text: t.common.delete,
        style: 'destructive',
        onPress: () =>
          remove.mutate(comment.id, { onError: (cause) => onRefusal(errorMessage(cause)) }),
      },
    ]);
  }

  return (
    <View>
      <SectionHeader title={t.souvenir.commentsTitle} />
      {comments.isPending ? (
        <InlineLoading />
      ) : comments.isError ? (
        <View style={{ gap: spacing.sm }}>
          <Text color="danger" accessibilityLiveRegion="polite">
            {t.souvenir.commentsFailed}
          </Text>
          <Button label={t.common.retry} variant="tonal" onPress={() => comments.refetch()} />
        </View>
      ) : (
        <View style={{ gap: spacing.md }}>
          {comments.hasNextPage ? (
            <Button
              label={t.souvenir.loadOlderComments}
              variant="tonal"
              loading={comments.isFetchingNextPage}
              onPress={() => comments.fetchNextPage()}
            />
          ) : null}
          {items.length === 0 ? (
            <Text color="textMuted">{t.souvenir.commentsEmpty}</Text>
          ) : (
            <Card style={{ gap: spacing.lg }}>
              {items.map((comment) => (
                <CommentRow
                  key={comment.id}
                  comment={comment}
                  onOpenAuthor={(userId) =>
                    router.push({ pathname: '/users/[id]', params: { id: userId } })
                  }
                  onDelete={comment.isMine || mine ? confirmDelete : undefined}
                  onReport={
                    comment.isMine
                      ? undefined
                      : (target) =>
                          router.push(
                            reportHref(
                              'comment',
                              target.id,
                              target.author?.displayName ?? t.souvenir.commentDeletedAccount,
                            ),
                          )
                  }
                />
              ))}
            </Card>
          )}
        </View>
      )}
    </View>
  );
}
