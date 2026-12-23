import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Share, View } from 'react-native';

import { useCreateDogInvitation, useDog } from '@/api/dogs';
import { errorMessage } from '@/api/errors';
import { useRefusedAtOpening } from '@/api/refusals';
import type { DogMemberRole } from '@/api/types';
import {
  Badge,
  DetailScreen,
  FormHeader,
  FormScreen,
  Icon,
  ListGroup,
  ListRow,
  SectionHeader,
  Text,
} from '@/components';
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
 * `edit-profile`, not repeated in the content), on the detail template: choose the role among
 * those my own role allows (rights matrix, ADR 0050: « Copropriétaire » for the primary owner only,
 * « Gardien régulier » for the primary owner and the co-owners; « Éducateur » is « Bientôt »), as
 * the rows of one grouped list, then create the invitation with the docked primary action and
 * hand its link to the system share sheet. « Gardien régulier » is selected at first: the role
 * with the fewest rights is never chosen by accident. The link is created once per role: sharing
 * again after the share sheet was dismissed reuses it instead of piling up invitations.
 */
function InviteHumanScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { spacing } = useTheme();
  const dog = useDog(id);
  const refused = useRefusedAtOpening(dog);
  const create = useCreateDogInvitation(id);
  const router = useFocusedRouter();
  const [role, setRole] = useState<DogMemberRole>('Carer');
  // The link created for a role; choosing another role leaves it behind (a link is made for one role).
  const [created, setCreated] = useState<{ role: DogMemberRole; link: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [sharing, setSharing] = useState(false);

  // The name is not known yet: the sheet has its general title, and « Annuler » from the start.
  if (dog.isPending) {
    return (
      <FormScreen
        title={t.dogInvitation.screenTitle}
        onCancel={() => router.back()}
        status="loading"
      />
    );
  }
  // Only when the dog was never read, or is gone when the sheet opens: the role chosen and a refusal
  // stay when it cannot be read again.
  if (dog.isLoadingError || refused) {
    return (
      <FormScreen
        title={t.dogInvitation.screenTitle}
        onCancel={() => router.back()}
        status="error"
        error={{
          error: dog.error,
          notFoundTitle: t.dog.notFoundTitle,
          onRetry: () => dog.refetch(),
        }}
      />
    );
  }

  const name = dog.data.name;
  const rights = dogRights(dog.data.myRole);
  if (!rights.canManageCarers) {
    // Reached without the right to invite (a regular carer, or someone not linked): nothing to offer.
    return (
      <FormScreen
        title={t.dogInvitation.screenTitle}
        onCancel={() => router.back()}
        status="error"
        error={{ message: t.errors['dog.forbidden'] }}
      />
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
    <DetailScreen
      actionBar={{
        primary: { label: t.dogInvitation.share, loading: sharing, onPress: () => void share() },
      }}
    >
      <FormHeader
        title={format(t.dogInvitation.sheetTitle, { name })}
        onCancel={() => router.back()}
      />
      <SectionHeader first title={t.dogInvitation.roleTitle} />
      <View accessibilityRole="radiogroup">
        <ListGroup>
          {options.map((option) => {
            const label = option.soon
              ? `${option.title}, ${t.dogInvitation.soon}. ${option.hint}`
              : `${option.title}. ${option.hint}`;
            const hint = (
              <Text variant="caption" color="textMuted">
                {option.hint}
              </Text>
            );
            if (option.soon) {
              // Shown, not selectable: a radio that is disabled, with its « Bientôt » badge.
              return (
                <View
                  key={option.key}
                  accessible
                  accessibilityRole="radio"
                  accessibilityLabel={label}
                  accessibilityState={{ selected: false, disabled: true }}
                >
                  <ListRow
                    title={option.title}
                    below={hint}
                    trailing={<Badge label={t.dogInvitation.soon} />}
                  />
                </View>
              );
            }
            const selected = option.key === role;
            return (
              <ListRow
                key={option.key}
                role="radio"
                selected={selected}
                title={option.title}
                below={hint}
                accessibilityLabel={label}
                chevron={false}
                trailing={selected ? <Icon name="check" size="md" color="primary" /> : undefined}
                onPress={() => {
                  if (option.key !== 'educator') setRole(option.key);
                }}
              />
            );
          })}
        </ListGroup>
      </View>
      {error ? (
        <View style={{ marginTop: spacing.md }}>
          <Text color="danger" accessibilityLiveRegion="polite">
            {error}
          </Text>
        </View>
      ) : null}
      <View style={{ marginTop: spacing.md }}>
        <Text variant="caption" color="textMuted">
          {t.dogInvitation.help}
        </Text>
      </View>
    </DetailScreen>
  );
}
