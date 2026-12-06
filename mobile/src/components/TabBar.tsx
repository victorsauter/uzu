import {
  BottomTabBarHeightCallbackContext,
  BottomTabBarHeightContext,
  type BottomTabBarProps,
} from 'expo-router/js-tabs';
import { useContext, useEffect, useState, useSyncExternalStore } from 'react';
import { Keyboard, Platform, View, useWindowDimensions } from 'react-native';
import Animated, { useReducedMotion } from 'react-native-reanimated';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';

import { NavigationContext } from 'expo-router/react-navigation';

import { haptics } from '@/lib/haptics';
import { format, t } from '@/strings';
import {
  createButtonSize,
  LARGE_TEXT_SCALE,
  spacing,
  tabBar,
  tabLabels,
  useFontScale,
  useTheme,
} from '@/theme';

import { CountBadge } from './CountBadge';
import { Icon } from './Icon';
import { Material } from './Material';
import { PressableScale } from './PressableScale';
import { Text } from './Text';
import { useToastClearance } from './Toast';

/**
 * Distance from the bottom of the screen to the bottom of the capsule. Android: `tabBar.bottomGap`
 * above the gesture zone or the three buttons (the bottom inset, edge-to-edge). iOS: on the home
 * indicator's inset, as the system's floating bars sit, or `tabBar.bottomGap` above the edge of a
 * phone without one.
 */
export function tabBarBottomOffset(bottomInset: number, os: string = Platform.OS): number {
  return os === 'ios'
    ? Math.max(bottomInset, tabBar.bottomGap)
    : Math.max(bottomInset, 0) + tabBar.bottomGap;
}

/**
 * Height of the screen the floating bar covers, from the bottom edge to the top of the capsule.
 * Tab screens scroll under the bar and keep this much room at the end of their content.
 */
export function tabBarSpace(bottomInset: number, os: string = Platform.OS): number {
  return tabBar.height + tabBarBottomOffset(bottomInset, os);
}

/**
 * Whether the four labels fit beside their icons: the capsule's inner width against what the
 * labels need, grown with the text up to `LARGE_TEXT_SCALE` (beyond it the labels stop growing,
 * see `TabBar`). Below it, the tabs show their icons only.
 */
export function tabLabelsFit(windowWidth: number, fontScale: number): boolean {
  const inner =
    windowWidth - 2 * spacing.lg - createButtonSize - tabBar.createGap - 2 * tabBar.padding;
  const scale = Math.min(Math.max(fontScale, 1), LARGE_TEXT_SCALE);
  return inner >= tabBar.labelsMinWidth * scale;
}

/**
 * Room a screen keeps at its bottom for the floating tab bar: `tabBarSpace` in a tab, 0 anywhere
 * else (a stack screen pushed over the tabs, a test without the navigator).
 */
export function useTabBarInset(): number {
  const inTabs = useContext(BottomTabBarHeightContext) !== undefined;
  // Read without throwing: a screen rendered on its own (a component test) has no provider.
  const bottom = useContext(SafeAreaInsetsContext)?.bottom ?? 0;
  return inTabs ? tabBarSpace(bottom) : 0;
}

// Sheets opened inside a tab screen (the filters) hide the bar while they are open: the bar is
// drawn above the screens, so it would cover the bottom of the sheet and stay out of its backdrop.
const hiders = new Set<symbol>();
const hideListeners = new Set<() => void>();
const notifyHide = () => hideListeners.forEach((listener) => listener());
function subscribeHide(listener: () => void) {
  hideListeners.add(listener);
  return () => {
    hideListeners.delete(listener);
  };
}
const hiddenSnapshot = () => hiders.size > 0;

/** Whether a sheet or a docked bar has asked the tab bar to step aside (`useHideTabBar`). */
export function isTabBarHiddenByScreens(): boolean {
  return hiddenSnapshot();
}

/** Whether the screen that holds the caller is the one shown (true outside a navigator). */
function useScreenFocused(): boolean {
  const navigation = useContext(NavigationContext);
  const [focused, setFocused] = useState(() => navigation?.isFocused() ?? true);
  useEffect(() => {
    if (!navigation) return;
    const unsubscribers = [
      navigation.addListener('focus', () => setFocused(true)),
      navigation.addListener('blur', () => setFocused(false)),
    ];
    return () => unsubscribers.forEach((unsubscribe) => unsubscribe());
  }, [navigation]);
  return focused;
}

/**
 * While `hidden` and the caller's screen is shown, the tab bar steps aside: for a sheet rendered
 * inside a tab screen, which must cover the whole screen (the « Créer » sheet is rendered around
 * the tabs and needs none of this), and for a tab screen with a docked `ActionBar`, which takes
 * the bar's place (`Screen`'s `footer`).
 */
export function useHideTabBar(when: boolean): void {
  const focused = useScreenFocused();
  const hidden = when && focused;
  useEffect(() => {
    if (!hidden) return;
    const token = Symbol('tab-bar-hider');
    hiders.add(token);
    notifyHide();
    return () => {
      hiders.delete(token);
      notifyHide();
    };
  }, [hidden]);
}

/** A sheet asked the bar to step aside (`useHideTabBar`). */
function useHiddenBySheet(): boolean {
  return useSyncExternalStore(subscribeHide, hiddenSnapshot, hiddenSnapshot);
}

/** The keyboard is up (announced before it shows on iOS, once shown on Android). */
function useKeyboardShown(): boolean {
  const [shown, setShown] = useState(false);
  useEffect(() => {
    const ios = Platform.OS === 'ios';
    const subscriptions = [
      Keyboard.addListener(ios ? 'keyboardWillShow' : 'keyboardDidShow', () => setShown(true)),
      Keyboard.addListener(ios ? 'keyboardWillHide' : 'keyboardDidHide', () => setShown(false)),
    ];
    return () => subscriptions.forEach((subscription) => subscription.remove());
  }, []);
  return shown;
}

export interface TabBarProps extends BottomTabBarProps {
  /** The create button was pressed; `tab` is the route name of the tab the member is on. */
  onCreate: (tab: string) => void;
  /** Counts shown on a tab's icon (a `danger` `CountBadge`), by route name: Discussions' unread. */
  badges?: Partial<Record<string, number>>;
}

interface TabLayout {
  x: number;
  width: number;
}

/**
 * The tab bar of the app, drawn by the app on both platforms (ADR 0068, charter 4.18): a floating
 * capsule with the four tabs and, apart from it at its right, the round create button « + ». The
 * « + » is not a route: pressing it only asks the layout to open the « Créer » sheet, the active
 * tab stays what it was.
 *
 * - The capsule is glass on iOS (`Material`, opaque with « Réduire la transparence ») and an opaque
 *   `surface` with a 1 px border and a soft shadow on Android. It floats over the screens, which
 *   scroll under it and keep `useTabBarInset()` at their end.
 * - The active tab sits on a `primarySoft` pill, its icon and label in `primary`. The pill slides
 *   to the new tab in `motion.durations.fast`; with « Réduire les animations » it does not move, it
 *   is drawn behind the active tab at once.
 * - Screen readers get a tab list, each tab with its name, its selected state and « n sur 4 ».
 * - Labels grow with the text up to 130 % and shrink a little to fit their tab; where the four do
 *   not fit (a narrow screen, larger text), the tabs show their icons only (`tabLabelsFit`).
 * - The bar steps aside while the keyboard is up (nothing floats over a field being typed in), and
 *   while a sheet of a tab screen is open (`useHideTabBar`).
 */
export function TabBar({
  state,
  descriptors,
  emitter,
  navigateToTab,
  insets,
  onCreate,
  badges = {},
}: TabBarProps) {
  const { colors, radii, borderWidths, boxShadows, dark, motion } = useTheme();
  const reducedMotion = useReducedMotion();
  const keyboardShown = useKeyboardShown();
  const hiddenBySheet = useHiddenBySheet();
  const hidden = keyboardShown || hiddenBySheet;
  const { width } = useWindowDimensions();
  const fontScale = useFontScale();
  const showLabels = tabLabelsFit(width, fontScale);
  const [layouts, setLayouts] = useState<Record<string, TabLayout>>({});
  const onHeightChange = useContext(BottomTabBarHeightCallbackContext);
  const space = tabBarSpace(insets.bottom);
  useEffect(() => {
    onHeightChange?.(space);
  }, [onHeightChange, space]);
  // A toast floats above the bar, not when the bar has stepped aside (keyboard, sheet, docked bar).
  useToastClearance(hidden ? 0 : space);

  const routes = state.routes;
  const activeRoute = routes[state.index];
  const active = activeRoute?.name ?? '';
  const activeLayout = activeRoute ? layouts[activeRoute.key] : undefined;
  // The sliding pill once the active tab is measured; until then, and without animations, the
  // active tab draws its own pill.
  const slidingPill = !reducedMotion && activeLayout !== undefined;
  const android = Platform.OS === 'android';
  // The pill and the colours of the active tab differ by platform in the mock-ups: iOS keeps the
  // fawn on a fawn tint, Android a warm-black label on the sand pill (dark: fawn on the dark pill).
  const pillColor = android ? colors.tabPillAndroid : colors.tabPillIos;
  const activeColor = android ? 'tabActiveAndroid' : 'primary';
  // The ring of the unread badge is the colour of the capsule under it.
  const badgeRing = android || dark ? colors.surface : colors.background;

  const capsuleStyle = {
    flex: 1,
    height: tabBar.height,
    padding: tabBar.padding,
    borderRadius: radii.pill,
  };
  const tabs = (
    <View
      testID="tab-bar-list"
      accessibilityRole="tablist"
      accessibilityLabel={t.tabs.listA11y}
      style={{ flex: 1, flexDirection: 'row' }}
    >
      {slidingPill ? (
        <Animated.View
          testID="tab-bar-pill"
          pointerEvents="none"
          style={{
            position: 'absolute',
            top: 0,
            bottom: 0,
            left: 0,
            width: activeLayout.width,
            borderRadius: radii.pill,
            backgroundColor: pillColor,
            transform: [{ translateX: activeLayout.x }],
            transitionProperty: ['transform', 'width'],
            transitionDuration: motion.durations.fast,
          }}
        />
      ) : null}
      {routes.map((route, index) => {
        const focused = index === state.index;
        const { options } = descriptors[route.key]!;
        const label = typeof options.title === 'string' ? options.title : route.name;
        const tintName = focused ? activeColor : 'tabInactive';
        const tint = colors[tintName];
        const labelStyle = android
          ? focused
            ? tabLabels.androidActive
            : tabLabels.android
          : tabLabels.ios;
        const count = badges[route.name] ?? 0;
        return (
          <PressableScale
            key={route.key}
            testID={options.tabBarButtonTestID ?? `tab-${route.name}`}
            accessibilityRole="tab"
            accessibilityState={{ selected: focused }}
            accessibilityLabel={format(t.tabs.position, {
              label: options.tabBarAccessibilityLabel ?? label,
              index: index + 1,
              count: routes.length,
            })}
            onLayout={(event) => {
              const { x, width: tabWidth } = event.nativeEvent.layout;
              setLayouts((current) => {
                const known = current[route.key];
                if (known && known.x === x && known.width === tabWidth) return current;
                return { ...current, [route.key]: { x, width: tabWidth } };
              });
            }}
            onPress={() => {
              const event = emitter.emit({
                type: 'tabPress',
                target: route.key,
                canPreventDefault: true,
              });
              if (!focused && !event.defaultPrevented) {
                haptics.selection();
                navigateToTab(route.key);
              }
            }}
            onLongPress={() => emitter.emit({ type: 'tabLongPress', target: route.key })}
            ripple={{ color: colors.primary }}
            style={{
              flexGrow: 1,
              flexShrink: 1,
              flexBasis: showLabels ? 'auto' : 0,
              alignItems: 'center',
              justifyContent: 'center',
              paddingHorizontal: spacing.xs,
              borderRadius: radii.pill,
              overflow: 'hidden',
              backgroundColor: focused && !slidingPill ? pillColor : undefined,
            }}
          >
            {options.tabBarIcon?.({ focused, color: tint, size: 0 }) ?? (
              <Icon name="tabMap" size="lg" color={tint} />
            )}
            {count > 0 ? (
              <View
                testID={`tab-badge-${route.name}`}
                // The tab's own label already says the count.
                accessibilityElementsHidden
                importantForAccessibility="no-hide-descendants"
                style={{
                  position: 'absolute',
                  top: tabBar.badgeTop,
                  left: '50%',
                  marginLeft: tabBar.badgeOffsetX,
                }}
              >
                <CountBadge
                  count={count}
                  tone="danger"
                  accessibilityLabel={String(count)}
                  ring={badgeRing}
                />
              </View>
            ) : null}
            {showLabels ? (
              <Text
                variant="caption"
                color={tintName}
                style={[labelStyle, { marginTop: tabBar.iconGap }]}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={tabBar.labelMinScale}
                maxFontSizeMultiplier={LARGE_TEXT_SCALE}
              >
                {label}
              </Text>
            ) : null}
          </PressableScale>
        );
      })}
    </View>
  );

  return (
    <View
      testID="tab-bar"
      pointerEvents={hidden ? 'none' : 'box-none'}
      accessibilityElementsHidden={hidden}
      importantForAccessibility={hidden ? 'no-hide-descendants' : 'auto'}
      style={{
        position: 'absolute',
        left: 0,
        right: 0,
        bottom: 0,
        flexDirection: 'row',
        alignItems: 'center',
        gap: tabBar.createGap,
        paddingLeft: spacing.lg + insets.left,
        paddingRight: spacing.lg + insets.right,
        paddingBottom: tabBarBottomOffset(insets.bottom),
        opacity: hidden ? 0 : 1,
      }}
    >
      {/* The mock-ups' near-solid cream capsule (owner decision of #81): blur under a cream fill on
          iOS, the opaque `surface` on Android, never glass. */}
      <Material testID="tab-bar-capsule" tint="cream" style={capsuleStyle}>
        {tabs}
      </Material>
      <PressableScale
        testID="create-tab-button"
        accessibilityRole="button"
        accessibilityLabel={t.create.title}
        onPress={() => {
          haptics.selection();
          onCreate(active);
        }}
        ripple={{ color: colors.onPrimary }}
        style={{
          boxShadow: android ? boxShadows.createOpaque : boxShadows.create,
          ...(android ? null : { borderWidth: borderWidths.thin, borderColor: colors.createEdge }),
          width: createButtonSize,
          height: createButtonSize,
          borderRadius: radii.pill,
          backgroundColor: colors.primary,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Icon name="plus" size="lg" color="onPrimary" />
      </PressableScale>
    </View>
  );
}
