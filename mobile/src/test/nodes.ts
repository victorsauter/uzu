import { act, screen } from '@testing-library/react-native';

interface JsonNode {
  type: string;
  props: Record<string, unknown>;
  children?: (JsonNode | string)[] | null;
}

/**
 * Every rendered node of a given type, in order, as the test renderer prints it: for what has no
 * role or text to query by (an icon is `ViewManagerAdapter_SymbolModule`, a spinner `ActivityIndicator`).
 */
export function nodesOfType(type: string): JsonNode[] {
  const found: JsonNode[] = [];
  const walk = (node: JsonNode | JsonNode[] | string | null) => {
    if (!node || typeof node === 'string') return;
    if (Array.isArray(node)) return node.forEach(walk);
    if (node.type === type) found.push(node);
    node.children?.forEach(walk);
  };
  walk(screen.toJSON() as JsonNode | JsonNode[] | null);
  return found;
}

/** The icons drawn on screen (`Icon`), in order. */
export const iconNodes = () => nodesOfType('ViewManagerAdapter_SymbolModule');

/** The spinners drawn on screen. */
export const spinnerNodes = () => nodesOfType('ActivityIndicator');

/** What the native header of the screen on top is given: its `title`, `hideBackButton`, items… */
export const topHeader = () =>
  nodesOfType('RNSScreenStackHeaderConfig')
    .filter((node) => !node.props.hidden)
    .at(-1)?.props ?? {};

/**
 * Presses a native header bar item (`unstable_headerLeftItems`: « Annuler », the legal back
 * control) by its label. The system draws those, so the test renderer shows no button for them;
 * it keeps the items as a prop of the header config, and the last one rendered belongs to the
 * screen on top.
 */
export async function pressHeaderItem(label: string): Promise<void> {
  const items: { title?: string; onPress?: () => void }[] = [];
  const walk = (node: JsonNode | JsonNode[] | string | null) => {
    if (!node || typeof node === 'string') return;
    if (Array.isArray(node)) return node.forEach(walk);
    const left = node.props.headerLeftBarButtonItems as typeof items | undefined;
    if (Array.isArray(left)) items.push(...left.filter((item) => item?.title === label));
    node.children?.forEach(walk);
  };
  walk(screen.toJSON() as JsonNode | JsonNode[] | null);
  const item = items[items.length - 1];
  if (!item?.onPress) throw new Error(`No native header item labelled « ${label} »`);
  await act(async () => item.onPress?.());
}
