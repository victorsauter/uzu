import { useCallback, useEffect, useRef, useState } from 'react';

import { Screen } from '@/components';
import { useDiscoverLayout } from '@/discover/layoutPreference';
import { ListLayout } from '@/discover/ListLayout';
import { PanelLayout } from '@/discover/PanelLayout';
import { useDiscoverFilterState } from '@/discover/shared';
import { useUserLocation } from '@/lib/location';
import { takeMapIntent, useMapIntent, type CenterRequest } from '@/lib/mapIntent';

/**
 * « Carte » tab: the map of everything around the user (spec V2 §4.14, ADR
 * 0054): walks, members available to look after dogs and care requests (as
 * markers placed at random inside their zone), kennels and other professionals, clubs and educators,
 * filtered with chips (« Tout » by default). The view is the one chosen in the
 * profile settings, « Panneau » (map and sliding panel) by default or « Liste ».
 * The filters live here, so changing the view keeps them for the session. The
 * views reach under the status bar themselves (the map runs to the top).
 *
 * The search screen (`/search`) is pushed over this tab, which stays mounted:
 * what it asks for on closing (a category shortcut, a locality) arrives through
 * `mapIntent` and is applied here, whichever view is shown.
 */
export default function DiscoverScreen() {
  const location = useUserLocation();
  const { layout } = useDiscoverLayout();
  const filters = useDiscoverFilterState();
  const { setSelection } = filters;
  const intent = useMapIntent();
  const [centerRequest, setCenterRequest] = useState<CenterRequest | null>(null);
  const requests = useRef(0);

  const clearCenterRequest = useCallback(() => setCenterRequest(null), []);

  useEffect(() => {
    if (!intent) return;
    const taken = takeMapIntent();
    if (!taken) return;
    if (taken.type === 'family') {
      setSelection([taken.family]);
    } else {
      requests.current += 1;
      setCenterRequest({ id: requests.current, point: taken.point, label: taken.label });
    }
  }, [intent, setSelection]);

  return (
    <Screen scroll={false} padded={false} edges={['left', 'right']} contentStyle={{ gap: 0 }}>
      {layout === 'list' ? (
        <ListLayout
          location={location}
          filterState={filters}
          centerRequest={centerRequest}
          onCenterHandled={clearCenterRequest}
        />
      ) : layout === 'panel' ? (
        <PanelLayout
          location={location}
          filterState={filters}
          centerRequest={centerRequest}
          onCenterHandled={clearCenterRequest}
        />
      ) : null}
    </Screen>
  );
}
