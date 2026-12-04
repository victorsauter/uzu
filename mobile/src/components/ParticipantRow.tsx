import { ActivityIndicator, Pressable, View } from 'react-native';
import ReanimatedSwipeable from 'react-native-gesture-handler/ReanimatedSwipeable';

import type { Participant } from '@/api/types';
import { enumLabel, format, t } from '@/strings';
import { useTheme } from '@/theme';

import { ActionMenu } from './ActionMenu';
import { Avatar } from './Avatar';
import { Badge } from './Badge';
import { IconButton } from './IconButton';
import { LegalCategoryBadge } from './LegalCategoryBadge';
import { ListRow } from './ListRow';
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

export interface ParticipantRowProps {
  participant: Participant;
  /** The dog is mine: the owner's line says « Toi ». */
  isMine?: boolean;
  onOpenDog: (dogId: string) => void;
  onOpenOwner: (userId: string) => void;
  /**
   * Organizer only: removes the dog from the walk (the caller confirms first).
   * Gives the row its « … » menu, its swipe action and its screen reader action.
   */
  onRemove?: () => void;
  /** A removal is on its way: a spinner replaces the menu. */
  busy?: boolean;
  /** A request to join: accept and decline buttons at the end of the row. */
  request?: ParticipantRequest;
}

/**
 * One member row of a walk, a `ListRow` of a `ListGroup` (charter 6.2): the dog's picture, its
 * name, its owner (« Toi », « y va avec Thomas ») under it and its size in a badge. Touching the
 * row opens the dog; the owner's small picture at the end opens their profile. For the organizer,
 * a « … » menu (see the dog, the owner, remove) and a swipe to the left that reveals « Retirer ».
 * The row is one element for a screen reader: the owner, the removal and the answer to a request
 * are its actions.
 */
export function ParticipantRow({
  participant,
  isMine = false,
  onOpenDog,
  onOpenOwner,
  onRemove,
  busy = false,
  request,
}: ParticipantRowProps) {
  const { colors, spacing } = useTheme();
  const { dog, owner } = participant;
  const size = enumLabel('DogSize', dog.size);
  // The owner's picture opens their profile (not for my own dog); the rest of the row opens the dog.
  const openOwner = isMine ? undefined : () => onOpenOwner(owner.id);
  const ownerA11yLabel = format(t.walk.viewName, { name: owner.displayName });
  // A carer brings the dog (`broughtAs` is not `Owner`): « y va avec Thomas » and the badge « En garde ».
  const inCare = participant.broughtAs !== 'Owner';
  const humanName = isMine ? t.dog.youInline : owner.displayName;
  const names = { dog: dog.name, owner: owner.displayName };
  const subtitle = inCare
    ? format(t.walk.goesWith, { name: humanName })
    : isMine
      ? t.walk.you
      : owner.displayName;
  const a11yActions = [
    ...(openOwner ? [{ name: 'owner', label: ownerA11yLabel }] : []),
    ...(onRemove ? [{ name: 'remove', label: t.walk.remove }] : []),
    ...(request
      ? [
          { name: 'accept', label: format(t.walk.acceptA11y, names) },
          { name: 'decline', label: format(t.walk.declineA11y, names) },
        ]
      : []),
  ];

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
  ) : openOwner || onRemove ? (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.xs }}>
      {openOwner ? (
        <Pressable
          testID={`participant-owner-${participant.registrationId}`}
          accessibilityRole="button"
          accessibilityLabel={ownerA11yLabel}
          hitSlop={spacing.md}
          onPress={openOwner}
        >
          <Avatar name={owner.displayName} photo={owner} size="tag" />
        </Pressable>
      ) : null}
      {onRemove ? (
        <ActionMenu
          label={format(t.walk.participantActionsA11y, { dog: dog.name })}
          actions={[
            { id: 'dog', label: format(t.walk.viewName, { name: dog.name }) },
            { id: 'owner', label: format(t.walk.viewName, { name: owner.displayName }) },
            { id: 'remove', label: t.walk.removeFromWalk, destructive: true },
          ]}
          onAction={(id) => {
            if (id === 'dog') onOpenDog(dog.id);
            else if (id === 'owner') onOpenOwner(owner.id);
            else if (id === 'remove') onRemove();
          }}
        />
      ) : null}
    </View>
  ) : undefined;

  const row = (
    <ListRow
      testID={`participant-${participant.registrationId}`}
      title={dog.name}
      subtitle={subtitle}
      subtitleLines={1}
      avatar={<Avatar name={dog.name} photo={dog} size="md" kind="dog" decorative />}
      below={
        // The size sits by the dog's name, as a badge: on the owner's line it read as the owner's.
        <View
          testID={`participant-badges-${participant.registrationId}`}
          style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs, marginTop: spacing.xs }}
        >
          <Badge tone="primary" label={size} />
          {/* Category 1 or 2: the muzzle reminder is on the row, where the organizer decides. */}
          <LegalCategoryBadge category={dog.legalCategory} />
          {inCare ? (
            <Badge tone="info" label={enumLabel('BroughtAs', participant.broughtAs)} />
          ) : null}
        </View>
      }
      trailing={trailing}
      accessibilityLabel={format(inCare ? t.walk.goesWithA11y : t.walk.participantA11y, {
        dog: dog.name,
        size: size.toLocaleLowerCase('fr-FR'),
        owner: owner.displayName,
        name: owner.displayName,
      })}
      accessibilityActions={a11yActions.length > 0 ? a11yActions : undefined}
      onAccessibilityAction={(event) => {
        const action = event.nativeEvent.actionName;
        if (action === 'owner') openOwner?.();
        else if (action === 'remove') onRemove?.();
        else if (action === 'accept') request?.onAccept();
        else if (action === 'decline') request?.onDecline();
      }}
      onPress={() => onOpenDog(dog.id)}
    />
  );

  if (!onRemove || busy) return row;
  return (
    <ReanimatedSwipeable
      testID={`participant-swipe-${participant.registrationId}`}
      overshootRight={false}
      friction={2}
      rightThreshold={SWIPE_ACTION_WIDTH / 2}
      renderRightActions={(_progress, _translation, methods) => (
        <Pressable
          testID={`participant-swipe-remove-${participant.registrationId}`}
          // The « … » menu and the screen reader action are the ways to remove for those who do not swipe.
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
      <View style={{ backgroundColor: colors.surface }}>{row}</View>
    </ReanimatedSwipeable>
  );
}
