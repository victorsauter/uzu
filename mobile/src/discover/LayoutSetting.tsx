import { useRef, useState } from 'react';
import { View, type ViewInstance } from 'react-native';

import { ListRow } from '@/components';
import { AnchoredMenu, type Anchor } from '@/components/AnchoredMenu';
import { NativeMenuView } from '@/components/nativeMenu';
import { haptics } from '@/lib/haptics';
import { t } from '@/strings';

import { useDiscoverLayout, type DiscoverLayout } from './layoutPreference';

const options: { value: DiscoverLayout; label: string }[] = [
  { value: 'panel', label: t.discoverLayout.panel },
  { value: 'list', label: t.discoverLayout.list },
];

/**
 * « Affichage des balades » in the profile settings: one row with a chevron that opens a menu of
 * the two views, the chosen one ticked: the system menu on iOS, the app's own menu anchored to the
 * row elsewhere (the pattern of `MenuPill` and `ActionMenu`). Choosing a view applies it at once
 * (see `layoutPreference.ts`) and it is kept on the device. Meant to be a row of a `ListGroup`.
 */
export function LayoutRow() {
  const { layout, setLayout } = useDiscoverLayout();
  const anchorRef = useRef<ViewInstance>(null);
  const [open, setOpen] = useState(false);
  const [anchor, setAnchor] = useState<Anchor | null>(null);
  // The system menu hugs its content: the row is given the width of its group explicitly.
  const [rowWidth, setRowWidth] = useState<number | undefined>(undefined);
  // While the stored choice is read, the default is shown: it is what most people have.
  const current = layout ?? 'panel';
  const chosen = options.find((option) => option.value === current)?.label;
  const accessibilityLabel = `${t.discoverLayout.title}, ${chosen}`;

  function choose(next: DiscoverLayout) {
    haptics.selection();
    if (next !== current) setLayout(next);
  }

  if (NativeMenuView) {
    return (
      <View onLayout={(event) => setRowWidth(event.nativeEvent.layout.width)}>
        <NativeMenuView
          testID="layout-row"
          title={t.discoverLayout.title}
          style={{ width: rowWidth }}
          actions={options.map((option) => ({
            id: option.value,
            title: option.label,
            state: option.value === current ? 'on' : 'off',
          }))}
          onPressAction={({ nativeEvent }) => choose(nativeEvent.event as DiscoverLayout)}
        >
          <View
            accessible
            accessibilityRole="button"
            accessibilityLabel={accessibilityLabel}
            style={{ width: rowWidth }}
          >
            <ListRow title={t.discoverLayout.title} chevron />
          </View>
        </NativeMenuView>
      </View>
    );
  }

  return (
    <>
      <View ref={anchorRef} collapsable={false}>
        <ListRow
          testID="layout-row"
          title={t.discoverLayout.title}
          chevron
          accessibilityLabel={accessibilityLabel}
          accessibilityHint={t.common.menuPillHint}
          onPress={() => {
            setAnchor(null);
            setOpen(true);
            anchorRef.current?.measureInWindow((x, y, width, height) =>
              setAnchor({ x, y, width, height }),
            );
          }}
        />
      </View>
      {open ? (
        <AnchoredMenu
          label={t.discoverLayout.title}
          anchor={anchor}
          options={options}
          value={current}
          onChoose={choose}
          onClose={() => setOpen(false)}
        />
      ) : null}
    </>
  );
}
