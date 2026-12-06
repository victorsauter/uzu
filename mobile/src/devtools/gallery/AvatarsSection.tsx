import type { ReactNode } from 'react';
import { View } from 'react-native';

import type { UserSummary } from '@/api/types';
import {
  Avatar,
  AvatarStack,
  Icon,
  SkeletonAvatar,
  SkeletonGroup,
  SkeletonList,
  SkeletonText,
  Text,
  type IconName,
  type SkeletonShape,
} from '@/components';
import {
  avatarSizes,
  iconSizes,
  rowHeights,
  ThemeProvider,
  typography,
  useTheme,
  type AvatarSize,
  type IconSize,
  type TypographyVariant,
} from '@/theme';

import { Section } from './Section';

const avatarNames = Object.keys(avatarSizes) as AvatarSize[];
const iconSizeNames = Object.keys(iconSizes) as IconSize[];
const textRoles = Object.keys(typography) as TypographyVariant[];

const iconNames: IconName[] = [
  'map',
  'tabMap',
  'tabFeed',
  'tabInbox',
  'tabProfile',
  'feed',
  'calendar',
  'conversations',
  'person',
  'paw',
  'pawFilled',
  'offline',
  'plus',
  'minus',
  'pin',
  'clock',
  'warning',
  'repeat',
  'info',
  'chevron',
  'chevronUp',
  'chevronDown',
  'list',
  'close',
  'check',
  'refresh',
  'search',
  'sliders',
  'more',
  'locate',
  'gift',
  'comment',
  'group',
  'photo',
  'house',
  'building',
  'school',
  'handRaised',
];

const shapes: SkeletonShape[] = [
  'card',
  'conversation',
  'feed',
  'dog',
  'listItem',
  'profileHeader',
  'profileDetail',
  'detail',
  'thread',
];

const people = ['Anna Roth', 'Ben Keller', 'Cleo Meier', 'Dora Frei', 'Emil Vogt'];
const users: UserSummary[] = people.map((displayName, index) => ({
  id: `gallery-user-${index}`,
  displayName,
  photoUrl: null,
  photoThumbnailUrl: null,
  photoPlaceholder: null,
}));

function Group({ title, note, children }: { title: string; note?: string; children: ReactNode }) {
  const { spacing } = useTheme();
  return (
    <View style={{ gap: spacing.sm }}>
      <View>
        <Text variant="subheading">{title}</Text>
        {note ? (
          <Text variant="caption" color="textMuted">
            {note}
          </Text>
        ) : null}
      </View>
      {children}
    </View>
  );
}

/** A drawing on the light page, then on the dark one, so that both palettes show at once. */
function LightAndDark({ id, children }: { id: string; children: ReactNode }) {
  const { spacing } = useTheme();
  return (
    <View style={{ gap: spacing.sm }}>
      {(['light', 'dark'] as const).map((scheme) => (
        <ThemeProvider key={scheme} scheme={scheme}>
          <Panel testID={`gallery-${id}-${scheme}`}>{children}</Panel>
        </ThemeProvider>
      ))}
    </View>
  );
}

function Panel({ children, testID }: { children: ReactNode; testID: string }) {
  const { colors, spacing, radii } = useTheme();
  return (
    <View
      testID={testID}
      style={{
        backgroundColor: colors.surface,
        borderRadius: radii.md,
        padding: spacing.md,
        gap: spacing.md,
      }}
    >
      {children}
    </View>
  );
}

/**
 * Avatar, AvatarStack, Icon and the skeleton shapes (charter 3.5, 4.11): every size name of both
 * scales, the fallbacks (initials on sand for a person, the paw on sand for a dog), the stack, and
 * the skeletons that use the same sizes and row heights. A photo needs a server: not drawn here.
 */
export function AvatarsSection() {
  const { spacing } = useTheme();
  const row = {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: spacing.md,
  } as const;
  return (
    <Section
      id="avatars"
      title="Avatars and icons"
      note="Avatar takes a name of avatarSizes, Icon a name of iconSizes. Skeletons draw the same sizes and row heights."
    >
      <View style={{ gap: spacing.xl }}>
        <Group title="Avatar, a person" note="Initials on sand: warm black in light, info in dark.">
          <LightAndDark id="avatar-person">
            <View style={row}>
              {avatarNames.map((size) => (
                <Avatar key={size} name="Marie Schmitt" size={size} />
              ))}
            </View>
          </LightAndDark>
        </Group>
        <Group title="Avatar, a dog" note="The paw in info on sand, whatever the name.">
          <LightAndDark id="avatar-dog">
            <View style={row}>
              {avatarNames.map((size) => (
                <Avatar key={size} name="Filou" kind="dog" size={size} />
              ))}
            </View>
          </LightAndDark>
        </Group>
        <Group
          title="Avatar, no name"
          note="A place or an organisation: its icon on sand; on a card, pass background surface. A walk discussion: the paw on fawn (background primary, foreground onPrimary)."
        >
          <LightAndDark id="avatar-nameless">
            <View style={row}>
              {avatarNames.map((size) => (
                <Avatar key={size} name="" placeholderIcon="building" size={size} />
              ))}
              <Avatar name="Marie Schmitt" size="md" background="surface" />
              <Avatar
                name=""
                placeholderIcon="paw"
                size="md"
                background="primary"
                foreground="onPrimary"
              />
            </View>
          </LightAndDark>
        </Group>
        <Group
          title="AvatarStack"
          note="Overlap, ring in the colour behind, « +N » bubble. One, three, five people, at xs, sm and md."
        >
          <LightAndDark id="avatar-stack">
            <View style={{ gap: spacing.md }}>
              {(['xs', 'sm', 'md'] as const).map((size) => (
                <View key={size} style={row}>
                  {[1, 3, 5].map((count) => (
                    <AvatarStack
                      key={count}
                      users={users.slice(0, count)}
                      size={size}
                      accessibilityLabel={`${count} personnes`}
                    />
                  ))}
                </View>
              ))}
            </View>
          </LightAndDark>
        </Group>
        <Group
          title="Icon"
          note="Every icon of the app at each size: sm 16, md 20, lg 24 (default), xl 32."
        >
          <View testID="gallery-icons" style={{ gap: spacing.sm }}>
            {iconSizeNames.map((size) => (
              <View key={size} style={{ gap: spacing.xs }}>
                <Text variant="captionStrong" color="textMuted">
                  {`${size} · ${iconSizes[size]}`}
                </Text>
                <View style={row}>
                  {iconNames.map((name) => (
                    <Icon key={name} name={name} size={size} />
                  ))}
                </View>
              </View>
            ))}
          </View>
        </Group>
        <Group
          title="Skeleton, avatars and text"
          note="A circle per avatar size; a line per type role, as high as the role's line."
        >
          <SkeletonGroup testID="gallery-skeleton-parts">
            <View style={{ gap: spacing.md }}>
              <View style={row}>
                {avatarNames.map((size) => (
                  <SkeletonAvatar key={size} size={size} />
                ))}
              </View>
              {textRoles.map((variant) => (
                <SkeletonText key={variant} variant={variant} width="70%" />
              ))}
            </View>
          </SkeletonGroup>
        </Group>
        <Group
          title="Skeleton, rows and cards"
          note={`Rows of rowHeights (${rowHeights.md} and ${rowHeights.lg}); the other shapes use avatar md, lg and xl.`}
        >
          <View style={{ gap: spacing.lg }}>
            {shapes.map((shape) => (
              <View key={shape} style={{ gap: spacing.xs }}>
                <Text variant="captionStrong" color="textMuted">
                  {shape}
                </Text>
                <SkeletonList shape={shape} count={1} testID={`gallery-skeleton-${shape}`} />
              </View>
            ))}
          </View>
        </Group>
      </View>
    </Section>
  );
}
