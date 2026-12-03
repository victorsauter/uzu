import { Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Alert, RefreshControl, View } from 'react-native';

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
  Avatar,
  AudiencePicker,
  Button,
  Card,
  CommentComposer,
  CommentRow,
  ErrorState,
  isNotFoundError,
  ListItem,
  SkeletonList,
  Screen,
  SouvenirCard,
  SwitchRow,
  Text,
  TextField,
} from '@/components';
import { isDogOwner } from '@/lib/dogMembers';
import { useFocusedRouter } from '@/lib/hooks';
import { useGuardedRouter } from '@/lib/navigation';
import { reportHref } from '@/lib/report';
import { format, plural, t } from '@/strings';
import { useTheme } from '@/theme';

/**
 * A souvenir in full: the card, the author's tools (edit the text, the audience and « Afficher dans le
 * fil », delete), untagging a dog, the people who put a paw, and the comments with their composer.
 * A souvenir that was deleted, removed or is hidden from me (404) says it is no longer available.
 */
export default function SouvenirScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const souvenir = useSouvenir(id);
  const comments = useSouvenirComments(id);
  const { colors } = useTheme();
  // Pulled by the person only: background refetches do not show the spinner.
  const [refreshing, setRefreshing] = useState(false);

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
    <Screen
      testID="souvenir-detail"
      edges={['left', 'right', 'bottom']}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={async () => {
            setRefreshing(true);
            try {
              await Promise.all([souvenir.refetch(), comments.refetch()]);
            } finally {
              setRefreshing(false);
            }
          }}
          tintColor={colors.primary}
          colors={[colors.primary]}
        />
      }
    >
      <Stack.Screen options={{ title: t.souvenir.detailTitle }} />
      <SouvenirContent souvenir={souvenir.data} />
    </Screen>
  );
}

function SouvenirContent({ souvenir }: { souvenir: Souvenir }) {
  const { spacing } = useTheme();
  const router = useGuardedRouter();
  const focusedRouter = useFocusedRouter();
  const { user } = useSession();
  const myDogs = useMyDogs();
  const update = useUpdateSouvenir(souvenir.id);
  const remove = useDeleteSouvenir(souvenir.id);
  const untag = useUntagDog(souvenir.id);
  const [editing, setEditing] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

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

  return (
    <>
      <SouvenirCard souvenir={souvenir} />

      {mine ? (
        editing ? (
          <EditForm
            souvenir={souvenir}
            saving={update.isPending}
            error={update.isError ? errorMessage(update.error) : null}
            onCancel={() => {
              update.reset();
              setEditing(false);
            }}
            onSave={(changes) =>
              update.mutate(changes, {
                onSuccess: () => setEditing(false),
              })
            }
          />
        ) : (
          <View style={{ gap: spacing.md }}>
            <Button
              label={t.souvenir.edit}
              variant="secondary"
              onPress={() => {
                update.reset();
                setEditing(true);
              }}
            />
            <Button
              label={t.souvenir.delete}
              variant="danger"
              loading={remove.isPending}
              onPress={confirmDelete}
            />
          </View>
        )
      ) : null}

      {untaggable.length > 0 ? (
        <View style={{ gap: spacing.sm }}>
          <Text variant="heading">{t.souvenir.dogsOfSouvenir}</Text>
          <Card style={{ padding: 0, overflow: 'hidden', gap: 0 }}>
            {untaggable.map((dog) => (
              <ListItem
                key={dog.id}
                title={dog.name}
                accessibilityLabel={dog.name}
                right={
                  <Button
                    label={t.souvenir.untag}
                    accessibilityLabel={format(t.souvenir.untagA11y, { name: dog.name })}
                    variant="secondary"
                    loading={untag.isPending && untag.variables === dog.id}
                    onPress={() => confirmUntag(dog.id, dog.name)}
                  />
                }
              />
            ))}
          </Card>
        </View>
      ) : null}

      {actionError ? (
        <Text color="danger" accessibilityLiveRegion="polite">
          {actionError}
        </Text>
      ) : null}

      <Paws souvenir={souvenir} />
      <Comments souvenir={souvenir} mine={mine} />

      {!mine ? (
        <Button
          label={t.souvenir.report}
          variant="secondary"
          onPress={() =>
            router.push(reportHref('souvenir', souvenir.id, souvenir.author.displayName))
          }
        />
      ) : null}
    </>
  );
}

interface EditChanges {
  text: string;
  audience: SouvenirAudience;
  showInFeed: boolean;
}

/** The three things the author may change after publishing: the text, the audience, « Afficher dans le fil ». */
function EditForm({
  souvenir,
  saving,
  error,
  onSave,
  onCancel,
}: {
  souvenir: Souvenir;
  saving: boolean;
  error: string | null;
  onSave: (changes: EditChanges) => void;
  onCancel: () => void;
}) {
  const { spacing } = useTheme();
  const [text, setText] = useState(souvenir.text);
  const [audience, setAudience] = useState<SouvenirAudience>(souvenir.audience);
  const [showInFeed, setShowInFeed] = useState(souvenir.showInFeed);
  return (
    <Card style={{ gap: spacing.md }}>
      <Text variant="heading">{t.souvenir.editTitle}</Text>
      <TextField
        label={t.souvenir.textLabel}
        value={text}
        onChangeText={setText}
        maxLength={SOUVENIR_TEXT_MAX}
        multiline
      />
      <View style={{ gap: spacing.sm }}>
        <Text variant="label">{t.souvenir.audienceTitle}</Text>
        <AudiencePicker value={audience} onChange={setAudience} />
      </View>
      <SwitchRow
        label={t.souvenir.showInFeed}
        description={t.souvenir.showInFeedHint}
        value={showInFeed}
        onValueChange={setShowInFeed}
      />
      {error ? (
        <Text color="danger" accessibilityLiveRegion="polite">
          {error}
        </Text>
      ) : null}
      <Button
        label={t.souvenir.save}
        loading={saving}
        onPress={() => onSave({ text: text.trim(), audience, showInFeed })}
      />
      <Button label={t.common.cancel} variant="secondary" disabled={saving} onPress={onCancel} />
    </Card>
  );
}

/** « Voir qui a mis une patte »: the people, read only when asked for. */
function Paws({ souvenir }: { souvenir: Souvenir }) {
  const router = useGuardedRouter();
  const { spacing } = useTheme();
  const [shown, setShown] = useState(false);
  const paws = useSouvenirPaws(souvenir.id, shown);
  if (souvenir.pawCount === 0) return null;
  return (
    <View style={{ gap: spacing.sm }}>
      <Button
        label={shown ? t.souvenir.hidePaws : t.souvenir.showPaws}
        accessibilityLabel={`${shown ? t.souvenir.hidePaws : t.souvenir.showPaws} (${plural(t.souvenir.pawCount, souvenir.pawCount)})`}
        variant="secondary"
        onPress={() => setShown((current) => !current)}
      />
      {shown ? (
        paws.isPending ? (
          <Text color="textMuted">{t.common.loading}</Text>
        ) : paws.isError ? (
          <Text color="danger" accessibilityLiveRegion="polite">
            {t.souvenir.pawsFailed}
          </Text>
        ) : paws.data.length === 0 ? (
          <Text color="textMuted">{t.souvenir.pawsEmpty}</Text>
        ) : (
          <Card style={{ padding: 0, overflow: 'hidden', gap: 0 }}>
            {paws.data.map((person) => (
              <ListItem
                key={person.id}
                title={person.displayName}
                left={<Avatar name={person.displayName} photoUrl={person.photoUrl} size={40} />}
                accessibilityLabel={format(t.souvenir.authorA11y, { name: person.displayName })}
                onPress={() => router.push({ pathname: '/users/[id]', params: { id: person.id } })}
              />
            ))}
          </Card>
        )
      ) : null}
    </View>
  );
}

/** The comments, oldest first, with the older pages on demand, and the composer under them. */
function Comments({ souvenir, mine }: { souvenir: Souvenir; mine: boolean }) {
  const router = useGuardedRouter();
  const { spacing } = useTheme();
  const comments = useSouvenirComments(souvenir.id);
  const create = useCreateComment(souvenir.id);
  const remove = useDeleteComment(souvenir.id);
  const [error, setError] = useState<string | null>(null);
  const [composeError, setComposeError] = useState<string | null>(null);
  const items = commentsOldestFirst(comments.data);

  function confirmDelete(comment: Comment) {
    setError(null);
    Alert.alert(t.souvenir.commentDeleteTitle, t.souvenir.commentDeleteMessage, [
      { text: t.common.cancel, style: 'cancel' },
      {
        text: t.common.delete,
        style: 'destructive',
        onPress: () =>
          remove.mutate(comment.id, { onError: (cause) => setError(errorMessage(cause)) }),
      },
    ]);
  }

  return (
    <View style={{ gap: spacing.md }}>
      <Text variant="heading">{t.souvenir.commentsTitle}</Text>
      {comments.isPending ? (
        <Text color="textMuted">{t.common.loading}</Text>
      ) : comments.isError ? (
        <View style={{ gap: spacing.sm }}>
          <Text color="danger" accessibilityLiveRegion="polite">
            {t.souvenir.commentsFailed}
          </Text>
          <Button label={t.common.retry} variant="secondary" onPress={() => comments.refetch()} />
        </View>
      ) : (
        <>
          {comments.hasNextPage ? (
            <Button
              label={t.souvenir.loadOlderComments}
              variant="secondary"
              loading={comments.isFetchingNextPage}
              onPress={() => comments.fetchNextPage()}
            />
          ) : null}
          {items.length === 0 ? (
            <Text color="textMuted">{t.souvenir.commentsEmpty}</Text>
          ) : (
            <View style={{ gap: spacing.lg }}>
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
            </View>
          )}
        </>
      )}
      {error ? (
        <Text color="danger" accessibilityLiveRegion="polite">
          {error}
        </Text>
      ) : null}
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
    </View>
  );
}
