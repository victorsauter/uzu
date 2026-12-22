import { BottomTabBarHeightContext } from 'expo-router/js-tabs';
import { Dimensions, Keyboard, Platform, StyleSheet, type ViewStyle } from 'react-native';
import * as Reanimated from 'react-native-reanimated';
import { act, fireEvent, renderRouter, screen, waitFor, within } from 'expo-router/testing-library';

import { sessionStore } from '@/auth/sessionStore';
import {
  isTabBarHiddenByScreens,
  paddingAboveFooter,
  Screen,
  tabBarBottomOffset,
  tabBarSpace,
  tabLabelsFit,
  Text,
} from '@/components';
import * as Toast from '@/components/Toast';
import { haptics } from '@/lib/haptics';
import { format, plural, t } from '@/strings';
import { authResponse, carerProfile, testDog, testUser } from '@/test/fixtures';
import { setFontScale } from '@/test/fontScale';
import { mockApi, ok, type MockHandler } from '@/test/mockApi';
import { renderWithTheme } from '@/test/render';
import {
  createButtonSize,
  darkColors,
  LARGE_TEXT_SCALE,
  lightColors,
  motion,
  spacing,
  tabBar,
  tabLabels,
  touchTargets,
} from '@/theme';

jest.mock('react-native-reanimated', () => {
  const actual =
    jest.requireActual<typeof import('react-native-reanimated')>('react-native-reanimated');
  return { __esModule: true, ...actual, useReducedMotion: jest.fn(() => false) };
});

const APP_DIR = './src/app';
const initialWindow = Dimensions.get('window');
const initialScreen = Dimensions.get('screen');

afterEach(async () => {
  await act(() => sessionStore.clear());
  jest.mocked(Reanimated.useReducedMotion).mockReturnValue(false);
  Dimensions.set({ window: initialWindow, screen: initialScreen });
  jest.restoreAllMocks();
});

function setWindowWidth(width: number) {
  const window = Dimensions.get('window');
  const screenSize = Dimensions.get('screen');
  Dimensions.set({ window: { ...window, width }, screen: { ...screenSize, width } });
}

function routes(extra: Record<string, MockHandler> = {}): Record<string, MockHandler> {
  return {
    'GET /api/v1/me': () => ok(testUser),
    'GET /api/v1/me/dogs': () => ok([testDog]),
    'GET /api/v1/me/carer-profile': () => ok(carerProfile()),
    'GET /api/v1/me/organizations': () => ok([]),
    'GET /api/v1/me/walks': () => ok([]),
    'GET /api/v1/me/cares': () => ok([]),
    'GET /api/v1/me/care-requests': () => ok([]),
    'GET /api/v1/walks': () => ok([]),
    'GET /api/v1/places': () => ok([]),
    'GET /api/v1/feed': () => ok({ items: [], next: null }),
    'GET /api/v1/me/conversations': () => ok({ items: [], next: null }),
    'GET /api/v1/me/conversations/unread-count': () =>
      ok({ total: 0, walks: 0, direct: 0, care: 0 }),
    'GET /api/v1/me/friend-requests': () => ok({ items: [], next: null }),
    ...extra,
  };
}

async function openAt(url: string, extra: Record<string, MockHandler> = {}) {
  const mocked = mockApi(routes(extra));
  await sessionStore.set(authResponse());
  await renderRouter(APP_DIR, { initialUrl: url });
  return mocked;
}

const plus = () => screen.findByTestId('create-tab-button');
const tabs = () => screen.getAllByRole('tab');
const style = (element: { props: { style?: unknown } }) =>
  StyleSheet.flatten(element.props.style as never) as Record<string, unknown>;
/** The style as given, with the transition keys that Reanimated takes out of the rendered one. */
const given = (element: { props: { jestInlineStyle?: unknown } }) =>
  StyleSheet.flatten(element.props.jestInlineStyle as never) as Record<string, unknown>;
const rows = () =>
  screen
    .getAllByRole('button')
    .filter(
      (row) =>
        String(row.props.testID ?? '').startsWith('create-') &&
        !row.props.testID.includes('tab-button') &&
        row.props.testID !== 'create-sheet',
    )
    .map((row) => row.props.accessibilityLabel as string);

/** Gives each tab a layout, as the native views would, for the sliding pill. */
async function layOutTabs() {
  for (const [index, tab] of tabs().entries()) {
    await fireEvent(tab, 'layout', { nativeEvent: { layout: { x: index * 70, width: 70 } } });
  }
}

describe('the tab bar', () => {
  it('is a list of four tabs, Carte, Fil, Discussions and Profil, each saying « n sur 4 »', async () => {
    await openAt('/feed');
    await screen.findByText(t.feed.emptyTitle);

    const list = screen.getByTestId('tab-bar-list');
    expect(list.props.accessibilityRole).toBe('tablist');
    expect(list.props.accessibilityLabel).toBe(t.tabs.listA11y);
    const names = [t.tabs.discover, t.tabs.feed, t.tabs.inbox, t.tabs.profile];
    expect(tabs().map((tab) => tab.props.accessibilityLabel)).toEqual(
      names.map((label, index) => format(t.tabs.position, { label, index: index + 1, count: 4 })),
    );
    expect(tabs().map((tab) => tab.props.accessibilityState?.selected)).toEqual([
      false,
      true,
      false,
      false,
    ]);
    expect(screen.queryByText(t.agenda.title)).toBeNull();
  });

  it('shows the unread count on « Discussions » as a danger CountBadge, said in its label', async () => {
    await openAt('/', {
      'GET /api/v1/me/conversations/unread-count': () =>
        ok({ total: 4, walks: 2, direct: 2, care: 0 }),
    });
    const unread = plural(t.tabs.inboxUnreadA11y, 4);
    const label = format(t.tabs.position, { label: unread, index: 3, count: 4 });
    const inbox = await screen.findByRole('tab', { name: label });

    const hidden = { includeHiddenElements: true };
    const badge = within(inbox).getByTestId('tab-badge-inbox', hidden);
    expect(within(badge).getByText('4', hidden)).toBeTruthy();
    expect(style(within(badge).getByLabelText('4', hidden))).toMatchObject({
      backgroundColor: lightColors.danger,
    });
    // The badge is not read on its own: the tab's label says it.
    expect(badge.props.accessibilityElementsHidden).toBe(true);
  });

  it('switches tab with a selection tick, and none when the active tab is pressed again', async () => {
    const tick = jest.spyOn(haptics, 'selection');
    await openAt('/feed');
    await screen.findByText(t.feed.emptyTitle);

    await fireEvent.press(screen.getByTestId('tab-feed'));
    expect(tick).not.toHaveBeenCalled();

    await fireEvent.press(screen.getByTestId('tab-profile'));
    await waitFor(() => expect(screen).toHavePathname('/profile'));
    expect(tick).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('tab-profile').props.accessibilityState).toEqual({
      selected: true,
    });
  });

  it('has the round « Créer » button of 56 at the right of the capsule', async () => {
    await openAt('/');
    const button = await plus();
    expect(button).toHaveAccessibleName(t.create.title);
    expect(button.props.accessibilityRole).toBe('button');
    expect(style(button)).toMatchObject({
      width: createButtonSize,
      height: createButtonSize,
      backgroundColor: lightColors.primary,
    });
    expect(createButtonSize).toBeGreaterThanOrEqual(touchTargets.android);
    // Capsule first, then the button, `createGap` apart.
    const bar = screen.getByTestId('tab-bar');
    expect(style(bar)).toMatchObject({ flexDirection: 'row', gap: tabBar.createGap });
    const children = bar.children as unknown as { props: { testID?: string } }[];
    expect(children.map((child) => child.props.testID)).toEqual([
      'tab-bar-capsule',
      'create-tab-button',
    ]);
    expect(style(screen.getByTestId('tab-bar-capsule'))).toMatchObject({
      height: tabBar.height,
      padding: tabBar.padding,
      borderRadius: 999,
    });
  });

  it('opens the « Créer » sheet from « + » with a tick and leaves the active tab as it was', async () => {
    const tick = jest.spyOn(haptics, 'selection');
    await openAt('/feed');
    await screen.findByText(t.feed.emptyTitle);

    await fireEvent.press(await plus());

    expect(await screen.findByTestId('create-sheet')).toBeTruthy();
    expect(tick).toHaveBeenCalledTimes(1);
    expect(screen).toHavePathname('/feed');
    expect(screen.getByText(t.feed.emptyTitle)).toBeTruthy();
    expect(screen.getByTestId('tab-feed').props.accessibilityState).toEqual({ selected: true });
  });

  it.each([
    ['/', t.create.walk],
    ['/feed', t.create.souvenir],
    ['/inbox', t.create.walk],
    ['/profile', t.create.dog],
  ])('puts the action of the tab first on %s', async (url, first) => {
    await openAt(url);
    await act(async () => {});

    await fireEvent.press(await plus());
    await screen.findByTestId('create-sheet');

    await waitFor(() => expect(rows()).toHaveLength(5));
    expect(rows()[0]).toBe(first);
  });

  it('hides the care request for a member without a dog to entrust', async () => {
    await openAt('/feed', { 'GET /api/v1/me/dogs': () => ok([]) });
    await screen.findByText(t.feed.emptyTitle);
    await act(async () => {});

    await fireEvent.press(await plus());
    await screen.findByTestId('create-sheet');

    expect(rows()).toHaveLength(4);
    expect(rows()).not.toContain(t.create.care);
  });

  it.each([
    [t.create.walk, '/walks/new'],
    [t.create.care, '/care-requests/new'],
    [t.create.souvenir, '/souvenirs/new'],
    [t.create.dog, '/dogs/new'],
    [t.create.organization, '/organizations/new'],
  ])('takes « %s » to its screen and closes the sheet', async (label, pathname) => {
    await openAt('/inbox');
    await act(async () => {});
    await fireEvent.press(await plus());
    await screen.findByTestId('create-sheet');

    await fireEvent.press(await screen.findByRole('button', { name: label }));

    await waitFor(() => expect(screen).toHavePathname(pathname));
    await waitFor(() => expect(screen.queryByTestId('create-sheet')).toBeNull());
  });
});

describe('the active pill', () => {
  it('slides to the active tab in the selection duration', async () => {
    await openAt('/feed');
    await screen.findByText(t.feed.emptyTitle);
    await layOutTabs();

    const pill = await screen.findByTestId('tab-bar-pill');
    expect(given(pill)).toMatchObject({
      width: 70,
      backgroundColor: lightColors.tabPillIos,
      transform: [{ translateX: 70 }],
      transitionDuration: motion.durations.fast,
    });
    // The tab itself draws nothing while the pill slides.
    expect(style(screen.getByTestId('tab-feed')).backgroundColor).toBeUndefined();
  });

  it('does not slide with « Réduire les animations »: the active tab draws it at once', async () => {
    jest.mocked(Reanimated.useReducedMotion).mockReturnValue(true);
    await openAt('/feed');
    await screen.findByText(t.feed.emptyTitle);
    await layOutTabs();

    expect(screen.queryByTestId('tab-bar-pill')).toBeNull();
    expect(style(screen.getByTestId('tab-feed')).backgroundColor).toBe(lightColors.tabPillIos);
    expect(style(screen.getByTestId('tab-index')).backgroundColor).toBeUndefined();
  });
});

describe('the tab bar of the mock-ups (issue 82)', () => {
  afterEach(() => {
    Platform.OS = 'ios';
  });

  const labelOf = (route: string, text: string) =>
    within(screen.getByTestId(`tab-${route}`)).getByText(text);

  it('sets every label of iOS in 10/12/600, active or not', async () => {
    await openAt('/feed');
    await screen.findByText(t.feed.emptyTitle);
    for (const [route, text] of [
      ['index', t.tabs.discover],
      ['feed', t.tabs.feed],
      ['inbox', t.tabs.inbox],
      ['profile', t.tabs.profile],
    ] as const) {
      expect(style(labelOf(route, text))).toMatchObject(tabLabels.ios);
    }
    expect(tabLabels.ios).toEqual({ fontSize: 10, lineHeight: 12, fontWeight: '600' });
  });

  it('colours iOS: fawn on a fawn tint for the active tab, warm black for the others', async () => {
    await openAt('/feed');
    await screen.findByText(t.feed.emptyTitle);
    expect(style(labelOf('feed', t.tabs.feed)).color).toBe(lightColors.primary);
    expect(style(labelOf('profile', t.tabs.profile)).color).toBe(lightColors.tabInactive);
    expect(lightColors.tabInactive).toBe('#1F1A17');
    expect(lightColors.tabPillIos).toBe('#9C562624');
  });

  it('colours iOS in dark: `textMuted` for the others, a `#453222` pill under the fawn tab', async () => {
    await renderWithTheme(<></>, 'dark');
    expect(darkColors.tabInactive).toBe(darkColors.textMuted);
    expect(darkColors.tabPillIos).toBe('#453222');
    expect(darkColors.tabPillAndroid).toBe('#453222');
    expect(darkColors.tabActiveAndroid).toBe(darkColors.primary);
  });

  it('sets the labels of Android in 11/14, 700 for the active tab and 500 for the others', async () => {
    Platform.OS = 'android';
    await openAt('/feed');
    await screen.findByText(t.feed.emptyTitle);
    expect(style(labelOf('feed', t.tabs.feed))).toMatchObject(tabLabels.androidActive);
    expect(style(labelOf('inbox', t.tabs.inbox))).toMatchObject(tabLabels.android);
    expect(tabLabels.androidActive).toEqual({ fontSize: 11, lineHeight: 14, fontWeight: '700' });
    expect(tabLabels.android).toEqual({ fontSize: 11, lineHeight: 14, fontWeight: '500' });
  });

  it('puts the active tab of Android on the sand pill with a warm-black label and icon', async () => {
    Platform.OS = 'android';
    jest.mocked(Reanimated.useReducedMotion).mockReturnValue(true);
    await openAt('/feed');
    await screen.findByText(t.feed.emptyTitle);
    await layOutTabs();
    expect(style(screen.getByTestId('tab-feed')).backgroundColor).toBe(lightColors.infoSoft);
    expect(lightColors.tabPillAndroid).toBe(lightColors.infoSoft);
    expect(style(labelOf('feed', t.tabs.feed)).color).toBe('#1F1A17');
    expect(style(labelOf('profile', t.tabs.profile)).color).toBe(lightColors.tabInactive);
    const icon = within(screen.getByTestId('tab-feed')).getByTestId('glyph-tabFeed', {
      includeHiddenElements: true,
    });
    expect(icon.props.stroke).toBe('#1F1A17');
  });

  it('draws the four mock-up icons, 24 box, stroke 1.8', async () => {
    await openAt('/feed');
    await screen.findByText(t.feed.emptyTitle);
    for (const [route, glyph] of [
      ['index', 'tabMap'],
      ['feed', 'tabFeed'],
      ['inbox', 'tabInbox'],
      ['profile', 'tabProfile'],
    ] as const) {
      const svg = within(screen.getByTestId(`tab-${route}`)).getByTestId(`glyph-${glyph}`, {
        includeHiddenElements: true,
      });
      expect(svg.props).toMatchObject({ width: 24, height: 24, strokeWidth: 1.8 });
    }
    expect(tabBar.iconStroke).toBe(1.8);
  });

  it('rings the unread badge in the capsule colour (cream on iOS, `surface` on Android), 18 high at least', async () => {
    const unread = {
      'GET /api/v1/me/conversations/unread-count': () =>
        ok({ total: 6, walks: 3, direct: 3, care: 0 }),
    };
    await openAt('/', unread);
    const hidden = { includeHiddenElements: true };
    const badge = await screen.findByLabelText('6', hidden);
    expect(style(badge)).toMatchObject({
      minWidth: 18,
      minHeight: 18,
      borderWidth: 2,
      borderColor: lightColors.background,
      backgroundColor: '#A8322A',
    });
    expect(style(within(badge).getByText('6', hidden))).toMatchObject({
      fontSize: 11,
      lineHeight: 14,
      fontWeight: '700',
    });
    expect(lightColors.danger).toBe('#A8322A');
  });

  it('rings the unread badge in `surface` on Android', async () => {
    Platform.OS = 'android';
    await openAt('/', {
      'GET /api/v1/me/conversations/unread-count': () =>
        ok({ total: 6, walks: 3, direct: 3, care: 0 }),
    });
    const badge = await screen.findByLabelText('6', { includeHiddenElements: true });
    expect(style(badge).borderColor).toBe(lightColors.surface);
  });

  it('is the cream capsule on iOS and the opaque capsule on Android', async () => {
    await openAt('/feed');
    await screen.findByText(t.feed.emptyTitle);
    expect(style(screen.getByTestId('tab-bar-capsule')).boxShadow).toBe(
      '0 8px 24px rgba(31,26,23,0.14)',
    );
    expect(style(screen.getByTestId('create-tab-button'))).toMatchObject({
      borderColor: lightColors.createEdge,
    });
  });

  it('draws the capsule of Android opaque, with the shadow of the mock-up', async () => {
    Platform.OS = 'android';
    await openAt('/feed');
    await screen.findByText(t.feed.emptyTitle);
    const capsule = screen.getByTestId('tab-bar-capsule');
    expect(style(capsule).boxShadow).toBe('0 6px 18px rgba(31,26,23,0.16)');
    const layer = style(capsule.children[0] as never);
    expect(layer).toMatchObject({
      backgroundColor: lightColors.surface,
      borderColor: lightColors.border,
      borderWidth: 1,
    });
    expect(style(screen.getByTestId('create-tab-button')).borderColor).toBeUndefined();
  });
});

describe('labels, narrow screens and large text', () => {
  it('shows the four labels on one line, growing up to 130 %', async () => {
    setWindowWidth(390);
    setFontScale(LARGE_TEXT_SCALE);
    await openAt('/feed');
    await screen.findByText(t.feed.emptyTitle);

    const label = within(screen.getByTestId('tab-inbox')).getByText(t.tabs.inbox);
    expect(label.props.numberOfLines).toBe(1);
    expect(label.props.maxFontSizeMultiplier).toBe(LARGE_TEXT_SCALE);
    expect(label.props.adjustsFontSizeToFit).toBe(true);
  });

  it('keeps icons only at 320 pt wide, with the names for screen readers', async () => {
    setWindowWidth(320);
    await openAt('/feed');
    await screen.findByText(t.feed.emptyTitle);

    const bar = within(screen.getByTestId('tab-bar'));
    expect(bar.queryByText(t.tabs.inbox)).toBeNull();
    expect(bar.queryByText(t.tabs.feed)).toBeNull();
    expect(tabs()).toHaveLength(4);
    expect(tabs()[2]).toHaveAccessibleName(
      format(t.tabs.position, { label: t.tabs.inbox, index: 3, count: 4 }),
    );
    // Four equal tabs, each wider than a touch target in the capsule left at 320.
    const inner = 320 - 2 * 16 - createButtonSize - tabBar.createGap - 2 * tabBar.padding;
    expect(inner / 4).toBeGreaterThanOrEqual(touchTargets.android);
    expect(style(tabs()[0]!)).toMatchObject({ flexGrow: 1, flexBasis: 0 });
  });

  it.each([
    [390, 1, true],
    [390, LARGE_TEXT_SCALE, true],
    [360, 1, true],
    [375, LARGE_TEXT_SCALE, false],
    [320, 1, false],
    [430, 3, true],
  ])('at %p pt and a text factor of %p, labels fit: %p', (width, scale, fit) => {
    expect(tabLabelsFit(width, scale)).toBe(fit);
  });
});

describe('where the bar sits', () => {
  it.each([
    ['ios', 34, 34],
    ['ios', 0, tabBar.bottomGap],
    ['android', 24, 24 + tabBar.bottomGap],
    ['android', 48, 48 + tabBar.bottomGap],
  ])('on %s with a bottom inset of %p, sits %p above the edge', (os, inset, offset) => {
    expect(tabBarBottomOffset(inset, os)).toBe(offset);
    expect(tabBarSpace(inset, os)).toBe(offset + tabBar.height);
  });

  it('floats over the screens', async () => {
    await openAt('/profile');
    const bar = await screen.findByTestId('tab-bar');
    expect(style(bar)).toMatchObject({
      position: 'absolute',
      bottom: 0,
      paddingBottom: tabBarBottomOffset(0, Platform.OS),
    });
  });

  it('makes a scrolling screen of a tab keep its height at the end of the content', async () => {
    await renderWithTheme(
      <BottomTabBarHeightContext.Provider value={1}>
        <Screen testID="tab-screen" edges={['top', 'left', 'right']}>
          <Text>Contenu</Text>
        </Screen>
      </BottomTabBarHeightContext.Provider>,
    );
    const space = tabBarSpace(0, Platform.OS);
    const scroll = screen.getByTestId('tab-screen');
    const content = StyleSheet.flatten(scroll.props.contentContainerStyle) as ViewStyle;
    expect(content.paddingBottom).toBe(spacing.lg + space);
    expect(scroll.props.scrollIndicatorInsets).toEqual({ bottom: space });
  });

  it('lets a docked action bar replace it on a tab screen, padding the content once', async () => {
    await renderWithTheme(
      <BottomTabBarHeightContext.Provider value={1}>
        <Screen testID="tab-screen" edges={['top', 'left', 'right']} footer={<Text>Barre</Text>}>
          <Text>Contenu</Text>
        </Screen>
      </BottomTabBarHeightContext.Provider>,
    );
    await fireEvent(screen.getByTestId('screen-footer'), 'layout', {
      nativeEvent: { layout: { height: 90 } },
    });
    const scroll = screen.getByTestId('tab-screen');
    const content = StyleSheet.flatten(scroll.props.contentContainerStyle) as ViewStyle;
    expect(content.paddingBottom).toBe(paddingAboveFooter(90, spacing.xl, spacing.lg));
    expect(scroll.props.scrollIndicatorInsets).toEqual({ bottom: 90 });
    expect(isTabBarHiddenByScreens()).toBe(true);
    await act(async () => screen.unmount());
    expect(isTabBarHiddenByScreens()).toBe(false);
  });

  it('keeps a toast above it, and not once it has stepped aside', async () => {
    const clearance = jest.spyOn(Toast, 'useToastClearance');
    const listeners: Record<string, (() => void)[]> = {};
    const add = Keyboard.addListener.bind(Keyboard);
    jest.spyOn(Keyboard, 'addListener').mockImplementation((event, listener, context) => {
      (listeners[event] ??= []).push(listener as () => void);
      return add(event, listener, context);
    });
    await openAt('/feed');
    await screen.findByText(t.feed.emptyTitle);
    expect(clearance).toHaveBeenLastCalledWith(tabBarSpace(0, Platform.OS));

    await act(async () => listeners.keyboardWillShow?.forEach((listener) => listener()));
    expect(clearance).toHaveBeenLastCalledWith(0);
  });

  it('leaves a screen outside the tabs as it was', async () => {
    await renderWithTheme(
      <Screen testID="stack-screen">
        <Text>Contenu</Text>
      </Screen>,
    );
    const scroll = screen.getByTestId('stack-screen');
    const content = StyleSheet.flatten(scroll.props.contentContainerStyle) as ViewStyle;
    expect(content.paddingBottom).toBeUndefined();
    expect(scroll.props.scrollIndicatorInsets).toBeUndefined();
  });

  it('lets the last card of the feed scroll clear of it', async () => {
    await openAt('/feed');
    const list = await screen.findByTestId('feed-list');
    const content = StyleSheet.flatten(list.props.contentContainerStyle) as {
      paddingBottom: number;
    };
    expect(content.paddingBottom).toBeGreaterThanOrEqual(tabBarSpace(0, Platform.OS));
  });

  it('steps aside while the keyboard is up', async () => {
    const listeners: Record<string, (() => void)[]> = {};
    const add = Keyboard.addListener.bind(Keyboard);
    jest.spyOn(Keyboard, 'addListener').mockImplementation((event, listener, context) => {
      (listeners[event] ??= []).push(listener as () => void);
      return add(event, listener, context);
    });
    await openAt('/feed');
    await screen.findByText(t.feed.emptyTitle);
    expect(style(screen.getByTestId('tab-bar')).opacity).toBe(1);

    await act(async () => listeners.keyboardWillShow?.forEach((listener) => listener()));
    const bar = screen.getByTestId('tab-bar', { includeHiddenElements: true });
    expect(style(bar).opacity).toBe(0);
    expect(bar.props.pointerEvents).toBe('none');

    await act(async () => listeners.keyboardWillHide?.forEach((listener) => listener()));
    expect(style(screen.getByTestId('tab-bar')).opacity).toBe(1);
  });

  it('steps aside while the filters sheet of the map is open', async () => {
    await openAt('/');
    await fireEvent.press(await screen.findByTestId('filters-pill'));
    await waitFor(() =>
      expect(style(screen.getByTestId('tab-bar', { includeHiddenElements: true })).opacity).toBe(0),
    );
  });
});
