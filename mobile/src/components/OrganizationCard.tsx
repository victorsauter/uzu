import { View } from 'react-native';

import { useIntentPrefetch } from '@/api/prefetch';
import type { MyMembership, OrganizationSummary } from '@/api/types';
import { stateBadge } from '@/lib/adminOrganizations';
import { enumLabel, plural, t } from '@/strings';
import { useLineLimit, useTheme } from '@/theme';

import { Badge } from './Badge';
import { Card } from './Card';
import { Text } from './Text';

export interface OrganizationCardProps {
  organization: OrganizationSummary;
  /** My membership: shows my role, and « Demande envoyée » while pending. */
  membership?: MyMembership;
  /**
   * When it was approved first (`GET /me/organizations`): tells a withdrawn approval from a refusal.
   * A list saved on the phone by an earlier version has none: « Refusée », as before.
   */
  approvedAt?: string | null;
  onPress: () => void;
}

/** An organisation in a list: name, city, member count, my role and what is pending. */
export function OrganizationCard({
  organization,
  membership,
  approvedAt = null,
  onPress,
}: OrganizationCardProps) {
  const { spacing } = useTheme();
  const intent = useIntentPrefetch();
  const titleLines = useLineLimit(2);
  const details = [organization.city, plural(t.organization.memberCount, organization.memberCount)]
    .filter(Boolean)
    .join(' · ');
  const requestPending = membership?.status === 'Pending';
  const organizationStatus = organization.status !== 'Approved' ? organization.status : null;
  const statusLabel =
    organizationStatus === 'Pending'
      ? t.organization.pendingBadge
      : organizationStatus && stateBadge({ status: organizationStatus, approvedAt }).label;
  const role =
    membership?.status === 'Accepted' ? enumLabel('MembershipRole', membership.role) : null;

  const badges = [
    role ? <Badge key="role" tone="primary" label={role} /> : null,
    statusLabel ? (
      <Badge
        key="status"
        tone={organizationStatus === 'Pending' ? 'info' : 'danger'}
        icon={organizationStatus === 'Pending' ? 'clock' : undefined}
        label={statusLabel}
      />
    ) : null,
    requestPending ? (
      <Badge key="request" tone="info" icon="clock" label={t.organization.requestBadge} />
    ) : null,
  ].filter(Boolean);

  const summary = [
    organization.name,
    details,
    role,
    statusLabel,
    requestPending ? t.organization.requestBadge : null,
  ]
    .filter(Boolean)
    .join(', ');

  return (
    <Card
      onPress={onPress}
      onPressIn={() => intent.organization(organization.id)}
      accessibilityLabel={summary}
    >
      <Text variant="subheading" numberOfLines={titleLines}>
        {organization.name}
      </Text>
      <Text variant="caption" color="textMuted">
        {details}
      </Text>
      {badges.length > 0 ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs }}>{badges}</View>
      ) : null}
    </Card>
  );
}
