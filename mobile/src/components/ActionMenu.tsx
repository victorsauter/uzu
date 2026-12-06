import { useRef, useState } from 'react';
import { View, type ViewInstance } from 'react-native';

import { haptics } from '@/lib/haptics';
import { t } from '@/strings';

import { AnchoredMenu, type Anchor } from './AnchoredMenu';
import { IconButton, IconButtonFace, useIconButtonMetrics } from './IconButton';
import { NativeMenuView } from './nativeMenu';

export interface ActionMenuAction {
  id: string;
  label: string;
  /** Drawn in red (« Retirer de la balade »). */
  destructive?: boolean;
}

export interface ActionMenuProps {
  /** Accessible name of the « … » button, e.g. « Actions pour Scout ». */
  label: string;
  actions: readonly ActionMenuAction[];
  onAction: (id: string) => void;
  /**
   * `compact` (default): a quiet circle in a card header. `material`: over a map or a photo.
   * `overMedia`: over the hero map of a detail screen; `bar`: in its compact title bar (`IconButton`).
   * `plain`: the bare dots of a post header, with no circle.
   */
  variant?: 'compact' | 'material' | 'overMedia' | 'bar' | 'plain';
  testID?: string;
}

/**
 * Round « … » button (icon only) that opens a menu of actions: the system
 * menu on iOS, elsewhere the app's own menu anchored to the button (the same
 * as `MenuPill`). Choosing an action runs it and closes the menu.
 */
export function ActionMenu({
  label,
  actions,
  onAction,
  variant = 'compact',
  testID,
}: ActionMenuProps) {
  const { box: size } = useIconButtonMetrics(variant);
  const anchorRef = useRef<ViewInstance>(null);
  const [open, setOpen] = useState(false);
  const [anchor, setAnchor] = useState<Anchor | null>(null);

  function choose(id: string) {
    haptics.selection();
    onAction(id);
  }

  const box = {
    width: size,
    height: size,
    alignItems: 'center',
    justifyContent: 'center',
  } as const;

  if (NativeMenuView) {
    return (
      <NativeMenuView
        testID={testID}
        title={label}
        actions={actions.map((action) => ({
          id: action.id,
          title: action.label,
          attributes: action.destructive ? { destructive: true } : undefined,
        }))}
        onPressAction={({ nativeEvent }) => choose(nativeEvent.event)}
      >
        <View accessible accessibilityRole="button" accessibilityLabel={label} style={box}>
          <IconButtonFace icon="more" variant={variant} />
        </View>
      </NativeMenuView>
    );
  }

  return (
    <>
      <IconButton
        testID={testID}
        icon="more"
        variant={variant}
        faceRef={anchorRef}
        accessibilityLabel={label}
        accessibilityHint={t.common.menuPillHint}
        accessibilityState={{ expanded: open }}
        onPress={() => {
          setAnchor(null);
          setOpen(true);
          anchorRef.current?.measureInWindow((x, y, width, height) =>
            setAnchor({ x, y, width, height }),
          );
        }}
      />
      {open ? (
        <AnchoredMenu
          label={label}
          anchor={anchor}
          options={actions.map(({ id, label: text, destructive }) => ({
            value: id,
            label: text,
            destructive,
          }))}
          onChoose={choose}
          onClose={() => setOpen(false)}
        />
      ) : null}
    </>
  );
}
