import { render, screen } from '@testing-library/react-native';
import { HeaderHeightContext } from 'expo-router/build/react-navigation/elements/index';
import { Dimensions, StyleSheet, Text as NativeText } from 'react-native';

import { darkTheme, headerMetrics, lightTheme } from '@/theme';

import {
  backHeaderOptions,
  FormHeaderTitle,
  formHeaderOptions,
  stackScreenOptions,
  useHeaderInsetBehavior,
} from '../stackHeader';
import { renderWithTheme } from '@/test/render';

describe('stack header options (charter 3.7 and 9)', () => {
  it('iOS: sets no background of its own, so the system draws the glass header', () => {
    const options = stackScreenOptions(lightTheme, 'ios');
    expect(options.headerStyle).toBeUndefined();
    expect(options.headerBackground).toBeUndefined();
    expect(options.headerTintColor).toBe(lightTheme.colors.primary);
  });

  it('iOS: the system chrome follows the app theme, not only the device', () => {
    expect(stackScreenOptions(lightTheme, 'ios').headerUserInterfaceStyle).toBe('light');
    expect(stackScreenOptions(darkTheme, 'ios').headerUserInterfaceStyle).toBe('dark');
  });

  it('Android: an opaque surface bar with a left-aligned title and a hairline under it', () => {
    const options = stackScreenOptions(lightTheme, 'android');
    expect(options.headerStyle).toEqual({ backgroundColor: lightTheme.colors.surface });
    expect(options.headerTitleAlign).toBe('left');
    expect(options.headerBackground).toBeDefined();
  });

  it('keeps the form cancel as a native item on iOS (not a custom view in a glass capsule)', () => {
    const options = formHeaderOptions({
      title: 'Titre',
      onCancel: () => {},
      theme: lightTheme,
      os: 'ios',
    });
    expect(options.headerLeft).toBeUndefined();
    expect(options.unstable_headerLeftItems).toBeDefined();
    expect(options.headerTitle).toBeDefined();
  });
});

describe('backHeaderOptions', () => {
  it.each(['ios', 'android'] as const)('%s: undoes every option of a form header', (os) => {
    const form = formHeaderOptions({ title: 'Titre', onCancel: () => {}, theme: lightTheme, os });
    const back = backHeaderOptions({ title: 'Titre', theme: lightTheme, os });
    const stack: Record<string, unknown> = stackScreenOptions(lightTheme, os);
    // The navigator merges the options a screen sets over the previous ones.
    const merged: Record<string, unknown> = { ...form, ...back };
    for (const key of Object.keys(form).filter((name) => name !== 'title')) {
      if (key === 'headerBackground') expect(merged[key]).not.toBe(form.headerBackground);
      else expect(merged[key]).toEqual(stack[key]);
    }
  });
});

describe('FormHeaderTitle', () => {
  it('is one line, kept clear of « Annuler » so the title stays centred', async () => {
    await renderWithTheme(<FormHeaderTitle>Je peux garder des chiens</FormHeaderTitle>);
    const title = screen.getByText('Je peux garder des chiens');
    expect(title.props.numberOfLines).toBe(1);
    expect(headerMetrics.sideReserve).toBeGreaterThan(0);
    expect(StyleSheet.flatten(title.props.style).maxWidth).toBe(
      Dimensions.get('window').width - 2 * headerMetrics.sideReserve,
    );
  });

  it('shrinks a title that does not fit before it is cut', async () => {
    await renderWithTheme(<FormHeaderTitle>Demander un changement</FormHeaderTitle>);
    const title = screen.getByText('Demander un changement');
    expect(title.props.adjustsFontSizeToFit).toBe(true);
    expect(title.props.minimumFontScale).toBe(headerMetrics.titleMinimumScale);
    expect(headerMetrics.titleMinimumScale).toBe(0.85);
    expect(title.props.numberOfLines).toBe(1);
  });
});

describe('useHeaderInsetBehavior', () => {
  function Probe({ os }: { os: 'ios' | 'android' }) {
    return <NativeText>{useHeaderInsetBehavior(os)}</NativeText>;
  }

  it('insets the content below the glass header only when a header is shown on iOS', async () => {
    await render(
      <HeaderHeightContext.Provider value={96}>
        <Probe os="ios" />
      </HeaderHeightContext.Provider>,
    );
    expect(screen.getByText('automatic')).toBeTruthy();
  });

  it('does not inset a screen without a header (tabs, walk detail), nor on Android', async () => {
    await render(
      <>
        <Probe os="ios" />
        <HeaderHeightContext.Provider value={96}>
          <Probe os="android" />
        </HeaderHeightContext.Provider>
      </>,
    );
    expect(screen.getAllByText('never')).toHaveLength(2);
  });
});
