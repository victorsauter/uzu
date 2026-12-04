import { useEffect, useState, type ReactNode } from 'react';
import {
  AccessibilityInfo,
  Animated,
  View,
  type DimensionValue,
  type ViewStyle,
} from 'react-native';

import { t } from '@/strings';
import { useTheme } from '@/theme';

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
        Animated.timing(opacity, { toValue: 0.45, duration: 800, useNativeDriver: true }),
        Animated.timing(opacity, { toValue: 1, duration: 800, useNativeDriver: true }),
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

/** Lines of text, the last one shorter. */
function Lines({ count, height = 14 }: { count: number; height?: number }) {
  const { spacing } = useTheme();
  return (
    <View style={{ gap: spacing.sm }}>
      {Array.from({ length: count }, (_, index) => (
        <Skeleton key={index} height={height} width={index === count - 1 ? '60%' : '100%'} />
      ))}
    </View>
  );
}

/** Shape of `WalkCard` and the other cards of a list (title, details, chips). */
function CardShape() {
  const { spacing } = useTheme();
  return (
    <Card>
      <Skeleton height={20} width="70%" />
      <Skeleton height={14} width="50%" />
      <Skeleton height={14} width="40%" />
      <View style={{ flexDirection: 'row', gap: spacing.sm, paddingTop: spacing.xs }}>
        <Skeleton height={24} width={72} radius="lg" />
        <Skeleton height={24} width={72} radius="lg" />
      </View>
    </Card>
  );
}

/** Shape of `ConversationRow`: avatar, title, last message. */
function ConversationRowShape() {
  const { spacing } = useTheme();
  return (
    <View
      style={{
        minHeight: 64,
        flexDirection: 'row',
        alignItems: 'center',
        gap: spacing.md,
        paddingHorizontal: spacing.lg,
        paddingVertical: spacing.sm,
      }}
    >
      <Skeleton circle height={44} />
      <View style={{ flex: 1, gap: spacing.sm }}>
        <Skeleton height={16} width="45%" />
        <Skeleton height={14} width="80%" />
      </View>
      <Skeleton height={12} width={28} />
    </View>
  );
}

/** Shape of `FeedCard` / `SouvenirCard`: author line, photo, text. */
function FeedCardShape() {
  const { spacing } = useTheme();
  return (
    <Card>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
        <Skeleton circle height={40} />
        <View style={{ flex: 1, gap: spacing.xs }}>
          <Skeleton height={14} width="40%" />
          <Skeleton height={12} width="25%" />
        </View>
      </View>
      <Skeleton height={180} radius="md" />
      <Lines count={2} />
    </Card>
  );
}

/** Shape of `DogCard`: photo, name, breed. */
function DogCardShape() {
  const { spacing } = useTheme();
  return (
    <Card style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
      <Skeleton circle height={56} />
      <View style={{ flex: 1, gap: spacing.sm }}>
        <Skeleton height={18} width="40%" />
        <Skeleton height={14} width="60%" />
      </View>
    </Card>
  );
}

/** Shape of `ListItem` (people, organizations, reports): avatar, title, subtitle. */
function ListItemShape() {
  const { spacing } = useTheme();
  return (
    <View
      style={{
        minHeight: 56,
        flexDirection: 'row',
        alignItems: 'center',
        gap: spacing.md,
        paddingVertical: spacing.sm,
      }}
    >
      <Skeleton circle height={40} />
      <View style={{ flex: 1, gap: spacing.sm }}>
        <Skeleton height={16} width="50%" />
        <Skeleton height={14} width="70%" />
      </View>
    </View>
  );
}

/** Shape of `ProfileHeader` (cover, avatar, name, figures). */
function ProfileHeaderShape() {
  const { spacing } = useTheme();
  return (
    <View style={{ gap: spacing.md }}>
      <Skeleton height={140} radius="lg" />
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
        <Skeleton circle height={64} />
        <View style={{ flex: 1, gap: spacing.sm }}>
          <Skeleton height={22} width="55%" />
          <Skeleton height={14} width="35%" />
        </View>
      </View>
      <View style={{ flexDirection: 'row', justifyContent: 'space-around' }}>
        <Skeleton height={32} width={56} />
        <Skeleton height={32} width={56} />
        <Skeleton height={32} width={56} />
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

/** Shape of a detail page: heading, a few lines and two cards. */
function DetailShape() {
  const { spacing } = useTheme();
  return (
    <View style={{ gap: spacing.lg }}>
      <View style={{ gap: spacing.sm }}>
        <Skeleton height={28} width="75%" />
        <Skeleton height={14} width="45%" />
      </View>
      <Lines count={3} />
      <CardShape />
      <CardShape />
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
