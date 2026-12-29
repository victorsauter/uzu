import { timeoutManager } from '@tanstack/react-query';

import { forgetPrefetchedPhotos } from '@/api/photo';
import { resetNavigationGuard } from '@/lib/navigation';
import { clearPendingInvitation } from '@/lib/pendingInvitation';
import { NORMAL_FONT_SCALE, setFontScale } from '@/test/fontScale';

// TanStack Query keeps a 5-minute timer per unobserved query (`gcTime`). Left
// running after a test, it kept Node alive and made Jest report « A worker
// process has failed to exit gracefully ». Long timers no longer hold the
// process open; short ones (anti-rebond, stale time) behave as usual.
const UNREF_FROM_MS = 60_000;
timeoutManager.setTimeoutProvider({
  setTimeout: (callback, delay) => {
    const timer = setTimeout(callback, delay);
    if (delay >= UNREF_FROM_MS) (timer as { unref?: () => void }).unref?.();
    return timer as unknown as number;
  },
  clearTimeout: (timer) => clearTimeout(timer as unknown as ReturnType<typeof setTimeout>),
  setInterval: (callback, delay) => setInterval(callback, delay) as unknown as number,
  clearInterval: (timer) => clearInterval(timer as unknown as ReturnType<typeof setInterval>),
});

// In-memory replacement for expo-secure-store, shared by every test.
jest.mock('expo-secure-store', () => {
  const store = new Map<string, string>();
  return {
    __store: store,
    getItemAsync: jest.fn(async (key: string) => store.get(key) ?? null),
    setItemAsync: jest.fn(async (key: string, value: string) => {
      store.set(key, value);
    }),
    deleteItemAsync: jest.fn(async (key: string) => {
      store.delete(key);
    }),
  };
});

// In-memory replacement for the key-value storage of expo-sqlite (the saved query cache on Android),
// shared by every test and emptied before each one. `__store` is the content, to read or write it directly.
jest.mock('expo-sqlite/kv-store', () => {
  const store = new Map<string, string>();
  const mock = {
    __store: store,
    getItemAsync: jest.fn(async (key: string) => store.get(key) ?? null),
    setItemAsync: jest.fn(async (key: string, value: string) => {
      store.set(key, value);
    }),
    removeItemAsync: jest.fn(async (key: string) => store.delete(key)),
    getItemSync: jest.fn((key: string) => store.get(key) ?? null),
    setItemSync: jest.fn((key: string, value: string) => {
      store.set(key, value);
    }),
    removeItemSync: jest.fn((key: string) => store.delete(key)),
  };
  return { __esModule: true, default: mock, ...mock };
});

// The database of the saved query cache on iOS (`src/api/cacheStorage.ts`), the platform of the tests.
// Its content is apart from the key-value storage above, which is in the device backups on iOS: a cache
// written to the wrong one is missing here. `__store` is the content, `__database` the open database.
jest.mock('expo-sqlite', () => {
  const store = new Map<string, string>();
  const database = {
    execAsync: jest.fn(async () => undefined),
    getFirstAsync: jest.fn(async (_sql: string, key: string) => {
      const value = store.get(key);
      return value === undefined ? null : { value };
    }),
    runAsync: jest.fn(async (sql: string, key: string, value: string) => {
      if (sql.startsWith('DELETE')) store.delete(key);
      else store.set(key, value);
    }),
  };
  return { __store: store, __database: database, openDatabaseAsync: jest.fn(async () => database) };
});

// The local native module that keeps a directory out of the iOS backups: it accepts every directory.
jest.mock('./modules/backup-exclusion', () => ({
  BackupExclusion: {
    prepareDirectoryAsync: jest.fn(async (name: string) => `/library/${name}`),
  },
}));

// A destination opened in one test must not count as « just opened » in the next.
beforeEach(() => {
  resetNavigationGuard();
  forgetPrefetchedPhotos();
  clearPendingInvitation();
  // The test runtime reports a text size factor of 2: tests start at the normal size.
  setFontScale(NORMAL_FONT_SCALE);
});

beforeEach(() => {
  (jest.requireMock('expo-secure-store') as { __store: Map<string, string> }).__store.clear();
  (jest.requireMock('expo-sqlite/kv-store') as { __store: Map<string, string> }).__store.clear();
  (jest.requireMock('expo-sqlite') as { __store: Map<string, string> }).__store.clear();
});

// The display typeface (ADR 0067) is never loaded in tests: `useFonts` answers « failed » by default,
// so the app root settles at once (the splash screen goes as before) and `Text` stays in the system
// font, with the weights of the tokens, exactly as it was before the typeface. A test that needs the
// font sets `jest.mocked(useFonts).mockReturnValue([true, null])` (see `Text.test.tsx`), or renders
// inside `<DisplayFontProvider state="ready">`.
// (The real module is not loadable under Jest: it needs `expo-asset`, which npm leaves nested under `expo`.)
jest.mock('expo-font', () => ({
  loadAsync: jest.fn(async () => undefined),
  useFonts: jest.fn(() => [false, new Error('The display typeface is not loaded in tests')]),
}));

// jest-expo's automatic mock of expo-network returns no subscription.
jest.mock('expo-network', () => ({
  addNetworkStateListener: jest.fn(() => ({ remove: jest.fn() })),
  getNetworkStateAsync: jest.fn(async () => ({ isConnected: true, isInternetReachable: true })),
}));

// expo-file-system's `File` is native. In tests it is a real `Blob` (Node's),
// so multipart bodies built with it are encoded and can be read back.
// `__files` holds the addresses of the files that exist, for `exists` and `delete()`.
jest.mock('expo-file-system', () => {
  const files = new Set<string>();
  const JPEG_MAGIC = [0xff, 0xd8, 0xff, 0xe0];
  class File extends Blob {
    readonly uri: string;
    readonly name: string;
    constructor(...parts: string[]) {
      const uri = parts.join('/');
      const name = uri.split('/').pop() ?? 'file';
      super([new Uint8Array(JPEG_MAGIC)], { type: /\.jpe?g$/i.test(name) ? 'image/jpeg' : '' });
      this.uri = uri;
      this.name = name;
    }
    get exists() {
      return files.has(this.uri);
    }
    delete() {
      files.delete(this.uri);
    }
  }
  return { __files: files, File, Paths: { document: 'file:///documents' } };
});

// Maps are native: in tests a map is a View that forwards its events (fire
// `regionChangeComplete` or `press` on it) and its `mapPadding`, and each marker a View labelled by its title
// (or its accessibility label), forwarding `press` and `calloutPress` and drawing its children.
jest.mock('react-native-maps', () => {
  // Shared by every map: tests read `jest.requireMock('react-native-maps').__animateToRegion`.
  const animateToRegion = jest.fn();
  const React = jest.requireActual<typeof import('react')>('react');
  const { View } = jest.requireActual<typeof import('react-native')>('react-native');
  const MapView = React.forwardRef(function MapView(
    props: Record<string, unknown> & { children?: React.ReactNode },
    ref: React.Ref<unknown>,
  ) {
    React.useImperativeHandle(ref, () => ({ animateToRegion }));
    return React.createElement(
      View,
      {
        testID: props.testID as string | undefined,
        accessibilityLabel: props.accessibilityLabel as string | undefined,
        ...({
          onRegionChangeComplete: props.onRegionChangeComplete,
          onPanDrag: props.onPanDrag,
          onPress: props.onPress,
          initialRegion: props.initialRegion,
          mapPadding: props.mapPadding,
          userInterfaceStyle: props.userInterfaceStyle,
          showsUserLocation: props.showsUserLocation,
          showsMyLocationButton: props.showsMyLocationButton,
          customMapStyle: props.customMapStyle,
          mapType: props.mapType,
          showsPointsOfInterests: props.showsPointsOfInterests,
        } as object),
      },
      props.children,
    );
  });
  // A marker draws its children (the app's pins), so tests can tell a pin from
  // the glyph of an approximate zone; its own test ID is `map-marker` unless given.
  const Marker = (props: {
    title?: string;
    accessibilityLabel?: string;
    testID?: string;
    coordinate?: unknown;
    anchor?: unknown;
    centerOffset?: unknown;
    tracksViewChanges?: boolean;
    zIndex?: number;
    onPress?: () => void;
    onCalloutPress?: () => void;
    onDragEnd?: unknown;
    children?: React.ReactNode;
  }) =>
    React.createElement(
      View,
      {
        testID: props.testID ?? 'map-marker',
        accessibilityLabel: props.accessibilityLabel ?? props.title,
        ...({
          coordinate: props.coordinate,
          anchor: props.anchor,
          centerOffset: props.centerOffset,
          tracksViewChanges: props.tracksViewChanges,
          zIndex: props.zIndex,
          onPress: props.onPress,
          onCalloutPress: props.onCalloutPress,
          onDragEnd: props.onDragEnd,
        } as object),
      },
      props.children,
    );
  // The circle of an approximate area: its centre, radius and colours are read back as props.
  const Circle = (props: {
    center?: unknown;
    radius?: number;
    strokeColor?: string;
    fillColor?: string;
  }) =>
    React.createElement(View, {
      testID: 'map-circle',
      ...({
        center: props.center,
        radius: props.radius,
        strokeColor: props.strokeColor,
        fillColor: props.fillColor,
      } as object),
    });
  return { __esModule: true, default: MapView, Marker, Circle, __animateToRegion: animateToRegion };
});

// Location: granted, in Altkirch (near the default centre, Seppois-le-Haut), unless a test overrides these mocks.
jest.mock('expo-location', () => ({
  Accuracy: { Balanced: 3 },
  requestForegroundPermissionsAsync: jest.fn(async () => ({ granted: true, status: 'granted' })),
  getForegroundPermissionsAsync: jest.fn(async () => ({ granted: true, status: 'granted' })),
  getLastKnownPositionAsync: jest.fn(async () => ({
    coords: { latitude: 47.6234, longitude: 7.2376 },
  })),
  getCurrentPositionAsync: jest.fn(async () => ({
    coords: { latitude: 47.6234, longitude: 7.2376 },
  })),
  // Followed position (the « Ta position » dot): no move unless a test calls the callback.
  watchPositionAsync: jest.fn(async () => ({ remove: jest.fn() })),
  // The phone's own geocoder: nothing found by default, and a commune for a reverse lookup; tests override them.
  geocodeAsync: jest.fn(async () => []),
  reverseGeocodeAsync: jest.fn(async () => [{ city: 'Altkirch' }]),
}));

type Listener = (...args: never[]) => void;
type Emit = (...args: unknown[]) => void;

// Notifications: the module is only loaded when an EAS project ID is configured
// (never by default), and this mock stands in for it in the tests that do set one.
// `__reset()` restores the defaults: permission undetermined, a token available.
jest.mock('expo-notifications', () => {
  const state = {
    permission: { granted: false, status: 'undetermined' as string, canAskAgain: true },
    token: 'ExponentPushToken[test-token]',
    received: new Set<Listener>(),
    responses: new Set<Listener>(),
    pushTokens: new Set<Listener>(),
    last: null as unknown,
    /** Local notifications scheduled and not cancelled, by identifier, as the system keeps them. */
    scheduled: new Map<string, unknown>(),
  };
  const subscribe = (set: Set<Listener>) => (listener: Listener) => {
    set.add(listener);
    return { remove: jest.fn(() => set.delete(listener)) };
  };
  const mock = {
    __state: state,
    __reset() {
      state.permission = { granted: false, status: 'undetermined', canAskAgain: true };
      state.token = 'ExponentPushToken[test-token]';
      state.received.clear();
      state.responses.clear();
      state.pushTokens.clear();
      state.last = null;
      state.scheduled.clear();
    },
    /** Delivers a notification tap (`data` is the payload) to the listeners. */
    __tap(data: unknown) {
      const response = { notification: { request: { content: { data } } } };
      state.responses.forEach((listener) => (listener as unknown as Emit)(response));
    },
    /** Delivers a notification received in the foreground. */
    __receive(data: unknown) {
      const notification = { request: { content: { data } } };
      state.received.forEach((listener) => (listener as unknown as Emit)(notification));
    },
    /** The system rolls the push token: `token` is the new Expo token, the listeners hear of the device token. */
    __renewToken(token: string) {
      state.token = token;
      state.pushTokens.forEach((listener) =>
        (listener as unknown as Emit)({ type: 'ios', data: `device-${token}` }),
      );
    },
    AndroidImportance: { DEFAULT: 3 },
    SchedulableTriggerInputTypes: { DATE: 'date' },
    scheduleNotificationAsync: jest.fn(async (request: { identifier: string }) => {
      state.scheduled.set(request.identifier, request);
      return request.identifier;
    }),
    cancelScheduledNotificationAsync: jest.fn(async (identifier: string) => {
      state.scheduled.delete(identifier);
    }),
    setNotificationHandler: jest.fn(),
    setNotificationChannelAsync: jest.fn(async () => null),
    getPermissionsAsync: jest.fn(async () => ({ ...state.permission })),
    requestPermissionsAsync: jest.fn(async () => {
      state.permission = { granted: true, status: 'granted', canAskAgain: true };
      return { ...state.permission };
    }),
    getExpoPushTokenAsync: jest.fn(async () => ({ type: 'expo', data: state.token })),
    addNotificationReceivedListener: jest.fn(subscribe(state.received)),
    addNotificationResponseReceivedListener: jest.fn(subscribe(state.responses)),
    addPushTokenListener: jest.fn(subscribe(state.pushTokens)),
    getLastNotificationResponse: jest.fn(() => state.last),
    clearLastNotificationResponse: jest.fn(() => {
      state.last = null;
    }),
  };
  return mock;
});

// Gesture handler: its own mocks (GestureHandlerRootView becomes a View).
require('react-native-gesture-handler/jestSetup');

// Its detectors (the photo viewer's zoom) ask the worklets runtime for its UI holder, which the web
// build used in tests refuses (an error out of a microtask that fails the suite): nothing to install.
for (const folder of ['src', 'lib/module']) {
  jest.doMock(
    `react-native-gesture-handler/${folder}/handlers/gestures/installUIRuntimeBindings`,
    () => ({
      installUIRuntimeBindings: jest.fn(),
    }),
  );
}

// A swipeable row cannot be dragged in a test, and its module installs native
// bindings that the web build of Reanimated's worklets refuses (an error out of
// a microtask that fails the suite). In tests it is a View showing the row and,
// after it, its right actions (give the action a `testID` to press it).
jest.mock('react-native-gesture-handler/ReanimatedSwipeable', () => {
  const React = jest.requireActual<typeof import('react')>('react');
  const { View } = jest.requireActual<typeof import('react-native')>('react-native');
  const methods = { close: jest.fn(), openLeft: jest.fn(), openRight: jest.fn(), reset: jest.fn() };
  function Swipeable(props: {
    testID?: string;
    children?: React.ReactNode;
    renderRightActions?: (
      progress: unknown,
      translation: unknown,
      methods: unknown,
    ) => React.ReactNode;
  }) {
    return React.createElement(
      View,
      { testID: props.testID },
      props.children,
      props.renderRightActions?.({ value: 0 }, { value: 0 }, methods),
    );
  }
  return { __esModule: true, default: Swipeable, SwipeDirection: { LEFT: 'left', RIGHT: 'right' } };
});

// The sliding panel (@gorhom/bottom-sheet) runs on Reanimated. In tests it is a
// View whose `snapToIndex(i)` reports `onChange(i)` at once, its current
// position exposed as `accessibilityValue.now` on the `bottom-sheet` testID;
// `BottomSheetFlatList` is a plain FlatList. A sheet at index -1 (closed, like
// the « Filtres » sheet) renders nothing until `snapToIndex(0)`, and `close()`
// calls `onClose`; `BottomSheetScrollView` is a plain ScrollView,
// `BottomSheetSectionList` a plain SectionList and `BottomSheetTextInput` a plain
// TextInput. A drag of the panel is `fireEvent(sheet, 'drag', to)`: it reports
// `onAnimate(from, to)` then `onChange(to)`, as a drag released towards `to`. The
// snap points and the keyboard props given to the sheet are readable on its View.
// `__mountedSheets` holds the props of every sheet mounted right now, closed or
// not (the real library keeps a closed sheet and its backdrop in the tree).
jest.mock('@gorhom/bottom-sheet', () => {
  const React = jest.requireActual<typeof import('react')>('react');
  const { FlatList, ScrollView, SectionList, TextInput, View } =
    jest.requireActual<typeof import('react-native')>('react-native');
  const mountedSheets = new Map<object, Record<string, unknown>>();
  const BottomSheet = React.forwardRef(function BottomSheet(
    props: {
      index?: number;
      onChange?: (index: number) => void;
      onAnimate?: (from: number, to: number) => void;
      onClose?: () => void;
      snapPoints?: unknown[];
      keyboardBehavior?: string;
      keyboardBlurBehavior?: string;
      enableBlurKeyboardOnGesture?: boolean;
      children?: React.ReactNode;
    },
    ref: React.Ref<unknown>,
  ) {
    const [current, setCurrent] = React.useState(props.index ?? 0);
    const [token] = React.useState(() => ({}));
    mountedSheets.set(token, props);
    React.useEffect(() => () => void mountedSheets.delete(token), [token]);
    const snapToIndex = (next: number) => {
      setCurrent(next);
      props.onChange?.(next);
      if (next < 0) props.onClose?.();
    };
    React.useImperativeHandle(ref, () => ({
      snapToIndex,
      expand: () => snapToIndex(2),
      collapse: () => snapToIndex(0),
      close: () => snapToIndex(-1),
    }));
    if (current < 0) return null;
    const drag = (next: number) => {
      props.onAnimate?.(current, next);
      setCurrent(next);
      props.onChange?.(next);
    };
    return React.createElement(
      View,
      {
        testID: 'bottom-sheet',
        accessibilityValue: { now: current },
        ...({
          onDrag: drag,
          snapPoints: props.snapPoints,
          keyboardBehavior: props.keyboardBehavior,
          keyboardBlurBehavior: props.keyboardBlurBehavior,
          enableBlurKeyboardOnGesture: props.enableBlurKeyboardOnGesture,
        } as object),
      },
      props.children,
    );
  });
  const BottomSheetFlatList = React.forwardRef(function BottomSheetFlatList(
    props: Record<string, unknown>,
    ref: React.Ref<unknown>,
  ) {
    React.useImperativeHandle(ref, () => ({ scrollToIndex: jest.fn(), scrollToOffset: jest.fn() }));
    return React.createElement(FlatList as never, props);
  });
  const BottomSheetScrollView = React.forwardRef(function BottomSheetScrollView(
    props: Record<string, unknown>,
    ref: React.Ref<unknown>,
  ) {
    return React.createElement(ScrollView as never, { ...props, ref } as never);
  });
  const BottomSheetSectionList = React.forwardRef(function BottomSheetSectionList(
    props: Record<string, unknown>,
    ref: React.Ref<unknown>,
  ) {
    return React.createElement(SectionList as never, { ...props, ref } as never);
  });
  const BottomSheetTextInput = React.forwardRef(function BottomSheetTextInput(
    props: Record<string, unknown>,
    ref: React.Ref<unknown>,
  ) {
    return React.createElement(TextInput as never, { ...props, ref } as never);
  });
  return {
    __esModule: true,
    default: BottomSheet,
    BottomSheetFlatList,
    BottomSheetScrollView,
    BottomSheetSectionList,
    BottomSheetTextInput,
    BottomSheetBackdrop: () => null,
    BottomSheetView: View,
    __mountedSheets: () => [...mountedSheets.values()],
  };
});

// The system menu of iOS (@expo/ui) is native: tests use the app's own menu
// (`AnchoredMenu`), as on Android.
jest.mock('@/components/nativeMenu', () => ({ NativeMenuView: null }));

// Haptics do nothing in tests; tests may check they were asked for.
jest.mock('expo-haptics', () => ({
  ImpactFeedbackStyle: { Light: 'light', Medium: 'medium' },
  NotificationFeedbackType: { Success: 'success', Warning: 'warning', Error: 'error' },
  selectionAsync: jest.fn(async () => undefined),
  impactAsync: jest.fn(async () => undefined),
  notificationAsync: jest.fn(async () => undefined),
}));

// The blur of the floating materials is native: a plain View in tests.
jest.mock('expo-blur', () => {
  const { View } = jest.requireActual<typeof import('react-native')>('react-native');
  return { BlurView: View };
});

// `expo-image` is native: a plain View that receives every prop (`source`, `cachePolicy`,
// `contentFit`, `recyclingKey`, `accessibilityLabel`, `testID`, `onError`…), so tests read them
// and `fireEvent(image, 'error')` calls `onError`. Prefetching and cache clearing resolve to true.
jest.mock('expo-image', () => {
  const { createElement } = jest.requireActual<typeof import('react')>('react');
  const { View } = jest.requireActual<typeof import('react-native')>('react-native');
  const Image = Object.assign((props: Record<string, unknown>) => createElement(View, props), {
    prefetch: jest.fn(async () => true),
    clearMemoryCache: jest.fn(async () => true),
    clearDiskCache: jest.fn(async () => true),
  });
  return { __esModule: true, Image };
});

// Liquid Glass is native: a plain View in tests (its props can be read), and
// unavailable (the blur is used) unless a test makes both checks return true.
jest.mock('expo-glass-effect', () => {
  const { View } = jest.requireActual<typeof import('react-native')>('react-native');
  return {
    GlassView: View,
    GlassContainer: View,
    isLiquidGlassAvailable: jest.fn(() => false),
    isGlassEffectAPIAvailable: jest.fn(() => false),
  };
});
