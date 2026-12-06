import { useState, type ReactNode } from 'react';
import {
  ScrollView,
  View,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import Animated, { useReducedMotion } from 'react-native-reanimated';

import { haptics } from '@/lib/haptics';
import { hitSlopFor } from '@/lib/touchTarget';
import { useTheme, type ColorTokens } from '@/theme';

import { CountBadge } from './CountBadge';
import { Icon, type IconName } from './Icon';
import { Material } from './Material';
import { PressableScale } from './PressableScale';
import { Text } from './Text';

/**
 * The four chips of the charter (4.4):
 * - `filter` (36): a filter or a quick choice on a surface of the screen;
 * - `choice` (36): a choice of a form, with a check when selected, in a row of 44;
 * - `floating` (44): on the map material, tinted when selected;
 * - `tag` (28): a label, not a button (the highlights of a candidate);
 * - `dog` (32): the dog tag of a post's reaction row (mock-up M-Fil): a `surfaceMuted` capsule with a 24 thumbnail and a 14 / 600 label;
 * - `interest` (28): the interest of a member, not a button: a quiet `surfaceMuted` capsule, label 13 / 600.
 */
export type ChipKind = 'filter' | 'choice' | 'floating' | 'tag' | 'interest' | 'dog';

export interface ChipFaceProps {
  label: string;
  kind?: ChipKind;
  /** Selected: warm-black fill in light, `pro` in dark (floating: tinted). Not for a `tag`. */
  selected?: boolean;
  /** A muted fill and label, never a lowered opacity. */
  disabled?: boolean;
  /** Icon of 20 before the label. A selected `choice` chip shows its check instead. */
  icon?: IconName;
  /** Anything drawn before the label: the mark of a map family, the thumbnail of a dog tag. */
  leading?: ReactNode;
  /** Icon at the end: the chevron of a pill that opens a menu. */
  trailingIcon?: IconName;
  /** A count after the label (the number of active filters); nothing at 0. */
  count?: number;
  /** Test ID of the count: it has no label of its own, the chip's label says it. */
  countTestID?: string;
  /** Gap between the icon and the label, when the screen's mock-up draws it wider than `spacing.xs`. */
  gap?: number;
  /** Horizontal padding, when the screen's mock-up draws it other than the 12 / 16 of the charter. */
  paddingHorizontal?: number;
  testID?: string;
}

/** Fill and label of a chip that is not floating, by state. */
function chipColors(
  kind: ChipKind,
  selected: boolean,
  disabled: boolean,
): { background: keyof ColorTokens; label: keyof ColorTokens } {
  if (kind === 'tag') return { background: 'primarySoft', label: 'text' };
  if (kind === 'interest' || kind === 'dog') return { background: 'surfaceMuted', label: 'text' };
  if (disabled) return { background: 'surfaceMuted', label: 'textMuted' };
  if (selected) return { background: 'pro', label: 'onPro' };
  return { background: 'surfaceMuted', label: 'text' };
}

/** The colour of the label and icons, also the tint of the Android ripple. */
function chipLabelColor(kind: ChipKind, selected: boolean, disabled: boolean): keyof ColorTokens {
  if (kind === 'floating') return disabled ? 'textMuted' : selected ? 'onPrimary' : 'text';
  return chipColors(kind, selected, disabled).label;
}

/**
 * What a chip looks like, without the touch: `Chip` wraps it in a press target, and a control that
 * opens a menu of its own (`MenuPill`) draws it inside its own target.
 */
export function ChipFace({
  label,
  kind = 'filter',
  selected = false,
  disabled = false,
  icon,
  leading,
  trailingIcon,
  count,
  countTestID,
  gap,
  paddingHorizontal,
  testID,
}: ChipFaceProps) {
  const {
    colors,
    radii,
    spacing,
    controlHeights,
    dogTag,
    postCard,
    buttonLabels,
    motion,
    profileLayout,
    walkForm,
  } = useTheme();
  const reducedMotion = useReducedMotion();
  const floating = kind === 'floating';
  const palette = chipColors(kind, selected, disabled);
  const labelColor = chipLabelColor(kind, selected, disabled);
  const height =
    kind === 'filter' || kind === 'choice'
      ? controlHeights.sm
      : kind === 'dog'
        ? postCard.tag.height
        : kind === 'tag' || kind === 'interest'
          ? dogTag.height
          : controlHeights.md;
  const interest = kind === 'interest';
  const dogChip = kind === 'dog';
  const choice = kind === 'choice';
  const showsCheck = choice && selected;
  const shownIcon: IconName | undefined = showsCheck ? 'checkChip' : icon;
  const hasLeading = Boolean(leading);

  const layout = {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: gap ?? (dogChip ? postCard.tag.gap : choice ? walkForm.choiceChip.gap : spacing.xs),
    minHeight: height,
    paddingVertical: spacing.xs,
    paddingLeft: interest
      ? profileLayout.interestTagPadding
      : dogChip
        ? postCard.tag.paddingLeft
        : choice
          ? (paddingHorizontal ?? walkForm.choiceChip.paddingHorizontal)
          : (paddingHorizontal ?? (hasLeading ? spacing.xs : shownIcon ? spacing.md : spacing.lg)),
    paddingRight: interest
      ? profileLayout.interestTagPadding
      : dogChip
        ? postCard.tag.paddingRight
        : choice
          ? (paddingHorizontal ?? walkForm.choiceChip.paddingHorizontal)
          : (paddingHorizontal ?? (trailingIcon || count ? spacing.md : spacing.lg)),
    borderRadius: floating ? controlHeights.md / 2 : radii.pill,
  } as const;

  const content = (
    <>
      {leading}
      {shownIcon ? (
        <Icon name={shownIcon} size={showsCheck ? 'sm' : 'md'} color={labelColor} />
      ) : null}
      <Text
        variant={interest ? 'captionStrong' : 'label'}
        color={labelColor}
        style={[
          { flexShrink: 1 },
          dogChip ? buttonLabels.sm : null,
          choice ? walkForm.choiceChip.label : null,
        ]}
      >
        {label}
      </Text>
      {count !== undefined && count > 0 ? (
        <View
          testID={countTestID}
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
        >
          <CountBadge count={count} tone="primary" accessibilityLabel={String(count)} />
        </View>
      ) : null}
      {trailingIcon ? <Icon name={trailingIcon} size="sm" color={labelColor} /> : null}
    </>
  );

  if (floating) {
    return (
      <Material tinted={selected && !disabled} testID={testID} style={layout}>
        {content}
      </Material>
    );
  }

  return (
    <Animated.View
      testID={testID}
      style={[
        layout,
        {
          backgroundColor: colors[palette.background],
          // The fill changes state in `motion.durations.fast`, at once with « Réduire les animations ».
          transitionProperty: 'backgroundColor',
          transitionDuration: reducedMotion ? 0 : motion.durations.fast,
        },
      ]}
    >
      {content}
    </Animated.View>
  );
}

export interface ChipProps extends Omit<ChipFaceProps, 'testID'> {
  /** Without `onPress` and with `kind="tag"`, the chip is a label, not a button. */
  onPress?: () => void;
  /** `radio` inside a single choice, `checkbox` inside a multiple choice. */
  role?: 'radio' | 'checkbox' | 'button';
  /** Read instead of `label`, e.g. a fuller sentence. */
  accessibilityLabel?: string;
  accessibilityHint?: string;
  /** The sheet or menu this chip opens is shown. */
  expanded?: boolean;
  /** The selection tick; on by default when the chip has a `selected` state. */
  haptic?: boolean;
  testID?: string;
}

/**
 * One chip (charter 4.4), in four kinds (`kind`): filter 36, form choice 36 with a check, floating
 * 44 on the map material and dog tag 28. A capsule, label 15 / 600. Selected, it is filled warm
 * black (`pro` in dark); disabled, muted. The visible height is smaller than the touch target on
 * a filter chip: `hitSlop` brings it to `touchTarget`.
 */
export function Chip({
  kind = 'filter',
  selected,
  role = 'button',
  onPress,
  disabled,
  accessibilityLabel,
  accessibilityHint,
  expanded,
  haptic,
  testID,
  ...face
}: ChipProps) {
  const { colors, radii, controlHeights } = useTheme();
  const faceTestID = testID ? `face-${testID}` : undefined;

  if (kind === 'tag' || kind === 'interest' || kind === 'dog') {
    return (
      <View testID={testID} accessible accessibilityLabel={accessibilityLabel ?? face.label}>
        <ChipFace {...face} kind={kind} testID={faceTestID} />
      </View>
    );
  }

  const height = kind === 'filter' || kind === 'choice' ? controlHeights.sm : controlHeights.md;
  const ticks = haptic ?? selected !== undefined;
  return (
    <PressableScale
      testID={testID}
      accessibilityRole={role}
      accessibilityLabel={accessibilityLabel ?? face.label}
      accessibilityHint={accessibilityHint}
      accessibilityState={{
        selected,
        checked: role === 'button' ? undefined : selected,
        disabled,
        expanded,
      }}
      disabled={disabled}
      onPress={() => {
        if (ticks) haptics.selection();
        onPress?.();
      }}
      hitSlop={hitSlopFor(height)}
      // Android: a ripple in the label colour, clipped to the capsule. A floating chip is not
      // clipped (it would cut the shadow of its material), the ripple follows its corner radius.
      ripple={{ color: colors[chipLabelColor(kind, selected ?? false, disabled ?? false)] }}
      style={{
        borderRadius: kind === 'floating' ? controlHeights.md / 2 : radii.pill,
        overflow: kind === 'floating' ? 'visible' : 'hidden',
      }}
    >
      <ChipFace {...face} kind={kind} selected={selected} disabled={disabled} testID={faceTestID} />
    </PressableScale>
  );
}

export interface ChoiceOption<T extends string> {
  value: T;
  label: string;
}

interface ChoiceGroupBaseProps<T extends string> {
  options: readonly ChoiceOption<T>[];
  /** Accessible name of the group, e.g. « Gabarit ». */
  accessibilityLabel: string;
}

export type ChoiceGroupProps<T extends string> = ChoiceGroupBaseProps<T> &
  (
    | { multiple?: false; value: T | null; onChange: (value: T) => void }
    | { multiple: true; value: readonly T[]; onChange: (value: T[]) => void }
  );

/**
 * Row of form choice chips (36 in a row of 44, with a check when selected) to pick one value (`value`/`onChange`)
 * or several (`multiple`). Typical use with an enum: options built from `enumValues.DogSize` and
 * `enumLabel()`.
 */
export function ChoiceGroup<T extends string>(props: ChoiceGroupProps<T>) {
  const { spacing, controlHeights } = useTheme();
  const isSelected = (value: T) =>
    props.multiple ? props.value.includes(value) : props.value === value;

  function toggle(value: T) {
    if (props.multiple) {
      props.onChange(
        props.value.includes(value)
          ? props.value.filter((item) => item !== value)
          : [...props.value, value],
      );
    } else {
      props.onChange(value);
    }
  }

  return (
    <View
      accessibilityRole={props.multiple ? undefined : 'radiogroup'}
      accessibilityLabel={props.accessibilityLabel}
      // The chips are 36 in a row of 44, their touch target (mock-ups « Formulaire »).
      style={{
        flexDirection: 'row',
        flexWrap: 'wrap',
        alignItems: 'center',
        alignContent: 'center',
        minHeight: controlHeights.md,
        gap: spacing.sm,
      }}
    >
      {props.options.map((option) => (
        <Chip
          key={option.value}
          kind="choice"
          label={option.label}
          role={props.multiple ? 'checkbox' : 'radio'}
          selected={isSelected(option.value)}
          onPress={() => toggle(option.value)}
        />
      ))}
    </View>
  );
}

export interface ChipRowProps {
  children: ReactNode;
  /**
   * The chips go to the next line instead of scrolling sideways: large text, or a short row that
   * always fits.
   */
  wrap?: boolean;
  /**
   * Scrolling row only: the row runs to the screen's edges from the parent's side inset, so that a
   * chip leaves under the edge instead of being cut short at the inset (default: it does).
   */
  bleed?: boolean;
  /** Colour behind the row, that the fade at its edge fades into (a role of the theme). */
  fadeColor?: keyof ColorTokens;
  /**
   * The fade is `chipFade.width` wide and opaque from `chipFade.solidStop` (the Discussions
   * mock-up), instead of `spacing.xl` fading evenly.
   */
  longFade?: boolean;
  /** Width of the fade at the edge, when the screen's mock-up draws it other than `spacing.xl` (the map's 64). */
  fadeWidth?: number;
  /** Layout of the row's box. */
  style?: StyleProp<ViewStyle>;
  /** Layout of the chips' line. */
  contentContainerStyle?: ViewStyle;
  accessibilityLabel?: string;
  accessibilityRole?: 'radiogroup';
  testID?: string;
}

/**
 * A row of chips (charter 4.4): it scrolls sideways to the screen's edge and shows that there is
 * more with a fade at the edge where chips continue, never clipped. The fade at the start shows
 * once the row has moved.
 */
export function ChipRow({
  children,
  wrap = false,
  bleed = true,
  fadeColor = 'background',
  longFade = false,
  fadeWidth,
  style,
  contentContainerStyle,
  accessibilityLabel,
  accessibilityRole,
  testID,
}: ChipRowProps) {
  const { colors, spacing, chipFade } = useTheme();
  const [metrics, setMetrics] = useState({ x: 0, width: 0, content: 0 });

  if (wrap) {
    return (
      <View
        testID={testID}
        accessibilityLabel={accessibilityLabel}
        accessibilityRole={accessibilityRole}
        style={[
          { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
          style,
          contentContainerStyle,
        ]}
      >
        {children}
      </View>
    );
  }

  const inset = bleed ? spacing.lg : 0;
  const overflowing = metrics.content > metrics.width;
  const fadeAtStart = overflowing && metrics.x > 1;
  const fadeAtEnd = overflowing && metrics.x + metrics.width < metrics.content - 1;
  const solid = colors[fadeColor];
  // The same colour with no alpha: the gradient goes from nothing to the colour behind the row.
  const clear = `${solid}00`;

  function onScroll(event: NativeSyntheticEvent<NativeScrollEvent>) {
    const { contentOffset, layoutMeasurement, contentSize } = event.nativeEvent;
    setMetrics({ x: contentOffset.x, width: layoutMeasurement.width, content: contentSize.width });
  }

  const fade = (side: 'start' | 'end') => (
    <View
      testID={`chip-row-fade-${side}`}
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{
        position: 'absolute',
        top: 0,
        bottom: 0,
        width: fadeWidth ?? (longFade ? chipFade.width : spacing.xl),
        ...(side === 'start' ? { left: 0 } : { right: 0 }),
        backgroundImage: `linear-gradient(to ${side === 'start' ? 'left' : 'right'}, ${clear}, ${solid}${longFade ? ` ${chipFade.solidStop * 100}%` : ''})`,
      }}
    />
  );

  return (
    <View style={[{ marginHorizontal: -inset, flexGrow: 0 }, style]}>
      <ScrollView
        testID={testID}
        accessibilityLabel={accessibilityLabel}
        accessibilityRole={accessibilityRole}
        horizontal
        showsHorizontalScrollIndicator={false}
        scrollEventThrottle={16}
        onScroll={onScroll}
        onLayout={(event) => {
          const { width } = event.nativeEvent.layout;
          setMetrics((current) => ({ ...current, width }));
        }}
        onContentSizeChange={(width) => setMetrics((current) => ({ ...current, content: width }))}
        contentContainerStyle={[
          { paddingHorizontal: inset, gap: spacing.sm, alignItems: 'center' },
          contentContainerStyle,
        ]}
      >
        {children}
      </ScrollView>
      {fadeAtStart ? fade('start') : null}
      {fadeAtEnd ? fade('end') : null}
    </View>
  );
}
