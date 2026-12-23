import { render, screen, waitFor } from '@testing-library/react-native';
import { useFonts } from 'expo-font';
import { SplashScreen } from 'expo-router';
import { Platform, StyleSheet, Text } from 'react-native';

import { cacheStorage, createCacheStorage } from '@/api/cacheStorage';
import { Text as AppText } from '@/components';
import { t } from '@/strings';
import { fonts } from '@/theme';

import { BackupExclusion } from '../../../modules/backup-exclusion';
import { AppProviders } from '../AppProviders';

// Outside the router's test renderer, the provider waits for native insets: use the library's mock.
jest.mock(
  'react-native-safe-area-context',
  () => jest.requireActual<{ default: object }>('react-native-safe-area-context/jest/mock').default,
);
// Only its root view is used here; the real module schedules UI-runtime bindings Jest cannot run.
jest.mock('react-native-gesture-handler', () => ({
  GestureHandlerRootView: jest.requireActual<typeof import('react-native')>('react-native').View,
}));

// The splash screen is native: a spy replaces it, to see when the screen asks for it to go.
jest.mock('expo-router', () => ({
  ...jest.requireActual<typeof import('expo-router')>('expo-router'),
  SplashScreen: { hide: jest.fn(), preventAutoHideAsync: jest.fn() },
}));

const mockedUseFonts = jest.mocked(useFonts);

describe('AppProviders, display typeface (ADR 0067)', () => {
  afterEach(() => {
    mockedUseFonts.mockReturnValue([false, new Error('not loaded in tests')]);
    jest.mocked(SplashScreen.hide).mockClear();
  });

  it('still renders the app when the font fails, in the system font', async () => {
    mockedUseFonts.mockReturnValue([false, new Error('network')]);
    await render(
      <AppProviders configError={undefined}>
        <AppText variant="title">titre</AppText>
      </AppProviders>,
    );
    const style = StyleSheet.flatten(screen.getByText('titre').props.style);
    expect(style.fontFamily).toBeUndefined();
    expect(style.fontWeight).toBe('700');
  });

  it('gives the display face to the app once the font is loaded', async () => {
    mockedUseFonts.mockReturnValue([true, null]);
    await render(
      <AppProviders configError={undefined}>
        <AppText variant="title">titre</AppText>
      </AppProviders>,
    );
    expect(StyleSheet.flatten(screen.getByText('titre').props.style).fontFamily).toBe(
      fonts.display,
    );
  });

  it('renders the app while the font is loading (the splash screen is what waits)', async () => {
    mockedUseFonts.mockReturnValue([false, null]);
    await render(
      <AppProviders configError={undefined}>
        <AppText variant="title">titre</AppText>
      </AppProviders>,
    );
    expect(StyleSheet.flatten(screen.getByText('titre').props.style).fontFamily).toBeUndefined();
  });

  it('holds the splash screen of the configuration error until the font has answered', async () => {
    const hide = jest.mocked(SplashScreen.hide);
    mockedUseFonts.mockReturnValue([false, null]);
    const { unmount } = await render(
      <AppProviders configError="missingApiUrl">
        <Text>app</Text>
      </AppProviders>,
    );
    expect(hide).not.toHaveBeenCalled();
    await unmount();

    mockedUseFonts.mockReturnValue([false, new Error('network')]);
    await render(
      <AppProviders configError="missingApiUrl">
        <Text>app</Text>
      </AppProviders>,
    );
    expect(hide).toHaveBeenCalled();
  });
});

describe('AppProviders', () => {
  it('renders the app when the configuration is valid', async () => {
    await render(
      <AppProviders configError={undefined}>
        <Text>app</Text>
      </AppProviders>,
    );
    expect(screen.getByText('app')).toBeTruthy();
  });

  it.each([
    ['missingApiUrl', t.errors.configMissingApiUrl],
    ['insecureApiUrl', t.errors.configInsecureApiUrl],
  ] as const)('shows a configuration error instead of the app (%s)', async (error, message) => {
    await render(
      <AppProviders configError={error}>
        <Text>app</Text>
      </AppProviders>,
    );
    expect(screen.getByText(t.errors.configTitle)).toBeTruthy();
    expect(screen.getByText(message)).toBeTruthy();
    expect(screen.queryByText('app')).toBeNull();
  });
});

describe('AppProviders, saved cache of an earlier version (ADR 0076)', () => {
  const files = jest.requireMock<{ __files: Set<string> }>('expo-file-system').__files;
  const exclude = jest.mocked(BackupExclusion!.prepareDirectoryAsync);

  beforeEach(() => {
    jest.replaceProperty(Platform, 'OS', 'ios');
    // The storage of the app gets ready once per launch: a new one makes each test a new launch.
    jest.spyOn(cacheStorage, 'prepare').mockImplementation(createCacheStorage().prepare);
    files.add('file:///documents/SQLite/ExpoSQLiteStorage');
    files.add('file:///documents/SQLite/ExpoSQLiteStorage-wal');
  });
  afterEach(() => {
    jest.restoreAllMocks();
    files.clear();
  });

  it.each([
    ['nobody is signed in', undefined],
    ['the configuration is wrong', 'missingApiUrl'],
  ] as const)('leaves the device backups at start-up when %s', async (_case, configError) => {
    await render(
      <AppProviders configError={configError}>
        <Text>app</Text>
      </AppProviders>,
    );

    await waitFor(() => expect(files.size).toBe(0));
    expect(exclude).toHaveBeenCalledTimes(1);
  });
});
