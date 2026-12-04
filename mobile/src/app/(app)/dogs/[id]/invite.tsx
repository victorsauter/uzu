import { Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, Share, View } from 'react-native';

import { useCreateDogInvitation, useDog } from '@/api/dogs';
import { errorMessage } from '@/api/errors';
import type { DogMemberRole } from '@/api/types';
import { Badge, Button, ErrorState, Icon, LoadingState, Screen, Text } from '@/components';
import { dogRights } from '@/lib/dogMembers';
import { useFocusedRouter } from '@/lib/hooks';
import { SigningExpiryFrame } from '@/signing';
import { format, t } from '@/strings';
import { useTheme } from '@/theme';

interface RoleOption {
  /** `Owner` creates a co-owner invitation, `Carer` a regular carer one; `educator` is not available yet. */
  key: DogMemberRole | 'educator';
  title: string;
  hint: string;
  /** « Éducateur » (ADR 0042, phase 2): shown, not selectable yet. */
  soon: boolean;
}

function RoleCard({
  option,
  selected,
  onSelect,
}: {
  option: RoleOption;
  selected: boolean;
  onSelect: () => void;
}) {
  const { colors, radii, spacing } = useTheme();
  const disabled = option.soon;
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityLabel={
        option.soon
          ? `${option.title}, ${t.dogInvitation.soon}. ${option.hint}`
          : `${option.title}. ${option.hint}`
      }
      accessibilityState={{ selected, disabled }}
      disabled={disabled}
      onPress={onSelect}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: spacing.md,
        padding: spacing.md,
        borderRadius: radii.md,
        borderWidth: 1.5,
        borderColor: selected ? colors.primary : colors.border,
        backgroundColor: selected ? colors.primarySoft : colors.surface,
        opacity: disabled ? 0.55 : 1,
      }}
    >
      <View style={{ flex: 1, gap: 2 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
          <Text variant="subheading">{option.title}</Text>
          {option.soon ? <Badge label={t.dogInvitation.soon} /> : null}
        </View>
        <Text variant="caption" color="textMuted">
          {option.hint}
        </Text>
      </View>
      {selected ? <Icon name="check" size="md" color="primary" /> : null}
    </Pressable>
  );
}

/** A modal sheet covers the banner of the root layout: it brings its own. */
export default function InviteHumanRoute() {
  return (
    <SigningExpiryFrame>
      <InviteHumanScreen />
    </SigningExpiryFrame>
  );
}

/**
 * « Ajouter un humain à {nom} » (the title is the navigation bar's, as on
 * `edit-profile`, not repeated in the content): choose the role among those my own role allows
 * (rights matrix, ADR 0050: « Copropriétaire » for the primary owner only, « Gardien régulier »
 * for the primary owner and the co-owners; « Éducateur » is « Bientôt »), then create the
 * invitation and hand its link to the system share sheet. « Gardien régulier » is selected at
 * first: the role with the fewest rights is never chosen by accident. The link is created once
 * per role: sharing again after the share sheet was dismissed reuses it instead of piling up
 * invitations.
 */
function InviteHumanScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { spacing } = useTheme();
  const dog = useDog(id);
  const create = useCreateDogInvitation(id);
  const router = useFocusedRouter();
  const [role, setRole] = useState<DogMemberRole>('Carer');
  // The link created for a role; choosing another role leaves it behind (a link is made for one role).
  const [created, setCreated] = useState<{ role: DogMemberRole; link: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [sharing, setSharing] = useState(false);

  if (dog.isPending)
    return (
      <Screen scroll={false}>
        <LoadingState />
      </Screen>
    );
  if (dog.isError) {
    return (
      <Screen scroll={false}>
        <ErrorState
          error={dog.error}
          notFoundTitle={t.dog.notFoundTitle}
          onRetry={() => dog.refetch()}
        />
      </Screen>
    );
  }

  const name = dog.data.name;
  const rights = dogRights(dog.data.myRole);
  if (!rights.canManageCarers) {
    // Reached without the right to invite (a regular carer, or someone not linked): nothing to offer.
    return (
      <Screen scroll={false}>
        <ErrorState message={t.errors['dog.forbidden']} />
      </Screen>
    );
  }
  const options: RoleOption[] = [
    ...(rights.canInviteOwner
      ? [
          {
            key: 'Owner' as const,
            title: t.dogInvitation.roleCoOwner,
            hint: format(t.dogInvitation.roleCoOwnerHint, { name }),
            soon: false,
          },
        ]
      : []),
    {
      key: 'Carer',
      title: t.dogInvitation.roleCarer,
      hint: format(t.dogInvitation.roleCarerHint, { name }),
      soon: false,
    },
    {
      key: 'educator',
      title: t.dogInvitation.roleEducator,
      hint: t.dogInvitation.roleEducatorHint,
      soon: true,
    },
  ];

  async function share() {
    setError(null);
    setSharing(true);
    try {
      let url = created?.role === role ? created.link : null;
      if (!url) {
        const invitation = await create.mutateAsync(role);
        url = invitation.link;
        setCreated({ role, link: url });
      }
      const result = await Share.share({
        message: format(t.dogInvitation.shareMessage, { name, link: url }),
      });
      if (result.action === Share.sharedAction) router.back();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setSharing(false);
    }
  }

  return (
    <Screen edges={['left', 'right', 'bottom']}>
      <Stack.Screen options={{ title: format(t.dogInvitation.sheetTitle, { name }) }} />
      <Text variant="heading">{t.dogInvitation.roleTitle}</Text>
      <View accessibilityRole="radiogroup" style={{ gap: spacing.sm }}>
        {options.map((option) => (
          <RoleCard
            key={option.key}
            option={option}
            selected={option.key === role}
            onSelect={() => {
              if (option.key !== 'educator') setRole(option.key);
            }}
          />
        ))}
      </View>
      <Button label={t.dogInvitation.share} loading={sharing} onPress={() => void share()} />
      {error ? (
        <Text color="danger" accessibilityLiveRegion="polite">
          {error}
        </Text>
      ) : null}
      <Text variant="caption" color="textMuted" align="center">
        {t.dogInvitation.help}
      </Text>
    </Screen>
  );
}
