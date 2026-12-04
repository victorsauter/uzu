import { BottomTabBar, type BottomTabBarProps } from 'expo-router/js-tabs';
import { Platform, View } from 'react-native';

import { haptics } from '@/lib/haptics';
import { t } from '@/strings';
import { useTheme } from '@/theme';

import { Icon } from './Icon';
import { PressableScale } from './PressableScale';

/** Diameter of the centre button, ring included. */
export const CREATE_BUTTON_SIZE = 56;
/** How far the button rises above the top edge of the bar. */
export const CREATE_BUTTON_RAISE = 16;
/** Width of the ring between the button and what is behind it, in the bar's colour. */
const RING = 4;
/** Space kept clear on each side of the button, between it and its neighbours. */
const CLEARANCE = 8;

/**
 * Width of the hole the tab bar leaves between Fil and Discussions for the centre button. It is
 * symmetrical, so the button stays at the exact centre of the bar on any screen width; the four
 * tabs share what is left equally.
 */
export const CREATE_GAP = CREATE_BUTTON_SIZE + CLEARANCE * 2;

export interface CentreTabBarProps extends BottomTabBarProps {
  /** The centre button was pressed; `tab` is the route name of the tab the member is on. */
  onCreate: (tab: string) => void;
}

/**
 * The tab bar of the app: the stock bar (labels, icons, badge and accessibility labels of the
 * tabs, unchanged) and, over the gap its two middle tabs leave (`tabBarItemStyle` in the layout),
 * a round raised « + » (ADR 0058). The « + » is not a route: pressing it only asks the layout to
 * open the « Créer » sheet, the active tab stays what it was.
 *
 * The wrapper reaches up to the top of the button (a negative margin, a transparent strip that
 * lets touches through) so the whole button lies inside its parent: Android ignores touches
 * outside the bounds of a view's parent.
 */
export function CentreTabBar({ onCreate, ...props }: CentreTabBarProps) {
  const { colors } = useTheme();
  const active = props.state.routes[props.state.index]?.name ?? '';
  return (
    <View
      pointerEvents="box-none"
      style={{ marginTop: -CREATE_BUTTON_RAISE, paddingTop: CREATE_BUTTON_RAISE }}
    >
      <BottomTabBar {...props} />
      <View
        pointerEvents="box-none"
        style={{ position: 'absolute', top: 0, left: 0, right: 0, alignItems: 'center' }}
      >
        <PressableScale
          testID="create-tab-button"
          accessibilityRole="button"
          accessibilityLabel={t.create.title}
          onPress={() => {
            haptics.selection();
            onCreate(active);
          }}
          style={{
            width: CREATE_BUTTON_SIZE,
            height: CREATE_BUTTON_SIZE,
            borderRadius: CREATE_BUTTON_SIZE / 2,
            borderWidth: RING,
            borderColor: colors.surface,
            backgroundColor: colors.primary,
            alignItems: 'center',
            justifyContent: 'center',
            // Above the bar's own elevation on Android.
            ...Platform.select({
              android: { elevation: 12 },
              default: {
                shadowColor: '#000',
                shadowOpacity: 0.2,
                shadowRadius: 6,
                shadowOffset: { width: 0, height: 2 },
              },
            }),
          }}
        >
          <Icon name="plus" size="lg" color="onPrimary" />
        </PressableScale>
      </View>
    </View>
  );
}
