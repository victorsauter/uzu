import { View } from 'react-native';

import type {
  AdminChangeRequest,
  AdminOrganization,
  OrganizationChangeRequest,
  UserSummary,
} from '@/api/types';
import {
  askedLines,
  besideStateBadges,
  earlierRequestTexts,
  lastEventText,
  requestBadge,
  stateBadge,
  waitingSinceText,
  type BadgeText,
} from '@/lib/adminOrganizations';
import { formatSince } from '@/lib/dates';
import { organizationStyle } from '@/lib/mapKinds';
import { useGuardedRouter } from '@/lib/navigation';
import { enumLabel, format, t } from '@/strings';
import { useTheme } from '@/theme';

import { Avatar } from './Avatar';
import { Badge } from './Badge';
import { useListGroupPosition } from './ListGroup';
import { ListRow } from './ListRow';
import { Text } from './Text';

/** Badges side by side, 4 apart, on as many lines as they need (charter 4.5). */
export function BadgeLine({ badges }: { badges: readonly BadgeText[] }) {
  const { spacing } = useTheme();
  if (badges.length === 0) return null;
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs }}>
      {badges.map((badge) => (
        <Badge key={badge.label} {...badge} />
      ))}
    </View>
  );
}

/** One line of `caption` per fact, then the badges (charter 4.8), and the same read as one label. */
function OrganizationRow({
  name,
  kind,
  lines,
  badges = [],
  onPress,
}: {
  name: string;
  kind: AdminOrganization['kind'];
  /** The first one is the subtitle of the row. */
  lines: readonly string[];
  badges?: readonly BadgeText[];
  onPress: () => void;
}) {
  const { spacing } = useTheme();
  const [subtitle, ...rest] = lines;
  return (
    <ListRow
      icon={organizationStyle(kind).glyph}
      iconColor="primary"
      title={name}
      titleLines={2}
      subtitle={subtitle}
      // « Nouveau nom : … » holds up to 80 characters, whose end can tell two names apart.
      subtitleLines={4}
      below={
        <>
          {rest.map((line) => (
            <Text key={line} variant="caption" color="textMuted">
              {line}
            </Text>
          ))}
          {badges.length > 0 ? (
            <View style={{ marginTop: spacing.xs }}>
              <BadgeLine badges={badges} />
            </View>
          ) : null}
        </>
      }
      accessibilityLabel={[name, ...lines, ...badges.map((badge) => badge.label)].join(', ')}
      onPress={onPress}
    />
  );
}

export interface AdminOrganizationRowProps {
  organization: AdminOrganization;
  /**
   * `waiting`: a row of « À valider », with who runs it and when it was sent (A2). `event`: a row of
   * the other filters, with its state and the last thing that happened to it (A3).
   */
  variant: 'waiting' | 'event';
  onPress: () => void;
}

/** One organisation in the lists of the administration (mock-ups A2 and A3). */
export function AdminOrganizationRow({
  organization,
  variant,
  onPress,
}: AdminOrganizationRowProps) {
  const waiting = variant === 'waiting';
  const { name, kind, city, owner } = organization;
  const facts = [enumLabel('OrganizationKind', kind), city, waiting ? owner?.displayName : null];
  return (
    <OrganizationRow
      name={name}
      kind={kind}
      lines={[
        facts.filter(Boolean).join(' · '),
        waiting ? waitingSinceText(organization) : lastEventText(organization),
      ]}
      badges={[...(waiting ? [] : [stateBadge(organization)]), ...besideStateBadges(organization)]}
      onPress={onPress}
    />
  );
}

/** One request in « Changements demandés » (A2): what is asked, who asked and when. */
export function AdminChangeRequestRow({
  request,
  onPress,
}: {
  request: AdminChangeRequest;
  onPress: () => void;
}) {
  const who = request.requestedBy?.displayName ?? t.adminOrganizations.deletedAccount;
  return (
    <OrganizationRow
      name={request.organization.name}
      kind={request.organization.kind}
      lines={[...askedLines(request), `${who} · ${formatSince(request.createdAt)}`]}
      onPress={onPress}
    />
  );
}

/** Who created, runs or asked: opens their profile. A deleted account has none, and says so. */
export function AdminPersonRow({ user, subtitle }: { user: UserSummary | null; subtitle: string }) {
  const router = useGuardedRouter();
  const avatar = (
    <Avatar name={user?.displayName ?? ''} photo={user ?? undefined} size="md" decorative />
  );
  if (!user) {
    return (
      <ListRow title={t.adminOrganizations.deletedAccount} subtitle={subtitle} avatar={avatar} />
    );
  }
  const open = format(t.adminOrganizations.openProfile, { name: user.displayName });
  return (
    <ListRow
      title={user.displayName}
      subtitle={subtitle}
      avatar={avatar}
      accessibilityLabel={`${open}, ${subtitle}`}
      onPress={() => router.push({ pathname: '/users/[id]', params: { id: user.id } })}
    />
  );
}

/**
 * An earlier request of the same organisation (charter 4.8, A5): what was asked, when, the reason of
 * a refusal, then the answer. Not pressable: all it knows is on it.
 */
export function EarlierRequestRow({ request }: { request: OrganizationChangeRequest }) {
  const { colors, spacing, borderWidths } = useTheme();
  const { first } = useListGroupPosition();
  const { asked, when, reason } = earlierRequestTexts(request);
  const badge = requestBadge(request.status);
  return (
    <View
      testID="earlier-request"
      accessible
      accessibilityLabel={[asked, when, reason, badge.label].filter(Boolean).join(', ')}
      style={{ paddingVertical: spacing.md, paddingHorizontal: spacing.lg, gap: spacing.xs }}
    >
      {first ? null : (
        <View
          pointerEvents="none"
          style={{
            position: 'absolute',
            top: 0,
            right: 0,
            left: spacing.lg,
            height: borderWidths.hairline,
            backgroundColor: colors.border,
          }}
        />
      )}
      <View>
        <Text variant="label">{asked}</Text>
        <Text variant="caption" color="textMuted">
          {when}
        </Text>
      </View>
      {reason ? <Text variant="detail">{reason}</Text> : null}
      <BadgeLine badges={[badge]} />
    </View>
  );
}
