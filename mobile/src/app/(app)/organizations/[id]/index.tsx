import { Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Alert, Platform, View } from 'react-native';

import { confirmDestructive } from '@/lib/confirm';
import { useGuardedRouter } from '@/lib/navigation';
import { errorMessage } from '@/api/errors';
import {
  useOrganization,
  useRemoveMembership,
  useRequestMembership,
  useResubmitOrganization,
  useWithdrawChangeRequest,
  waitingChangeRequest,
} from '@/api/organizations';
import { isRefusedForGood } from '@/api/refusals';
import type { OrganizationChangeRequest, OrganizationDetail, Photo } from '@/api/types';
import {
  ActionMenu,
  Avatar,
  Badge,
  Banner,
  Button,
  Card,
  DetailScreen,
  InlineLoading,
  ListGroup,
  ListRow,
  PhotoGrid,
  PinMarker,
  SectionHeader,
  SkeletonList,
  StyledMapView,
  Text,
  WalkCard,
  type ActionMenuAction,
} from '@/components';
import { regionAround } from '@/lib/geo';
import { usePullToRefresh, useRefetchOnFocus } from '@/lib/hooks';
import { organizationStyle } from '@/lib/mapKinds';
import { mailtoUrl, openExternal, openMapsAt, telUrl, websiteUrl } from '@/lib/linking';
import { askedChange, organizationSituation } from '@/lib/organizationSituation';
import { reportHref } from '@/lib/report';
import { enumLabel, format, plural, t } from '@/strings';
import { useTheme } from '@/theme';

/** The columns of the gallery: one photo large, two side by side, more in a grid of three. */
const galleryColumns = (count: number) => (count === 1 ? 1 : count === 2 ? 2 : 3);

/** An organisation: who runs it, its next walks, and my membership. */
export default function OrganizationDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  // Opened from a list: name, city, description and member count at once (`partial`), the rest when the page is read.
  const organization = useOrganization(id, { fromLists: true });
  useRefetchOnFocus(organization.refetch);
  const pull = usePullToRefresh(() => organization.refetch());

  if (organization.isPending) {
    return (
      <DetailScreen
        status="loading"
        loading={<SkeletonList shape="detail" count={1} testID="organization-skeleton" />}
      />
    );
  }
  // Read again under a refusal just shown, it may fail: the page stays, unless it is gone or hidden.
  if (organization.isLoadingError || isRefusedForGood(organization)) {
    return (
      <DetailScreen
        status="error"
        error={{
          error: organization.error,
          notFoundTitle: t.organization.notFoundTitle,
          onRetry: () => organization.refetch(),
        }}
      />
    );
  }
  return (
    <OrganizationContent
      organization={organization.data}
      partial={organization.isPlaceholderData}
      pull={pull}
    />
  );
}

/**
 * The address: the exact pin on a small fixed map, the label the owner wrote, and « Ouvrir dans
 * Plans » (the phone's maps app). Nothing at all when the owner gave neither point nor label.
 */
function AddressSection({ organization }: { organization: OrganizationDetail }) {
  const { radii, spacing, mapPicker } = useTheme();
  const { latitude, longitude, addressLabel } = organization;
  const point = latitude !== null && longitude !== null ? { latitude, longitude } : null;
  if (!point && !addressLabel) return null;
  const place = addressLabel ?? organization.name;

  return (
    <View>
      <SectionHeader first title={t.organization.addressTitle} />
      <Card style={{ gap: spacing.md }}>
        {point ? (
          <View style={{ height: mapPicker.height, borderRadius: radii.md, overflow: 'hidden' }}>
            <StyledMapView
              testID="organization-map"
              accessibilityLabel={format(t.organization.addressMapA11y, {
                name: organization.name,
              })}
              style={{ flex: 1 }}
              initialRegion={regionAround(point, 0.01)}
              scrollEnabled={false}
              zoomEnabled={false}
              rotateEnabled={false}
              pitchEnabled={false}
            >
              <PinMarker
                kind={organizationStyle(organization.kind)}
                pinTestID="organization-pin"
                coordinate={point}
                title={place}
              />
            </StyledMapView>
          </View>
        ) : null}
        {addressLabel ? <Text>{addressLabel}</Text> : null}
        {point ? (
          <Button
            label={
              Platform.OS === 'ios' ? t.organization.openInMaps : t.organization.openInMapsAndroid
            }
            variant="tonal"
            onPress={() => {
              void openMapsAt(point, place).then((opened) => {
                if (!opened) Alert.alert(t.organization.openInMapsFailed);
              });
            }}
          />
        ) : null}
      </Card>
    </View>
  );
}

/**
 * The contact actions: call, open the website, write an e-mail, as the rows of one grouped list.
 * Each one appears only when the owner filled the field, and hands over to the system (phone,
 * browser, mail app).
 */
function ContactSection({ organization }: { organization: OrganizationDetail }) {
  const phone = organization.phone?.trim();
  const website = organization.website?.trim();
  const email = organization.publicEmail?.trim();
  const phoneUrl = phone ? telUrl(phone) : null;
  const siteUrl = website ? websiteUrl(website) : null;

  const actions: { key: string; title: string; value: string; a11y: string; url: string }[] = [];
  if (phone && phoneUrl) {
    actions.push({
      key: 'phone',
      title: t.organization.call,
      value: phone,
      a11y: format(t.organization.callA11y, { phone }),
      url: phoneUrl,
    });
  }
  if (website && siteUrl) {
    actions.push({
      key: 'website',
      title: t.organization.openWebsite,
      value: website,
      a11y: format(t.organization.openWebsiteA11y, { website }),
      url: siteUrl,
    });
  }
  if (email) {
    actions.push({
      key: 'email',
      title: t.organization.writeEmail,
      value: email,
      a11y: format(t.organization.writeEmailA11y, { email }),
      url: mailtoUrl(email),
    });
  }
  if (actions.length === 0) return null;

  return (
    <View>
      <SectionHeader first title={t.organization.contactTitle} />
      <ListGroup>
        {actions.map((action) => (
          <ListRow
            key={action.key}
            title={action.title}
            subtitle={action.value}
            accessibilityLabel={action.a11y}
            onPress={() => {
              void openExternal(action.url).then((opened) => {
                if (!opened) Alert.alert(t.organization.contactOpenFailed);
              });
            }}
          />
        ))}
      </ListGroup>
    </View>
  );
}

/**
 * The organisation on the detail template (charter 5.1): the photos edge to edge at the top, the
 * header (name, kind, city and members, description), then the sections. The docked primary action
 * depends on my membership: « Demander à rejoindre » for a visitor, « Membres » for the owner and
 * the educators; leaving, withdrawing a request and editing are in the « … » menu. One banner under
 * the name explains the situation of the organisation (`organizationSituation`, charter 6.8).
 *
 * `partial`: the organisation is only what a list knew (`isPlaceholderData`): name, city,
 * description, status and member count. The kind, the photos, the address, the contact, the
 * educators, my membership (join, leave, edit…) and the walks wait for the page: a spinner stands
 * in for them. The banner of the situation waits too, unless the organisation is closed: what is
 * taken from a list does not tell a refusal from a withdrawn approval, nor a first request from one
 * sent again. The refusal of an action is a banner at the top.
 */
function OrganizationContent({
  organization,
  partial,
  pull,
}: {
  organization: OrganizationDetail;
  partial: boolean;
  pull: ReturnType<typeof usePullToRefresh>;
}) {
  const router = useGuardedRouter();
  const { spacing } = useTheme();
  const request = useRequestMembership(organization.id);
  const remove = useRemoveMembership(organization.id);
  const withdrawChange = useWithdrawChangeRequest(organization.id);
  const resubmit = useResubmitOrganization(organization.id);
  const [error, setError] = useState<string | null>(null);

  const membership = organization.myMembership;
  const approved = organization.status === 'Approved';
  const isMember = membership?.status === 'Accepted';
  const requestPending = membership?.status === 'Pending';
  const requestDeclined = membership?.status === 'Declined';
  const staff = isMember && (membership.role === 'Owner' || membership.role === 'Educator');
  const owner = isMember && membership.role === 'Owner';
  const changeRequest = owner ? waitingChangeRequest(organization) : null;
  const situation =
    partial && organization.status !== 'Closed'
      ? null
      : organizationSituation(organization, { owner, staff });
  const onError = (e: unknown) => setError(errorMessage(e));

  function confirmWithdraw() {
    setError(null);
    confirmDestructive({
      title: t.organization.withdrawTitle,
      message: t.organization.withdrawMessage,
      confirmLabel: t.organization.withdraw,
      cancelLabel: t.organization.keep,
      onConfirm: () => remove.mutate(membership!.id, { onError }),
    });
  }

  function confirmLeave() {
    setError(null);
    confirmDestructive({
      title: format(t.organization.leaveTitle, { name: organization.name }),
      message: t.organization.leaveMessage,
      confirmLabel: t.organization.leaveConfirm,
      cancelLabel: t.organization.keep,
      onConfirm: () => remove.mutate(membership!.id, { onError }),
    });
  }

  function confirmCancelChange(waiting: OrganizationChangeRequest) {
    const texts = t.organization.change;
    setError(null);
    confirmDestructive({
      title: texts.cancelTitle,
      message: format(texts.cancelMessage[askedChange(waiting)], {
        name: organization.name,
        kind: enumLabel('OrganizationKind', organization.kind),
      }),
      confirmLabel: texts.cancel,
      cancelLabel: texts.cancelKeep,
      onConfirm: () => withdrawChange.mutate(waiting.id, { onError }),
    });
  }

  /** The button of the banner under the name: only the owner has one. */
  const situationActions = {
    cancelChange: {
      label: t.organization.change.cancel,
      loading: withdrawChange.isPending,
      onPress: () => (changeRequest ? confirmCancelChange(changeRequest) : undefined),
    },
    askAnotherChange: {
      label: t.organization.answer.askAnotherChange,
      onPress: () =>
        router.push({
          pathname: '/organizations/[id]/change-request',
          params: { id: organization.id },
        }),
    },
    resubmit: {
      label: t.organization.answer.resubmit,
      loading: resubmit.isPending,
      onPress: () => {
        setError(null);
        resubmit.mutate(undefined, { onError });
      },
    },
  };

  // The primary action: join, or open the members; nothing while the page is only what a list knew.
  const canJoin = !partial && !isMember && !requestPending && approved;
  const actionBar = partial
    ? undefined
    : canJoin
      ? {
          primary: {
            label: t.organization.join,
            loading: request.isPending,
            onPress: () => {
              setError(null);
              request.mutate(undefined, { onError });
            },
          },
        }
      : staff
        ? {
            primary: {
              label: t.organization.openMembers,
              onPress: () =>
                router.push({
                  pathname: '/organizations/[id]/members',
                  params: { id: organization.id },
                }),
            },
          }
        : undefined;

  // Secondary and destructive actions go to the « … » menu (charter 5.1).
  const menuActions: ActionMenuAction[] = partial
    ? []
    : [
        ...(owner ? [{ id: 'edit', label: t.organization.edit }] : []),
        // The banner explains the state of the organisation first: its button is not this one.
        ...(changeRequest && !approved
          ? [
              {
                id: 'cancel-change',
                label: t.organization.answer.cancelChange,
                destructive: true,
              },
            ]
          : []),
        ...(isMember ? [{ id: 'leave', label: t.organization.leave, destructive: true }] : []),
        ...(requestPending
          ? [{ id: 'withdraw', label: t.organization.withdraw, destructive: true }]
          : []),
      ];
  function onMenuAction(action: string) {
    if (action === 'edit')
      router.push({ pathname: '/organizations/[id]/edit', params: { id: organization.id } });
    else if (action === 'cancel-change' && changeRequest) confirmCancelChange(changeRequest);
    else if (action === 'leave') confirmLeave();
    else if (action === 'withdraw') confirmWithdraw();
  }

  return (
    <DetailScreen
      testID="organization-detail"
      scrollToTopOn={error}
      {...pull}
      actionBar={actionBar}
      media={
        !partial && organization.photos.length > 0 ? (
          // Edge to edge: the container clips the outer hairline of the grid.
          <View style={{ overflow: 'hidden' }}>
            <PhotoGrid
              photos={organization.photos}
              columns={galleryColumns(organization.photos.length)}
              flush
              // The owner manages the photos in the edit form; anyone else may report one.
              onReport={
                owner
                  ? undefined
                  : (photo: Photo) => router.push(reportHref('photo', photo.id, organization.name))
              }
            />
          </View>
        ) : undefined
      }
      header={
        <View style={{ gap: spacing.lg }}>
          {error ? <Banner live message={error} /> : null}
          <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: spacing.md }}>
            <View style={{ flex: 1, gap: spacing.xs }}>
              <Text variant="title">{organization.name}</Text>
              <Text color="textMuted">
                {[organization.city, plural(t.organization.memberCount, organization.memberCount)]
                  .filter(Boolean)
                  .join(' · ')}
              </Text>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs }}>
                {partial ? null : (
                  <Badge tone="primary" label={enumLabel('OrganizationKind', organization.kind)} />
                )}
                {isMember ? (
                  <Badge tone="info" label={enumLabel('MembershipRole', membership.role)} />
                ) : null}
                {requestPending ? (
                  <Badge tone="info" icon="clock" label={t.organization.requested} />
                ) : null}
              </View>
            </View>
            {menuActions.length > 0 ? (
              <ActionMenu
                testID="organization-menu"
                label={format(t.organization.actionsA11y, { name: organization.name })}
                actions={menuActions}
                onAction={onMenuAction}
              />
            ) : null}
          </View>

          {situation ? (
            <Banner
              tone={situation.tone}
              title={situation.title}
              message={situation.message}
              action={situation.action ? situationActions[situation.action] : undefined}
            />
          ) : null}

          <Text>{organization.description || t.organization.noDescription}</Text>

          {isMember ? <Text color="textMuted">{t.organization.joined}</Text> : null}
          {requestPending ? <Text color="textMuted">{t.organization.requestedHint}</Text> : null}
          {requestDeclined && approved ? (
            <Text color="textMuted">{t.organization.declinedHint}</Text>
          ) : null}
        </View>
      }
    >
      <Stack.Screen options={{ title: organization.name }} />
      {partial ? (
        <View style={{ marginTop: spacing.xl }}>
          <InlineLoading />
        </View>
      ) : (
        <View style={{ gap: spacing.xl, marginTop: spacing.xl }}>
          <AddressSection organization={organization} />
          <ContactSection organization={organization} />

          <View>
            <SectionHeader first title={t.organization.educators} />
            <ListGroup>
              {organization.educators.map(({ user, role }) => (
                <ListRow
                  key={user.id}
                  title={user.displayName}
                  subtitle={enumLabel('MembershipRole', role)}
                  avatar={<Avatar name={user.displayName} photo={user} size="md" />}
                  accessibilityLabel={format(t.organization.educatorA11y, {
                    name: user.displayName,
                    role: enumLabel('MembershipRole', role),
                  })}
                  onPress={() => router.push({ pathname: '/users/[id]', params: { id: user.id } })}
                />
              ))}
            </ListGroup>
          </View>

          {approved ? (
            <View>
              <SectionHeader first title={t.organization.upcomingWalks} />
              {organization.upcomingWalks.length === 0 ? (
                <Text color="textMuted">{t.organization.noUpcomingWalks}</Text>
              ) : (
                <View style={{ gap: spacing.md }}>
                  {organization.upcomingWalks.map((walk) => (
                    <WalkCard
                      key={walk.id}
                      walk={walk}
                      onPress={() =>
                        router.push({ pathname: '/walks/[id]', params: { id: walk.id } })
                      }
                    />
                  ))}
                </View>
              )}
            </View>
          ) : null}
        </View>
      )}
    </DetailScreen>
  );
}
