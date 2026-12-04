import { useEffect, useState, type ReactNode } from 'react';
import {
  AccessibilityInfo,
  Animated,
  View,
  type DimensionValue,
  type ViewStyle,
} from 'react-native';

import { t } from '@/strings';
import {
  avatarSizes,
  badgeSizes,
  rowHeights,
  skeletonPulse,
  typography,
  useTheme,
  type AvatarSize,
  type TypographyVariant,
} from '@/theme';

import { Card } from './Card';

/**
 * « Réduire les animations » is on (`null` until the system has answered, so that nothing moves
 * before the setting is known).
 */
export function useReduceMotion(): boolean | null {
  const [reduced, setReduced] = useState<boolean | null>(null);
  useEffect(() => {
    let active = true;
    void AccessibilityInfo.isReduceMotionEnabled?.()
      .then((enabled) => {
        if (active) setReduced(Boolean(enabled));
      })
      .catch(() => {
        if (active) setReduced(false);
      });
    const subscription = AccessibilityInfo.addEventListener?.('reduceMotionChanged', setReduced);
    return () => {
      active = false;
      subscription?.remove();
    };
  }, []);
  return reduced;
}

export interface SkeletonGroupProps {
  children: ReactNode;
  style?: ViewStyle;
  testID?: string;
}

/**
 * Container of placeholder blocks, shown only while there is no data at all to show (never over
 * content, never during a background refresh). It is announced once as « Chargement en cours »
 * (like `LoadingState`); the blocks inside are hidden from the screen reader. All the blocks pulse
 * together (one opacity animation on the native driver), or stay still with « Réduire les
 * animations ».
 */
export function SkeletonGroup({ children, style, testID = 'skeleton' }: SkeletonGroupProps) {
  const reduceMotion = useReduceMotion();
  const [opacity] = useState(() => new Animated.Value(1));
  useEffect(() => {
    if (reduceMotion !== false) {
      opacity.setValue(1);
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(opacity, {
          toValue: skeletonPulse.low,
          duration: skeletonPulse.duration,
          useNativeDriver: true,
        }),
        Animated.timing(opacity, {
          toValue: 1,
          duration: skeletonPulse.duration,
          useNativeDriver: true,
        }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [reduceMotion, opacity]);

  return (
    <View
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={t.a11y.loading}
      testID={testID}
      style={style}
    >
      <Animated.View
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        style={{ opacity }}
      >
        {children}
      </Animated.View>
    </View>
  );
}

export interface SkeletonProps {
  width?: DimensionValue;
  height?: number;
  /** Fully round (an avatar). */
  circle?: boolean;
  /** Corner radius, from the theme (default `sm`). */
  radius?: 'sm' | 'md' | 'lg';
  style?: ViewStyle;
}

/** One placeholder block: a rounded rectangle in the muted surface colour of the theme. */
export function Skeleton({
  width = '100%',
  height = 14,
  circle,
  radius = 'sm',
  style,
}: SkeletonProps) {
  const { colors, radii } = useTheme();
  return (
    <View
      testID="skeleton-block"
      style={[
        {
          width: circle ? height : width,
          height,
          borderRadius: circle ? radii.pill : radii[radius],
          backgroundColor: colors.surfaceMuted,
        },
        style,
      ]}
    />
  );
}

/** Placeholder of an avatar: a circle of the same size name as the real `Avatar`. */
export function SkeletonAvatar({ size = 'md' }: { size?: AvatarSize }) {
  return <Skeleton circle height={avatarSizes[size]} style={{ flexShrink: 0 }} />;
}

/**
 * Placeholder of one line of text in a type role: it takes the line height of the role, with the bar
 * as tall as the font centred in it, so that the layout does not jump when the text arrives.
 */
export function SkeletonText({
  variant = 'body',
  width = '100%',
}: {
  variant?: TypographyVariant;
  width?: DimensionValue;
}) {
  const { fontSize, lineHeight } = typography[variant];
  return (
    <View style={{ height: lineHeight, justifyContent: 'center' }}>
      <Skeleton height={fontSize} width={width} />
    </View>
  );
}

/** Lines of text of a role, the last one shorter. */
function Lines({ count, variant = 'body' }: { count: number; variant?: TypographyVariant }) {
  return (
    <View>
      {Array.from({ length: count }, (_, index) => (
        <SkeletonText key={index} variant={variant} width={index === count - 1 ? '60%' : '100%'} />
      ))}
    </View>
  );
}

/** Shape of `WalkCard` and the other cards of a list (title, details, chips). */
function CardShape() {
  const { spacing } = useTheme();
  return (
    <Card>
      <SkeletonText variant="subheading" width="70%" />
      <SkeletonText variant="caption" width="50%" />
      <SkeletonText variant="caption" width="40%" />
      <View style={{ flexDirection: 'row', gap: spacing.sm, paddingTop: spacing.xs }}>
        <Skeleton height={badgeSizes.badge} width={72} radius="lg" />
        <Skeleton height={badgeSizes.badge} width={72} radius="lg" />
      </View>
    </Card>
  );
}

/** Shape of `ConversationRow`: avatar `md`, title, last message, time; a row of `rowHeights.lg`. */
function ConversationRowShape() {
  const { spacing } = useTheme();
  return (
    <View
      style={{
        minHeight: rowHeights.lg,
        flexDirection: 'row',
        alignItems: 'center',
        gap: spacing.md,
        paddingHorizontal: spacing.lg,
        paddingVertical: spacing.sm,
      }}
    >
      <SkeletonAvatar size="md" />
      <View style={{ flex: 1 }}>
        <SkeletonText variant="subheading" width="45%" />
        <SkeletonText variant="caption" width="80%" />
      </View>
      <Skeleton height={typography.caption.fontSize} width={28} />
    </View>
  );
}

/** Shape of `FeedCard` / `SouvenirCard`: author line (avatar `md`), photo, text. */
function FeedCardShape() {
  const { spacing } = useTheme();
  return (
    <Card>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
        <SkeletonAvatar size="md" />
        <View style={{ flex: 1 }}>
          <SkeletonText variant="label" width="40%" />
          <SkeletonText variant="caption" width="25%" />
        </View>
      </View>
      <Skeleton height={180} radius="md" />
      <Lines count={2} />
    </Card>
  );
}

/** Shape of `DogCard`: avatar `lg`, name, breed. */
function DogCardShape() {
  const { spacing } = useTheme();
  return (
    <Card style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
      <SkeletonAvatar size="lg" />
      <View style={{ flex: 1 }}>
        <SkeletonText variant="subheading" width="40%" />
        <SkeletonText variant="body" width="60%" />
      </View>
    </Card>
  );
}

/** Shape of `ListItem` (people, organizations, reports): avatar `md`, title, subtitle; a row of `rowHeights.lg`. */
function ListItemShape() {
  const { spacing } = useTheme();
  return (
    <View
      style={{
        minHeight: rowHeights.lg,
        flexDirection: 'row',
        alignItems: 'center',
        gap: spacing.md,
        paddingVertical: spacing.sm,
      }}
    >
      <SkeletonAvatar size="md" />
      <View style={{ flex: 1 }}>
        <SkeletonText variant="subheading" width="50%" />
        <SkeletonText variant="caption" width="70%" />
      </View>
    </View>
  );
}

/** Shape of `ProfileHeader` (cover, avatar `xl`, name, figures). */
function ProfileHeaderShape() {
  const { spacing } = useTheme();
  return (
    <View style={{ gap: spacing.md }}>
      <Skeleton height={140} radius="lg" />
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
        <SkeletonAvatar size="xl" />
        <View style={{ flex: 1 }}>
          <SkeletonText variant="heading" width="55%" />
          <SkeletonText variant="caption" width="35%" />
        </View>
      </View>
      <View style={{ flexDirection: 'row', justifyContent: 'space-around' }}>
        <SkeletonText variant="heading" width={56} />
        <SkeletonText variant="heading" width={56} />
        <SkeletonText variant="heading" width={56} />
      </View>
    </View>
  );
}

/** Shape of a profile page (member, dog): the header, a few lines, a card. */
function ProfileDetailShape() {
  const { spacing } = useTheme();
  return (
    <View style={{ gap: spacing.lg }}>
      <ProfileHeaderShape />
      <Lines count={3} />
      <DogCardShape />
    </View>
  );
}

/** Shape of a detail page: title, a few lines and two cards. */
function DetailShape() {
  const { spacing } = useTheme();
  return (
    <View style={{ gap: spacing.lg }}>
      <View>
        <SkeletonText variant="title" width="75%" />
        <SkeletonText variant="caption" width="45%" />
      </View>
      <Lines count={3} />
      <CardShape />
      <CardShape />
    </View>
  );
}

/** Shape of the thread (`MessageThread`): one message of someone else (avatar `sm`, a bubble) and one of mine. */
function ThreadShape() {
  const { spacing } = useTheme();
  return (
    <View style={{ gap: spacing.md, padding: spacing.lg }}>
      <View style={{ flexDirection: 'row', gap: spacing.sm, paddingRight: spacing.xxl * 2 }}>
        <SkeletonAvatar size="sm" />
        <View style={{ flex: 1 }}>
          <Skeleton height={typography.body.lineHeight * 2 + spacing.md} radius="lg" />
        </View>
      </View>
      <View style={{ alignItems: 'flex-end', paddingLeft: spacing.xxl * 2 }}>
        <Skeleton height={typography.body.lineHeight + spacing.md} width="70%" radius="lg" />
      </View>
    </View>
  );
}

const SHAPES = {
  card: CardShape,
  conversation: ConversationRowShape,
  feed: FeedCardShape,
  dog: DogCardShape,
  listItem: ListItemShape,
  profileHeader: ProfileHeaderShape,
  profileDetail: ProfileDetailShape,
  detail: DetailShape,
  thread: ThreadShape,
} as const;

export type SkeletonShape = keyof typeof SHAPES;

export interface SkeletonListProps {
  /** What each placeholder looks like: the real component it stands for. */
  shape: SkeletonShape;
  /** How many placeholders (default 4; 1 is enough for a detail). */
  count?: number;
  /** Space between them (default `md`). */
  gap?: number;
  testID?: string;
  style?: ViewStyle;
}

/**
 * Placeholders with the shape of the final layout, in place of a full-screen `LoadingState`,
 * while a list or a detail has no data at all. See `SkeletonGroup` for the accessibility and the
 * motion rules.
 */
export function SkeletonList({ shape, count = 4, gap, testID, style }: SkeletonListProps) {
  const { spacing } = useTheme();
  const Shape = SHAPES[shape];
  return (
    <SkeletonGroup testID={testID} style={style}>
      <View style={{ gap: gap ?? spacing.md }}>
        {Array.from({ length: count }, (_, index) => (
          <Shape key={index} />
        ))}
      </View>
    </SkeletonGroup>
  );
}
