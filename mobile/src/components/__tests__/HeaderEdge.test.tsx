import { render, screen } from '@testing-library/react-native';
import { HeaderHeightContext } from 'expo-router/build/react-navigation/elements/index';
import type { ReactElement } from 'react';
import { Platform, StyleSheet } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { darkTheme, lightTheme, ThemeProvider } from '@/theme';

import { HeaderEdge, useHeaderEdge } from '../HeaderEdge';
import { Screen } from '../Screen';

function renderScreen(ui: ReactElement, scheme: 'light' | 'dark' = 'light', headerHeight = 116) {
  return render(
    <SafeAreaProvider
      initialMetrics={{
        frame: { x: 0, y: 0, width: 402, height: 874 },
        insets: { top: 62, left: 0, right: 0, bottom: 34 },
      }}
    >
      <ThemeProvider scheme={scheme}>
        <HeaderHeightContext.Provider value={headerHeight}>{ui}</HeaderHeightContext.Provider>
      </ThemeProvider>
    </SafeAreaProvider>,
  );
}

/** Stands where `FormHeader` stands: inside a `Screen`, asking for the iOS header edge. */
function EdgeRequest() {
  useHeaderEdge();
  return null;
}

afterEach(() => {
  Platform.OS = 'ios';
});

describe('the edge of the iOS form header (mock-ups « Formulaire »)', () => {
  it('draws the mock-up edge under the header at rest, over its whole height, light', async () => {
    await renderScreen(
      <Screen edges={['left', 'right', 'bottom']}>
        <EdgeRequest />
      </Screen>,
    );
    const edge = StyleSheet.flatten(screen.getByTestId('header-edge').props.style);
    expect(edge).toMatchObject({
      position: 'absolute',
      top: 0,
      height: 116,
      borderBottomWidth: 1,
      borderBottomColor: lightTheme.colors.compactBarEdge,
      boxShadow: lightTheme.boxShadows.compactBar,
    });
    // rgba(31,26,23,0.08) in the mock-up, a 1 px border under a bar.
    expect(lightTheme.colors.compactBarEdge).toBe('#1F1A1714');
    expect(screen.getByTestId('header-edge').props.pointerEvents).toBe('none');
  });

  it('draws the dark edge in dark', async () => {
    await renderScreen(
      <Screen edges={['left', 'right', 'bottom']}>
        <EdgeRequest />
      </Screen>,
      'dark',
    );
    const edge = StyleSheet.flatten(screen.getByTestId('header-edge').props.style);
    expect(edge.borderBottomColor).toBe(darkTheme.colors.compactBarEdge);
    expect(edge.boxShadow).toBe(darkTheme.boxShadows.compactBar);
  });

  it('is not drawn without a form header, or without a header height', async () => {
    await renderScreen(<Screen edges={['left', 'right', 'bottom']} />);
    expect(screen.queryByTestId('header-edge')).toBeNull();
    await renderScreen(
      <Screen edges={['left', 'right', 'bottom']}>
        <EdgeRequest />
      </Screen>,
      'light',
      0,
    );
    expect(screen.queryByTestId('header-edge')).toBeNull();
  });

  it('is not drawn on Android, whose form header is a flat bar with no edge', async () => {
    Platform.OS = 'android';
    await renderScreen(
      <Screen edges={['left', 'right', 'bottom']}>
        <EdgeRequest />
      </Screen>,
    );
    expect(screen.queryByTestId('header-edge')).toBeNull();
  });

  it('draws by itself under any header height it is given', async () => {
    await renderScreen(<HeaderEdge />, 'light', 100.5);
    expect(StyleSheet.flatten(screen.getByTestId('header-edge').props.style).height).toBe(100.5);
  });
});
