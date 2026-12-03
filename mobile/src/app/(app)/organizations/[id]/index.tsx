import { Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Alert, Platform, View } from 'react-native';
import MapView, { Marker } from 'react-native-maps';

import { useGuardedRouter } from '@/lib/navigation';
import { errorMessage } from '@/api/errors';
import { useOrganization, useRemoveMembership, useRequestMembership } from '@/api/organizations';
import type { OrganizationDetail, Photo } from '@/api/types';
import {
  Avatar,
  Badge,
  Banner,
  Button,
  Card,
  ErrorState,
  Icon,
  InlineLoading,
  ListItem,
  SkeletonList,
  PhotoGrid,
  Screen,
  Text,
  WalkCard,
} from '@/components';
import { regionAround } from '@/lib/geo';
import { useRefetchOnFocus } from '@/lib/hooks';
import { mailtoUrl, openExternal, openMapsAt, telUrl, websiteUrl } from '@/lib/linking';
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

  if (organization.isPending) {
    return (
      <Screen scroll={false}>
        <SkeletonList shape="detail" count={1} testID="organization-skeleton" />
      </Screen>
    );
  }
  if (organization.isError) {
    return (
      <Screen scroll={false}>
        <ErrorState
          error={organization.error}
          notFoundTitle={t.organization.notFoundTitle}
          onRetry={() => organization.refetch()}
        />
      </Screen>
    );
  }
  return (
    <Screen edges={['left', 'right', 'bottom']}>
      <Stack.Screen options={{ title: t.organization.detailTitle }} />
      <OrganizationContent
        organization={organization.data}
        partial={organization.isPlaceholderData}
      />
    </Screen>
  );
}

/**
 * The address: the exact pin on a small fixed map, the label the owner wrote, and « Ouvrir dans
 * Plans » (the phone's maps app). Nothing at all when the owner gave neither point nor label.
 */
function AddressCard({ organization }: { organization: OrganizationDetail }) {
  const { colors, radii, dark } = useTheme();
  const { latitude, longitude, addressLabel } = organization;
  const point = latitude !== null && longitude !== null ? { latitude, longitude } : null;
  if (!point && !addressLabel) return null;
  const place = addressLabel ?? organization.name;

  return (
    <Card>
      <Text variant="heading">{t.organization.addressTitle}</Text>
      {point ? (
        <View style={{ height: 180, borderRadius: radii.md, overflow: 'hidden' }}>
          <MapView
            testID="organization-map"
            userInterfaceStyle={dark ? 'dark' : 'light'}
            accessibilityLabel={format(t.organization.addressMapA11y, { name: organization.name })}
            style={{ flex: 1 }}
            initialRegion={regionAround(point, 0.01)}
            scrollEnabled={false}
            zoomEnabled={false}
            rotateEnabled={false}
            pitchEnabled={false}
            toolbarEnabled={false}
          >
            <Marker coordinate={point} title={place} pinColor={colors.primary} />
          </MapView>
        </View>
      ) : null}
      {addressLabel ? <Text>{addressLabel}</Text> : null}
      {point ? (
        <Button
          label={
            Platform.OS === 'ios' ? t.organization.openInMaps : t.organization.openInMapsAndroid
          }
          variant="secondary"
          onPress={() => {
            void openMapsAt(point, place).then((opened) => {
              if (!opened) Alert.alert(t.organization.openInMapsFailed);
            });
          }}
        />
      ) : null}
    </Card>
  );
}

/**
 * The contact actions: call, open the website, write an e-mail. Each one appears only when the
 * owner filled the field, and hands over to the system (phone, browser, mail app).
 */
function ContactCard({ organization }: { organization: OrganizationDetail }) {
  const { colors, spacing } = useTheme();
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
    <View style={{ gap: spacing.sm }}>
      <Text variant="heading">{t.organization.contactTitle}</Text>
      <Card style={{ padding: 0, overflow: 'hidden', gap: 0 }}>
        {actions.map((action, index) => (
          <View
            key={action.key}
            style={index > 0 ? { borderTopWidth: 1, borderTopColor: colors.border } : undefined}
          >
            <ListItem
              title={action.title}
              subtitle={action.value}
              accessibilityLabel={action.a11y}
              right={<Icon name="chevron" size={16} color="textMuted" />}
              onPress={() => {
                void openExternal(action.url).then((opened) => {
                  if (!opened) Alert.alert(t.organization.contactOpenFailed);
                });
              }}
            />
          </View>
        ))}
      </Card>
    </View>
  );
}

/**
 * `partial`: the organisation is only what a list knew (`isPlaceholderData`): name, city,
 * description, status and member count. The kind, the photos, the address, the contact, the
 * educators, my membership (join, leave, edit…) and the walks wait for the page: a spinner stands
 * in for them.
 */
function OrganizationContent({
  organization,
  partial,
}: {
  organization: OrganizationDetail;
  partial: boolean;
}) {
  const router = useGuardedRouter();
  const { spacing } = useTheme();
  const request = useRequestMembership(organization.id);
  const remove = useRemoveMembership(organization.id);
  const [error, setError] = useState<string | null>(null);

  const membership = organization.myMembership;
  const approved = organization.status === 'Approved';
  const isMember = membership?.status === 'Accepted';
  const requestPending = membership?.status === 'Pending';
  const requestDeclined = membership?.status === 'Declined';
  const staff = isMember && (membership.role === 'Owner' || membership.role === 'Educator');
  const owner = isMember && membership.role === 'Owner';
  const onError = (e: unknown) => setError(errorMessage(e));

  function confirmWithdraw() {
    setError(null);
    Alert.alert(t.organization.withdrawTitle, t.organization.withdrawMessage, [
      { text: t.organization.keep, style: 'cancel' },
      {
        text: t.organization.withdraw,
        style: 'destructive',
        onPress: () => remove.mutate(membership!.id, { onError }),
      },
    ]);
  }

  function confirmLeave() {
    setError(null);
    Alert.alert(
      format(t.organization.leaveTitle, { name: organization.name }),
      t.organization.leaveMessage,
      [
        { text: t.organization.keep, style: 'cancel' },
        {
          text: t.organization.leaveConfirm,
          style: 'destructive',
          onPress: () => remove.mutate(membership!.id, { onError }),
        },
      ],
    );
  }

  return (
    <>
      {organization.status !== 'Approved' ? (
        <Banner
          tone={organization.status === 'Pending' ? 'warning' : 'danger'}
          message={t.organization.statusBanner[organization.status]}
        />
      ) : null}

      {!partial && organization.photos.length > 0 ? (
        <PhotoGrid
          photos={organization.photos}
          columns={galleryColumns(organization.photos.length)}
          // The owner manages the photos in the edit form; anyone else may report one.
          onReport={
            owner
              ? undefined
              : (photo: Photo) => router.push(reportHref('photo', photo.id, organization.name))
          }
        />
      ) : null}

      <View style={{ gap: spacing.xs }}>
        <Text variant="title">{organization.name}</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs }}>
          {partial ? null : (
            <Badge tone="primary" label={enumLabel('OrganizationKind', organization.kind)} />
          )}
        </View>
        <Text color="textMuted">
          {[organization.city, plural(t.organization.memberCount, organization.memberCount)]
            .filter(Boolean)
            .join(' · ')}
        </Text>
      </View>

      <Card>
        <Text>{organization.description || t.organization.noDescription}</Text>
      </Card>

      {partial ? (
        <InlineLoading />
      ) : (
        <>
          <AddressCard organization={organization} />
          <ContactCard organization={organization} />

          <Text variant="heading">{t.organization.educators}</Text>
          <Card style={{ padding: 0, overflow: 'hidden' }}>
            {organization.educators.map(({ user, role }) => (
              <ListItem
                key={user.id}
                title={user.displayName}
                subtitle={enumLabel('MembershipRole', role)}
                left={<Avatar name={user.displayName} photoUrl={user.photoUrl} />}
                accessibilityLabel={format(t.organization.educatorA11y, {
                  name: user.displayName,
                  role: enumLabel('MembershipRole', role),
                })}
                onPress={() => router.push({ pathname: '/users/[id]', params: { id: user.id } })}
              />
            ))}
          </Card>

          <Card>
            {isMember ? (
              <>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
                  <Text style={{ flex: 1 }}>{t.organization.joined}</Text>
                  <Badge tone="primary" label={enumLabel('MembershipRole', membership.role)} />
                </View>
                {staff ? (
                  <Button
                    label={t.organization.openMembers}
                    onPress={() =>
                      router.push({
                        pathname: '/organizations/[id]/members',
                        params: { id: organization.id },
                      })
                    }
                  />
                ) : null}
                {owner ? (
                  <Button
                    label={t.organization.edit}
                    variant="secondary"
                    onPress={() =>
                      router.push({
                        pathname: '/organizations/[id]/edit',
                        params: { id: organization.id },
                      })
                    }
                  />
                ) : null}
                <Button
                  label={t.organization.leave}
                  variant="secondary"
                  loading={remove.isPending}
                  onPress={confirmLeave}
                />
              </>
            ) : requestPending ? (
              <>
                <Badge tone="info" icon="clock" label={t.organization.requested} />
                <Text color="textMuted">{t.organization.requestedHint}</Text>
                <Button
                  label={t.organization.withdraw}
                  variant="secondary"
                  loading={remove.isPending}
                  onPress={confirmWithdraw}
                />
              </>
            ) : approved ? (
              <>
                {requestDeclined ? (
                  <Text color="textMuted">{t.organization.declinedHint}</Text>
                ) : null}
                <Button
                  label={t.organization.join}
                  loading={request.isPending}
                  onPress={() => {
                    setError(null);
                    request.mutate(undefined, { onError });
                  }}
                />
              </>
            ) : null}
            {error ? (
              <Text color="danger" accessibilityLiveRegion="polite">
                {error}
              </Text>
            ) : null}
          </Card>

          {approved ? (
            <View style={{ gap: spacing.md }}>
              <Text variant="heading">{t.organization.upcomingWalks}</Text>
              {organization.upcomingWalks.length === 0 ? (
                <Text color="textMuted">{t.organization.noUpcomingWalks}</Text>
              ) : (
                organization.upcomingWalks.map((walk) => (
                  <WalkCard
                    key={walk.id}
                    walk={walk}
                    onPress={() =>
                      router.push({ pathname: '/walks/[id]', params: { id: walk.id } })
                    }
                  />
                ))
              )}
            </View>
          ) : null}
        </>
      )}
    </>
  );
}
