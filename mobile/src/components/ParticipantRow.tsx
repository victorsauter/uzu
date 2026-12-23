import { useState } from 'react';
import {
  ActivityIndicator,
  Platform,
  Pressable,
  View,
  type GestureResponderEvent,
} from 'react-native';
import ReanimatedSwipeable from 'react-native-gesture-handler/ReanimatedSwipeable';

import type { BroughtAs, DogLegalCategory, DogSize, RegistrationStatus } from '@/api/enums';
import type { AvatarPhotoFields } from '@/api/photo';
import type { UserSummary } from '@/api/types';
import { withAlpha } from '@/lib/color';
import { LOCALE } from '@/lib/dates';
import { haptics } from '@/lib/haptics';
import { enumLabel, format, t } from '@/strings';
import { useLineLimit, useTheme } from '@/theme';

import { AnchoredMenu, type Anchor } from './AnchoredMenu';
import { Avatar } from './Avatar';
import { Badge } from './Badge';
import { useCardFills } from './Card';
import { Icon } from './Icon';
import { IconButton } from './IconButton';
import { LegalCategoryBadge } from './LegalCategoryBadge';
import { useListGroupPosition } from './ListGroup';
import { Text } from './Text';

const SWIPE_ACTION_WIDTH = 88;

/** The answer to a request to join (organiser only): the two round buttons at the end of the row. */
export interface ParticipantRequest {
  onAccept: () => void;
  onDecline: () => void;
  /** The acceptance is on its way. */
  accepting?: boolean;
  /** The refusal is on its way. */
  declining?: boolean;
}

/**
 * One registration as a row shows it: an accepted participant (`Participant`), a request to
 * validate, or one of my own registrations that is not in (waiting, refused).
 */
export interface ParticipantEntry {
  registrationId: string;
  /** The dog: `id` is `null` once it is deleted (its row then opens nothing for it). */
  dog: AvatarPhotoFields & {
    id: string | null;
    name: string;
    size?: DogSize;
    legalCategory?: DogLegalCategory | null;
  };
  /** The human who comes with the dog (owner, or carer: `broughtAs`). */
  owner: UserSummary;
  broughtAs?: BroughtAs;
  /** Shown as a badge when the registration is not `Accepted` (« En attente », « Refusée »). */
  status?: RegistrationStatus;
}

export interface ParticipantRowProps {
  participant: ParticipantEntry;
  /** The human is me: the row says « Toi » and offers no profile. */
  isMine?: boolean;
  onOpenDog: (dogId: string) => void;
  onOpenOwner: (userId: string) => void;
  /**
   * Organizer only: removes the dog from the walk (the caller confirms first). Adds « Retirer de la
   * balade » to the row's menu, a swipe to the left and a screen reader action.
   */
  onRemove?: () => void;
  /**
   * The registration is mine, or one of my dogs', and I may cancel it (the caller confirms first):
   * adds « Annuler l'inscription » to the row's menu and a screen reader action.
   */
  onCancel?: () => void;
  /** A removal or a cancellation is on its way: a spinner replaces the chevron. */
  busy?: boolean;
  /** A request to join: accept and decline buttons at the end of the row. */
  request?: ParticipantRequest;
}

type RowAction = 'owner' | 'dog' | 'cancel' | 'remove';

/**
 * One member of a walk, a row of 68 of a `ListGroup` (mock-ups « Balade, inscrit »): the person
 * first, their avatar (44), their name (« Toi » for me) in 16/22/600 over « avec Filou · Moyen »
 * 14/20 `textMuted`, then the dog's photo (32) and a chevron. A registration that is not in, a dog of
 * category 1 or 2 and a dog in care add a badge under the line.
 *
 * Touching the row opens its actions in the app's menu, at the finger: « Voir Pierre », « Voir
 * Biscotte », and, when they apply, « Annuler l'inscription » (my registration) or « Retirer de la
 * balade » (the organiser, who can also swipe the row to the left). A row with one action runs it at
 * once. The row is one element for a screen reader: each action, and the answer to a request, is one
 * of its actions.
 */
export function ParticipantRow({
  participant,
  isMine = false,
  onOpenDog,
  onOpenOwner,
  onRemove,
  onCancel,
  busy = false,
  request,
}: ParticipantRowProps) {
  const { colors, spacing, rowHeights, avatarSizes, borderWidths, opacity, participantsBlock } =
    useTheme();
  const { first } = useListGroupPosition();
  // The rows live in the participants' card, on the walk sheet.
  const fills = useCardFills(true);
  const titleLines = useLineLimit(1);
  const subtitleLines = useLineLimit(1);
  const [anchor, setAnchor] = useState<Anchor | null>(null);
  const { dog, owner } = participant;
  const size = dog.size ? enumLabel('DogSize', dog.size) : null;
  const inCare = participant.broughtAs !== undefined && participant.broughtAs !== 'Owner';
  const pending = participant.status !== undefined && participant.status !== 'Accepted';
  const title = isMine ? t.walk.you : owner.displayName;
  const subtitle = format(size ? t.walk.withDog : t.walk.withDogNoSize, {
    dog: dog.name,
    size: size ?? '',
  });
  const names = { dog: dog.name, owner: owner.displayName };

  const labels: Record<RowAction, string> = {
    owner: format(t.walk.viewName, { name: owner.displayName }),
    dog: format(t.walk.viewName, { name: dog.name }),
    cancel: t.walk.cancelRegistration,
    remove: t.walk.removeFromWalk,
  };
  const actions: RowAction[] = [
    ...(isMine ? [] : (['owner'] as const)),
    ...(dog.id ? (['dog'] as const) : []),
    ...(onCancel ? (['cancel'] as const) : []),
    ...(onRemove ? (['remove'] as const) : []),
  ];
  function run(action: RowAction) {
    if (action === 'owner') onOpenOwner(owner.id);
    else if (action === 'dog' && dog.id) onOpenDog(dog.id);
    else if (action === 'cancel') onCancel?.();
    else if (action === 'remove') onRemove?.();
  }
  function onPress(event: GestureResponderEvent) {
    if (actions.length === 1) {
      run(actions[0]!);
      return;
    }
    // The menu opens at the finger (the top left of the screen when the event has no position).
    const { pageX, pageY } = event?.nativeEvent ?? {};
    setAnchor({ x: pageX ?? spacing.lg, y: pageY ?? 0, width: 0, height: 0 });
  }
  const pressable = actions.length > 0 && !busy;

  const a11yActions = [
    ...actions.map((name) => ({ name, label: labels[name] })),
    ...(request
      ? [
          { name: 'accept', label: format(t.walk.acceptA11y, names) },
          { name: 'decline', label: format(t.walk.declineA11y, names) },
        ]
      : []),
  ];
  const a11yLabel = [
    format(inCare ? t.walk.memberInCareA11y : t.walk.memberA11y, {
      name: title,
      dog: dog.name,
      size: (size ?? '').toLocaleLowerCase(LOCALE),
    }).replace(/, $/, ''),
    pending ? enumLabel('RegistrationStatus', participant.status!) : null,
  ]
    .filter(Boolean)
    .join(', ');

  const dogPhoto = <Avatar name={dog.name} photo={dog} size="sm" kind="dog" decorative />;
  const trailing = busy ? (
    <View accessibilityState={{ busy: true }}>
      <ActivityIndicator color={colors.textMuted} />
    </View>
  ) : request ? (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.xs }}>
      <IconButton
        icon="close"
        accessibilityLabel={format(t.walk.declineA11y, names)}
        disabled={request.declining || request.accepting}
        accessibilityState={{ busy: request.declining }}
        onPress={request.onDecline}
      />
      <IconButton
        icon="check"
        accessibilityLabel={format(t.walk.acceptA11y, names)}
        disabled={request.declining || request.accepting}
        accessibilityState={{ busy: request.accepting }}
        onPress={request.onAccept}
      />
    </View>
  ) : pressable ? (
    <Icon name="chevron" size="md" color="textMuted" />
  ) : null;

  const badges = [
    pending ? (
      <Badge
        key="status"
        tone={participant.status === 'Pending' ? 'info' : 'neutral'}
        label={enumLabel('RegistrationStatus', participant.status!)}
      />
    ) : null,
    // Category 1 or 2: the muzzle reminder is on the row, where the organizer decides.
    dog.legalCategory && dog.legalCategory !== 'None' ? (
      <LegalCategoryBadge key="legal" category={dog.legalCategory} />
    ) : null,
    inCare ? (
      <Badge key="care" tone="info" label={enumLabel('BroughtAs', participant.broughtAs!)} />
    ) : null,
  ].filter(Boolean);

  const content = (
    <>
      {first ? null : (
        <View
          testID="list-row-separator"
          pointerEvents="none"
          style={{
            position: 'absolute',
            top: 0,
            right: 0,
            // The hairline starts where the text starts: past the avatar, plus the gap (72).
            left: spacing.lg + avatarSizes.md + spacing.md,
            height: borderWidths.thin,
            backgroundColor: colors.memberRowHairline,
          }}
        />
      )}
      <Avatar name={owner.displayName} photo={owner} size="md" decorative />
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text numberOfLines={titleLines} style={participantsBlock.rowTitle}>
          {title}
        </Text>
        <Text color="textMuted" numberOfLines={subtitleLines} style={participantsBlock.rowSubtitle}>
          {subtitle}
        </Text>
        {badges.length > 0 ? (
          <View
            testID={`participant-badges-${participant.registrationId}`}
            style={{
              flexDirection: 'row',
              flexWrap: 'wrap',
              gap: spacing.xs,
              marginTop: spacing.xs,
            }}
          >
            {badges}
          </View>
        ) : null}
      </View>
      <View testID={`participant-dog-${participant.registrationId}`}>{dogPhoto}</View>
      {trailing}
    </>
  );

  const rowStyle = {
    minHeight: rowHeights.lg,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.lg,
  } as const;

  const row = (
    <Pressable
      testID={`participant-${participant.registrationId}`}
      disabled={!pressable}
      onPress={onPress}
      accessibilityRole={pressable ? 'button' : undefined}
      accessibilityLabel={a11yLabel}
      accessibilityHint={pressable && actions.length > 1 ? t.common.menuPillHint : undefined}
      accessibilityActions={a11yActions.length > 0 ? a11yActions : undefined}
      onAccessibilityAction={(event) => {
        const action = event.nativeEvent.actionName;
        if (action === 'accept') request?.onAccept();
        else if (action === 'decline') request?.onDecline();
        else if (actions.includes(action as RowAction)) run(action as RowAction);
      }}
      // The press feedback of the list rows: a ripple on Android, a fill on iOS (charter 4.8).
      android_ripple={
        Platform.OS === 'android'
          ? { color: withAlpha(colors.text, opacity.ripple), foreground: true }
          : undefined
      }
      style={({ pressed }) => [
        rowStyle,
        Platform.OS !== 'android' && pressed
          ? { backgroundColor: colors[fills.pressed] }
          : undefined,
      ]}
    >
      {content}
    </Pressable>
  );

  const menu = anchor ? (
    <AnchoredMenu
      label={format(t.walk.participantActionsA11y, { dog: dog.name })}
      anchor={anchor}
      options={actions.map((action) => ({
        value: action,
        label: labels[action],
        destructive: action === 'cancel' || action === 'remove',
      }))}
      onChoose={(action) => {
        haptics.selection();
        run(action);
      }}
      onClose={() => setAnchor(null)}
    />
  ) : null;

  if (!onRemove || busy) {
    return (
      <>
        {row}
        {menu}
      </>
    );
  }
  return (
    <>
      <ReanimatedSwipeable
        testID={`participant-swipe-${participant.registrationId}`}
        overshootRight={false}
        friction={2}
        rightThreshold={SWIPE_ACTION_WIDTH / 2}
        renderRightActions={(_progress, _translation, methods) => (
          <Pressable
            testID={`participant-swipe-remove-${participant.registrationId}`}
            // The row's menu and the screen reader action are the ways to remove for those who do not swipe.
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
            onPress={() => {
              methods.close();
              onRemove();
            }}
            style={{
              width: SWIPE_ACTION_WIDTH,
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: colors.danger,
            }}
          >
            <Text variant="label" color="onDanger">
              {t.walk.remove}
            </Text>
          </Pressable>
        )}
      >
        {/* Opaque, so that the row hides the action while it is at rest. */}
        <View style={{ backgroundColor: colors[fills.fill] }}>{row}</View>
      </ReanimatedSwipeable>
      {menu}
    </>
  );
}
