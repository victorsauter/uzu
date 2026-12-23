import { HeaderHeightContext } from 'expo-router/build/react-navigation/elements/index';
import {
  useContext,
  useEffect,
  useRef,
  useState,
  type PropsWithChildren,
  type ReactElement,
  type ReactNode,
  type RefObject,
} from 'react';
import {
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  TextInput,
  View,
  type RefreshControlProps,
  type ScrollViewInstance,
  type ViewInstance,
  type ViewStyle,
} from 'react-native';
import { SafeAreaView, type Edge } from 'react-native-safe-area-context';

import { useHeaderInsetBehavior } from '@/lib/stackHeader';
import { useTheme, type ColorTokens } from '@/theme';

import { FormScrollProvider } from './FormScroll';
import { HeaderEdge, HeaderEdgeContext } from './HeaderEdge';
import { useHideTabBar, useTabBarInset } from './TabBar';

export interface ScreenProps {
  /** Wraps the content in a ScrollView (default). Use `false` for lists and centered states. */
  scroll?: boolean;
  /**
   * Safe-area edges to pad. Tab screens drop `bottom`: their content scrolls under the floating
   * tab bar, and a scrolling screen keeps the bar's height at its end (`useTabBarInset`).
   */
  edges?: Edge[];
  /** Horizontal and vertical padding (default true). */
  padded?: boolean;
  contentStyle?: ViewStyle;
  /** Pull-to-refresh of a scrolling screen (a `RefreshControl`). */
  refreshControl?: ReactElement<RefreshControlProps>;
  /** Test identifier of the scroll view (or of the content view). */
  testID?: string;
  /** Reference to the scroll view, for a screen that scrolls itself to a section. */
  scrollRef?: RefObject<ScrollViewInstance | null>;
  /**
   * Shrink the content above the keyboard (default true). The « Carte » tab turns it off: its
   * map must not move when the search field takes the focus, and the panel and the search
   * surfaces deal with the keyboard themselves.
   */
  avoidKeyboard?: boolean;
  /**
   * Docked at the bottom, over the content: the `ActionBar` (charter 4.17). The screen lifts it
   * with the keyboard, pads its content by its height (plus a section gap, so that the last title
   * stays visible above it) and leaves the bottom safe area to it: the footer runs to the bottom
   * edge and keeps its own content clear of the safe area, as `ActionBar` does. In a tab, the
   * docked bar replaces the floating tab bar while the screen is shown (charter 4.17, 4.18: the
   * bottom of a screen holds one bar).
   */
  footer?: ReactNode;
  /**
   * What the content keeps clear above the footer: `section` (default, a section gap, so that the
   * last title stays visible) or `none`, for a thread whose list ends right on the docked bar.
   */
  footerGap?: 'section' | 'none';
  /**
   * Scrolls the content back to its top each time this becomes set: the refusal of an action started
   * lower in the page, which is shown as a `Banner` at the top of the content.
   */
  scrollToTopOn?: string | null;
  /** Called with the vertical offset of the scroll view each time it scrolls (a compact header that appears). */
  onScrollOffset?: (y: number) => void;
  /** The colour behind the content, `background` by default: the walk page's sheet is `surface` in dark. */
  background?: keyof ColorTokens;
}

/**
 * The bottom padding of a screen's content under a docked footer of `footerHeight`: the footer
 * covers the content, so the content ends `gap` above it. Without a footer (0), `fallback`.
 */
export function paddingAboveFooter(footerHeight: number, gap: number, fallback: number): number {
  return footerHeight > 0 ? footerHeight + gap : fallback;
}

/** The safe-area edges a screen pads itself: the bottom one goes to a docked footer when there is one. */
export function screenEdges(edges: Edge[], hasFooter: boolean): Edge[] {
  return hasFooter ? edges.filter((edge) => edge !== 'bottom') : edges;
}

/**
 * Top of `view` measured from the top of the screen, the frame of the keyboard's
 * `screenY` (see `Screen`).
 */
export function measureScreenTop(
  view: Pick<ViewInstance, 'measure' | 'measureInWindow'> | null,
  onTop: (y: number) => void,
): void {
  if (!view) return;
  if (Platform.OS === 'android') view.measure((_x, _y, _w, _h, _pageX, pageY) => onTop(pageY));
  else view.measureInWindow((_x, y) => onTop(y));
}

/**
 * Where to scroll so that a focused field is not left under the docked footer or the keyboard: the
 * offset that brings the field's bottom (plus `margin`) to the bottom of the visible part, never
 * pushing its top out of view. `null` when the field is already in view. The field and the visible
 * part are in window coordinates (what `measureInWindow` and the keyboard's `screenY` give), so the
 * result does not depend on the scroll view having finished its own layout; `offset` is the
 * current scroll offset.
 */
export function scrollTargetToReveal({
  fieldTop,
  fieldBottom,
  offset,
  visibleTop,
  visibleBottom,
  margin,
}: {
  fieldTop: number;
  fieldBottom: number;
  offset: number;
  visibleTop: number;
  visibleBottom: number;
  margin: number;
}): number | null {
  if (visibleBottom <= visibleTop) return null;
  if (fieldTop - margin < visibleTop)
    return Math.max(0, offset - (visibleTop - (fieldTop - margin)));
  if (fieldBottom + margin <= visibleBottom) return null;
  const down = fieldBottom + margin - visibleBottom;
  const room = Math.max(0, fieldTop - margin - visibleTop);
  return Math.max(0, offset + Math.min(down, room));
}

/** The bottom padding a content style gives (`paddingBottom`, else `paddingVertical`, else `padding`). */
function endPadding(style: ViewStyle): number {
  const value = style.paddingBottom ?? style.paddingVertical ?? style.padding;
  return typeof value === 'number' ? value : 0;
}

/**
 * Base of every screen: background, safe area, keyboard avoidance and optional
 * scroll. A scrolling screen lets its forms scroll to the first field in error
 * (`useScrollToFirstError`).
 *
 * `KeyboardAvoidingView` compares the keyboard's position on screen with its
 * own position *in its parent*: below a navigation header (or in a modal
 * sheet) it would stop short by the header height and leave the bottom of the
 * screen — a thread's composer — under the keyboard. The screen's position in
 * the window is therefore passed as `keyboardVerticalOffset`.
 *
 * `behavior="padding"` on both platforms, as Expo's keyboard guide says: apps of this
 * SDK are edge-to-edge on Android, the window no longer resizes for the keyboard, and
 * without a `behavior` a thread's composer and the bottom of the forms stay under it.
 * `softwareKeyboardLayoutMode: 'pan'` must not be set: the window would pan and the
 * padding would move the content a second time.
 *
 * The keyboard's position (`screenY`) is given from the top of the screen. On iOS,
 * `measureInWindow` gives the screen's top in the same frame. On Android
 * edge-to-edge it does not: it leaves out the status bar (measured on the
 * emulator: 56 instead of 80 below a header), so the padding fell short by the
 * status bar height and half of a thread's composer stayed under the keyboard.
 * There, `measure`'s `pageY` (from the top of the root view, which covers the
 * whole screen edge-to-edge) is the right one (`measureScreenTop`).
 */
export function Screen({
  children,
  scroll = true,
  edges = ['top', 'left', 'right', 'bottom'],
  padded = true,
  contentStyle,
  refreshControl,
  testID,
  scrollRef: externalScrollRef,
  avoidKeyboard = true,
  footer,
  footerGap = 'section',
  scrollToTopOn,
  onScrollOffset,
  background = 'background',
}: PropsWithChildren<ScreenProps>) {
  const { colors, spacing } = useTheme();
  const tabBarInset = useTabBarInset();
  const headerInset = useHeaderInsetBehavior();
  const headerHeight = useContext(HeaderHeightContext) ?? 0;
  const ownScrollRef = useRef<ScrollViewInstance>(null);
  const scrollRef = externalScrollRef ?? ownScrollRef;
  const rootRef = useRef<ViewInstance>(null);
  const [windowTop, setWindowTop] = useState(0);
  const [footerHeight, setFooterHeight] = useState(0);
  // A form header asks for its iOS edge (`useHeaderEdge`).
  const [headerEdge, setHeaderEdge] = useState(false);
  const hasFooter = footer !== undefined && footer !== null && footer !== false;
  const scrollOffset = useRef(0);
  // The keyboard shrinks the scroll view but does not scroll to the field that opened it: when that
  // field is one of ours and hides under the docked footer, bring it into view.
  useEffect(() => {
    if (!scroll || !avoidKeyboard) return;
    const subscription = Keyboard.addListener('keyboardDidShow', (event) => {
      const input = TextInput.State.currentlyFocusedInput?.();
      if (!input) return;
      // Android resizes the window after this event: measure once the layout has settled.
      const settle = Platform.OS === 'android' ? 150 : 0;
      setTimeout(
        () =>
          input.measureInWindow((_x, y, _width, height) => {
            const target = scrollTargetToReveal({
              fieldTop: y,
              fieldBottom: y + height,
              offset: scrollOffset.current,
              visibleTop: windowTop,
              visibleBottom: event.endCoordinates.screenY - footerHeight,
              margin: spacing.lg,
            });
            if (target !== null) scrollRef.current?.scrollTo({ y: target, animated: true });
          }),
        settle,
      );
    });
    return () => subscription.remove();
  }, [scroll, avoidKeyboard, scrollRef, windowTop, footerHeight, spacing.lg]);
  // iOS: what the glass header covers of the scroll view. The system insets the content by as much,
  // so its top is at a negative offset; 0 when the header does not lie over the screen.
  const underHeader = headerInset === 'automatic' ? Math.max(0, headerHeight - windowTop) : 0;
  useEffect(() => {
    if (scrollToTopOn) scrollRef.current?.scrollTo({ y: -underHeader, animated: true });
  }, [scrollToTopOn, underHeader, scrollRef]);
  // A docked footer takes the tab bar's place: the tab bar steps aside while this screen is on
  // top, and the content pads for the footer only.
  useHideTabBar(hasFooter && tabBarInset > 0);
  const tabBarPadding = hasFooter ? 0 : tabBarInset;
  const baseContent: ViewStyle = {
    padding: padded ? spacing.lg : 0,
    gap: spacing.lg,
    ...contentStyle,
  };
  const fallbackBottom =
    baseContent.paddingBottom ?? baseContent.paddingVertical ?? baseContent.padding ?? 0;
  const content: ViewStyle = hasFooter
    ? {
        ...baseContent,
        paddingBottom: paddingAboveFooter(
          footerHeight,
          footerGap === 'none' ? 0 : spacing.xl,
          typeof fallbackBottom === 'number' ? fallbackBottom : 0,
        ),
      }
    : baseContent;

  const body = scroll ? (
    <FormScrollProvider scrollRef={scrollRef}>
      <ScrollView
        ref={scrollRef}
        testID={testID}
        contentContainerStyle={[
          { flexGrow: 1 },
          content,
          // In a tab, the end of the content scrolls clear of the floating tab bar.
          tabBarPadding > 0 && { paddingBottom: endPadding(content) + tabBarPadding },
        ]}
        keyboardShouldPersistTaps="handled"
        // iOS: under a glass header the system insets the scroll below it (`useHeaderInsetBehavior`).
        contentInsetAdjustmentBehavior={headerInset}
        // React Native clamps `scrollTo` at 0, under the header, unless this is on.
        scrollToOverflowEnabled={Boolean(scrollToTopOn) && underHeader > 0}
        onScroll={(event) => {
          scrollOffset.current = event.nativeEvent.contentOffset.y;
          onScrollOffset?.(scrollOffset.current);
        }}
        scrollEventThrottle={16}
        refreshControl={refreshControl}
        scrollIndicatorInsets={
          hasFooter
            ? { bottom: footerHeight }
            : tabBarPadding > 0
              ? { bottom: tabBarPadding }
              : undefined
        }
      >
        {children}
      </ScrollView>
    </FormScrollProvider>
  ) : (
    <View testID={testID} style={[{ flex: 1 }, content]}>
      {children}
    </View>
  );

  return (
    <HeaderEdgeContext.Provider value={setHeaderEdge}>
      <SafeAreaView
        ref={rootRef}
        edges={screenEdges(edges, hasFooter)}
        style={{ flex: 1, backgroundColor: colors[background] }}
        onLayout={() =>
          measureScreenTop(rootRef.current, (y) => {
            if (Number.isFinite(y)) setWindowTop(Math.max(0, y));
          })
        }
      >
        <KeyboardAvoidingView
          style={{ flex: 1 }}
          behavior="padding"
          keyboardVerticalOffset={windowTop}
          enabled={avoidKeyboard}
        >
          {hasFooter ? (
            // The footer is laid over the bottom of this view, which the keyboard padding shrinks.
            <View style={{ flex: 1 }}>
              {body}
              <View
                testID="screen-footer"
                style={{ position: 'absolute', left: 0, right: 0, bottom: 0 }}
                onLayout={(event) => setFooterHeight(Math.round(event.nativeEvent.layout.height))}
              >
                {footer}
              </View>
            </View>
          ) : (
            body
          )}
        </KeyboardAvoidingView>
        {headerEdge ? <HeaderEdge /> : null}
      </SafeAreaView>
    </HeaderEdgeContext.Provider>
  );
}
