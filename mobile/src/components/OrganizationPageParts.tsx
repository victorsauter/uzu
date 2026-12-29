import type { ReactNode } from 'react';
import { Alert, View } from 'react-native';

import type { OrganizationDetail, Photo } from '@/api/types';
import { regionAround } from '@/lib/geo';
import { mailtoUrl, openExternal, openMapsAt, telUrl, websiteUrl } from '@/lib/linking';
import { organizationStyle } from '@/lib/mapKinds';
import { format, plural, t } from '@/strings';
import { useTheme } from '@/theme';

import { BadgeLine, type BadgeText } from './BadgeLine';
import { Button } from './Button';
import { Card } from './Card';
import { ListGroup } from './ListGroup';
import { ListRow } from './ListRow';
import { PinMarker } from './MapPin';
import { PhotoGrid } from './PhotoGrid';
import { SectionHeader } from './SectionHeader';
import { StyledMapView } from './StyledMapView';
import { Text } from './Text';

/**
 * The blocks of the page of an organisation, for its public page (`organizations/[id]/index.tsx`) and
 * for the administration (V2 §4.14, mock-ups A4 and A7): an administrator decides on exactly what a
 * visitor sees.
 */

export interface OrganizationHeaderProps {
  organization: Pick<OrganizationDetail, 'name' | 'city' | 'memberCount'>;
  badges: readonly BadgeText[];
  /** The « … » menu, at the right of the name. */
  children?: ReactNode;
}

/** The name, « commune · N membres », then the badges. */
export function OrganizationHeader({ organization, badges, children }: OrganizationHeaderProps) {
  const { spacing } = useTheme();
  const { name, city, memberCount } = organization;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: spacing.md }}>
      <View style={{ flex: 1, gap: spacing.xs }}>
        <Text variant="title">{name}</Text>
        <Text color="textMuted">
          {[city, plural(t.organization.memberCount, memberCount)].filter(Boolean).join(' · ')}
        </Text>
        <BadgeLine badges={badges} />
      </View>
      {children}
    </View>
  );
}

/** One photo large, two side by side, more in a grid of three. */
const galleryColumns = (count: number) => (count === 1 ? 1 : count === 2 ? 2 : 3);

/** The photos, edge to edge at the top of the page: the container clips the outer hairline of the grid. */
export function OrganizationGallery({
  photos,
  onReport,
}: {
  photos: readonly Photo[];
  /** Reports a photo from the viewer; without it, the viewer does not offer it. */
  onReport?: (photo: Photo) => void;
}) {
  return (
    <View style={{ overflow: 'hidden' }}>
      <PhotoGrid
        photos={photos}
        columns={galleryColumns(photos.length)}
        flush
        onReport={onReport}
      />
    </View>
  );
}

export type OrganizationAddressProps = Pick<
  OrganizationDetail,
  'name' | 'kind' | 'latitude' | 'longitude' | 'addressLabel'
>;

/**
 * The address: the exact pin on a small fixed map, the label the owner wrote, and « Itinéraire » (the
 * phone's maps app). Nothing at all when the owner gave neither point nor label.
 */
export function OrganizationAddress({
  name,
  kind,
  latitude,
  longitude,
  addressLabel,
}: OrganizationAddressProps) {
  const { radii, spacing, mapPicker } = useTheme();
  const point = latitude !== null && longitude !== null ? { latitude, longitude } : null;
  if (!point && !addressLabel) return null;
  const place = addressLabel ?? name;

  return (
    <View>
      <SectionHeader first title={t.organization.addressTitle} />
      <Card style={{ gap: spacing.md }}>
        {point ? (
          <View style={{ height: mapPicker.height, borderRadius: radii.md, overflow: 'hidden' }}>
            <StyledMapView
              testID="organization-map"
              // The point may move while the page is open: the region is only read when the map appears.
              key={`${point.latitude},${point.longitude}`}
              accessibilityLabel={format(t.organization.addressMapA11y, { name })}
              style={{ flex: 1 }}
              initialRegion={regionAround(point, 0.01)}
              scrollEnabled={false}
              zoomEnabled={false}
              rotateEnabled={false}
              pitchEnabled={false}
            >
              <PinMarker
                kind={organizationStyle(kind)}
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
            label={t.organization.openInMaps}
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

export type OrganizationContactProps = Pick<
  OrganizationDetail,
  'phone' | 'website' | 'publicEmail'
>;

/**
 * Call, open the website, write an e-mail: the rows of one grouped list. Each one appears only when
 * the owner filled the field, and hands over to the system (phone, browser, mail app).
 */
export function OrganizationContact(contact: OrganizationContactProps) {
  const phone = contact.phone?.trim();
  const website = contact.website?.trim();
  const email = contact.publicEmail?.trim();
  const phoneUrl = phone ? telUrl(phone) : null;
  const siteUrl = website ? websiteUrl(website) : null;

  const actions: { title: string; value: string; a11y: string; url: string }[] = [];
  if (phone && phoneUrl) {
    actions.push({
      title: t.organization.call,
      value: phone,
      a11y: format(t.organization.callA11y, { phone }),
      url: phoneUrl,
    });
  }
  if (website && siteUrl) {
    actions.push({
      title: t.organization.openWebsite,
      value: website,
      a11y: format(t.organization.openWebsiteA11y, { website }),
      url: siteUrl,
    });
  }
  if (email) {
    actions.push({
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
            key={action.url}
            size="lg"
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
