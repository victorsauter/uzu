import type { ComponentType } from 'react';
import { View } from 'react-native';
import Svg, { ClipPath, Circle, Defs, Ellipse, G, Path, Polygon, Rect } from 'react-native-svg';

import { mascotColors, useTheme } from '@/theme';

import { mascotDrawings, mascotViewBox, type MascotNode } from './mascotDrawings';

/** The five expressions of the charter (4.21): where each one is used is in the charter's table. */
export type MascotExpression = keyof typeof mascotDrawings;

/** `xs` 35 (the head drawn 32 wide), `sm` 44, `md` 56, `lg` 96, `greeting` 52 (the feed's, head drawn 48 wide) (`mascotSizes`). */
export type MascotSize = 'xs' | 'sm' | 'md' | 'lg' | 'greeting';

export interface MascotProps {
  expression: MascotExpression;
  size?: MascotSize;
  /**
   * What a screen reader says (« Uzu »). Without it the mascot is decorative: hidden from screen
   * readers, because the sentence next to it says it all (charter 4.21).
   */
  accessibilityLabel?: string;
}

const elements = {
  defs: Defs,
  clipPath: ClipPath,
  g: G,
  path: Path,
  polygon: Polygon,
  rect: Rect,
  ellipse: Ellipse,
  circle: Circle,
} satisfies Record<MascotNode['tag'], ComponentType<Record<string, unknown>>>;

/** A colour is the name of a `mascotColors` token in the generated drawing; `none` stays `none`. */
function paint(value: string | undefined): string | undefined {
  if (value === undefined) return undefined;
  return value in mascotColors ? mascotColors[value as keyof typeof mascotColors] : value;
}

function draw(node: MascotNode, key: number) {
  const Element = elements[node.tag];
  const props: Record<string, unknown> = { ...node.props };
  if ('fill' in props) props.fill = paint(node.props.fill);
  if ('stroke' in props) props.stroke = paint(node.props.stroke);
  return (
    <Element key={key} {...props}>
      {node.children.map(draw)}
    </Element>
  );
}

/**
 * The mascot (charter 4.21): the head of the logo with one of five faces, drawn as inline vector from
 * the SVG files of `assets/brand/` (`scripts/generate-mascot.mjs` turns them into `mascotDrawings.ts`).
 * It keeps its own colours in dark. At most once per screen, only in the moments of the charter's
 * table (« curious » in an empty state, « asleep » offline…), never as decoration.
 */
export function Mascot({ expression, size = 'lg', accessibilityLabel }: MascotProps) {
  const { mascotSizes } = useTheme();
  const side = mascotSizes[size];
  const labelled = accessibilityLabel !== undefined;
  return (
    <View
      testID={`mascot-${expression}`}
      accessible={labelled}
      accessibilityRole={labelled ? 'image' : undefined}
      accessibilityLabel={accessibilityLabel}
      accessibilityElementsHidden={!labelled}
      importantForAccessibility={labelled ? 'yes' : 'no-hide-descendants'}
      style={{ width: side, height: side }}
    >
      <Svg width={side} height={side} viewBox={mascotViewBox}>
        {mascotDrawings[expression].map(draw)}
      </Svg>
    </View>
  );
}
