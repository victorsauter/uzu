import { Screen } from '@/components';
import { useDiscoverLayout } from '@/discover/layoutPreference';
import { ListLayout } from '@/discover/ListLayout';
import { PanelLayout } from '@/discover/PanelLayout';
import { useDiscoverFilterState } from '@/discover/shared';
import { useUserLocation } from '@/lib/location';

/**
 * « Carte » tab: the map of everything around the user (spec V2 §4.14, ADR
 * 0054): walks, members available to look after dogs and care requests (as
 * markers placed at random inside their zone), kennels and other professionals, clubs and educators,
 * filtered with chips (« Tout » by default). The view is the one chosen in the
 * profile settings, « Panneau » (map and sliding panel) by default or « Liste ».
 * The filters live here, so changing the view keeps them for the session. The
 * views reach under the status bar themselves (the map runs to the top). Each
 * view holds its own search, in place (no screen of its own): what a category
 * or a locality chosen there does is applied by the view itself.
 */
export default function DiscoverScreen() {
  const location = useUserLocation();
  const { layout } = useDiscoverLayout();
  const filters = useDiscoverFilterState();

  return (
    // The map does not move for the keyboard: the search deals with it in place.
    <Screen
      scroll={false}
      padded={false}
      edges={['left', 'right']}
      contentStyle={{ gap: 0 }}
      avoidKeyboard={false}
    >
      {layout === 'list' ? (
        <ListLayout location={location} filterState={filters} />
      ) : layout === 'panel' ? (
        <PanelLayout location={location} filterState={filters} />
      ) : null}
    </Screen>
  );
}
