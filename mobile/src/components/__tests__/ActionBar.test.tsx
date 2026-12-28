import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { useEffect, type ReactElement } from 'react';
import { Keyboard, Platform, StyleSheet, Text, type StyleProp, type ViewStyle } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { setFontScale } from '@/test/fontScale';
import { darkTheme, lightTheme, ThemeProvider } from '@/theme';

import { ActionBar, actionBarBottomPadding, actionBarLayout, ToastProvider, useToast } from '..';

const { spacing, controlHeights } = lightTheme;

/** An iPhone with a home indicator: 34 at the bottom. */
const SAFE_BOTTOM = 34;

function inApp(ui: ReactElement, scheme: 'light' | 'dark' = 'light') {
  return (
    <SafeAreaProvider
      initialMetrics={{
        frame: { x: 0, y: 0, width: 390, height: 844 },
        insets: { top: 47, left: 0, right: 0, bottom: SAFE_BOTTOM },
      }}
    >
      <ThemeProvider scheme={scheme}>{ui}</ThemeProvider>
    </SafeAreaProvider>
  );
}

const renderBar = (ui: ReactElement) => render(inApp(ui));

/** The keyboard listeners the bar registers, by event name, to fire them. */
function captureKeyboard() {
  const listeners = new Map<string, () => void>();
  jest.spyOn(Keyboard, 'addListener').mockImplementation(((event: string, listener: () => void) => {
    listeners.set(event, listener);
    return { remove: () => listeners.delete(event) };
  }) as unknown as typeof Keyboard.addListener);
  return listeners;
}

/** The padding under the buttons: the bar's material is the parent of the note and the buttons. */
const materialStyle = (): ViewStyle =>
  StyleSheet.flatten(
    (
      screen.getByTestId('action-bar-buttons').parent as unknown as {
        props: { style: StyleProp<ViewStyle> };
      }
    ).props.style,
  ) ?? {};

const buttonsStyle = () => StyleSheet.flatten(screen.getByTestId('action-bar-buttons').props.style);

afterEach(() => {
  Platform.OS = 'ios';
  jest.restoreAllMocks();
});

describe('actionBarBottomPadding', () => {
  it('keeps the content clear of the bottom safe area while the keyboard is down', () => {
    expect(actionBarBottomPadding({ safeBottom: 34, keyboardVisible: false, minimum: 12 })).toBe(
      34,
    );
  });

  it('keeps at least the minimum on a screen without a bottom inset', () => {
    expect(actionBarBottomPadding({ safeBottom: 0, keyboardVisible: false, minimum: 12 })).toBe(12);
  });

  it('drops the safe area while the keyboard is up: the bar sits on the keyboard', () => {
    expect(actionBarBottomPadding({ safeBottom: 34, keyboardVisible: true, minimum: 12 })).toBe(12);
  });
});

describe('actionBarLayout', () => {
  it.each([
    [{ hasSecondary: false, hasLeading: false, largeText: false }, 'single'],
    [{ hasSecondary: false, hasLeading: false, largeText: true }, 'single'],
    [{ hasSecondary: true, hasLeading: false, largeText: false }, 'row'],
    [{ hasSecondary: false, hasLeading: true, largeText: false }, 'row'],
    [{ hasSecondary: true, hasLeading: false, largeText: true }, 'stack'],
    [{ hasSecondary: false, hasLeading: true, largeText: true }, 'stack'],
  ] as const)('lays out %j as %s', (input, expected) => {
    expect(actionBarLayout(input)).toBe(expected);
  });
});

describe('ActionBar', () => {
  it('holds one primary button of 52', async () => {
    const onPress = jest.fn();
    await renderBar(<ActionBar primary={{ label: 'Inscrire Filou', onPress }} />);
    const button = screen.getByRole('button', { name: 'Inscrire Filou' });
    expect(StyleSheet.flatten(button.props.style).minHeight).toBe(controlHeights.lg);
    expect(StyleSheet.flatten(button.props.style).backgroundColor).toBe(lightTheme.colors.primary);
    await fireEvent.press(button);
    expect(onPress).toHaveBeenCalled();
  });

  it('draws the main action tonal when asked: « Modifier mon inscription » (#81)', async () => {
    const onPress = jest.fn();
    await renderBar(
      <ActionBar primary={{ label: 'Modifier mon inscription', onPress, variant: 'tonal' }} />,
    );
    const button = screen.getByRole('button', { name: 'Modifier mon inscription' });
    expect(StyleSheet.flatten(button.props.style)).toMatchObject({
      minHeight: controlHeights.lg,
      backgroundColor: lightTheme.colors.primarySoft,
    });
    await fireEvent.press(button);
    expect(onPress).toHaveBeenCalled();
  });

  it.each([
    ['light', lightTheme],
    ['dark', darkTheme],
  ] as const)(
    'draws a main action that takes something back in soft red: « Retirer la validation » (%s)',
    async (scheme, { colors }) => {
      const onPress = jest.fn();
      await render(
        inApp(
          <ActionBar
            primary={{ label: 'Retirer la validation', onPress, variant: 'dangerSoft' }}
          />,
          scheme,
        ),
      );
      const button = screen.getByRole('button', { name: 'Retirer la validation' });
      expect(StyleSheet.flatten(button.props.style)).toMatchObject({
        minHeight: controlHeights.lg,
        backgroundColor: colors.dangerSoft,
      });
      expect(StyleSheet.flatten(screen.getByText('Retirer la validation').props.style).color).toBe(
        colors.danger,
      );
      await fireEvent.press(button);
      expect(onPress).toHaveBeenCalled();
    },
  );

  it('shows a refusal in the danger colour, before the reason and the summary', async () => {
    const bar = (error: string | null, disabled = false) => (
      <ActionBar
        primary={{ label: 'Publier', onPress: () => {}, disabled }}
        reason="Ajoute une photo"
        summary="2 photos"
        error={error}
      />
    );
    const { rerender } = await renderBar(bar('Pas de connexion'));
    const note = screen.getByTestId('action-bar-note');
    expect(note).toHaveTextContent('Pas de connexion');
    expect(note.props.accessibilityLiveRegion).toBe('polite');
    expect(StyleSheet.flatten(note.props.style).color).toBe(lightTheme.colors.danger);

    await rerender(inApp(bar('Pas de connexion', true)));
    expect(screen.getByTestId('action-bar-note')).toHaveTextContent('Pas de connexion');
    await rerender(inApp(bar(null)));
    expect(screen.getByTestId('action-bar-note')).toHaveTextContent('2 photos');
    expect(StyleSheet.flatten(screen.getByTestId('action-bar-note').props.style).color).toBe(
      lightTheme.colors.textMuted,
    );
  });

  it('shows the reason of a disabled primary just above it, and only while it is disabled', async () => {
    const { rerender } = await renderBar(
      <ActionBar
        primary={{ label: 'Inscrire', onPress: () => {}, disabled: true }}
        reason="Choisis au moins un chien"
      />,
    );
    expect(screen.getByRole('button', { name: 'Inscrire' })).toBeDisabled();
    const note = screen.getByTestId('action-bar-note');
    expect(note).toHaveTextContent('Choisis au moins un chien');
    // Above the buttons: the note comes first in its parent.
    const children = (note.parent as { children: unknown[] }).children;
    expect(children.indexOf(note)).toBeLessThan(
      children.indexOf(screen.getByTestId('action-bar-buttons')),
    );

    await rerender(
      <SafeAreaProvider>
        <ThemeProvider scheme="light">
          <ActionBar
            primary={{ label: 'Inscrire', onPress: () => {} }}
            reason="Choisis au moins un chien"
          />
        </ThemeProvider>
      </SafeAreaProvider>,
    );
    expect(screen.queryByText('Choisis au moins un chien')).toBeNull();
  });

  it('shows a short summary when there is no reason to give', async () => {
    await renderBar(
      <ActionBar primary={{ label: 'Inscrire', onPress: () => {} }} summary="2 chiens choisis" />,
    );
    expect(screen.getByTestId('action-bar-note')).toHaveTextContent('2 chiens choisis');
  });

  it('pairs a tonal secondary with the primary, side by side at the normal text size', async () => {
    await renderBar(
      <ActionBar
        primary={{ label: 'Publier', onPress: () => {} }}
        secondary={{ label: 'Brouillon', onPress: () => {} }}
      />,
    );
    expect(
      StyleSheet.flatten(screen.getByRole('button', { name: 'Brouillon' }).props.style)
        .backgroundColor,
    ).toBe(lightTheme.colors.primarySoft);
    expect(buttonsStyle().flexDirection).toBe('row');
  });

  it('stacks its buttons at 130 % text, the primary first, just under its reason', async () => {
    setFontScale(1.3);
    await renderBar(
      <ActionBar
        primary={{ label: 'Publier', onPress: () => {}, disabled: true }}
        secondary={{ label: 'Brouillon', onPress: () => {} }}
        reason="Ajoute une photo"
      />,
    );
    expect(buttonsStyle().flexDirection).not.toBe('row');
    const stack = screen.getByTestId('action-bar-buttons');
    const children = stack.children as unknown[];
    const note = children.indexOf(screen.getByTestId('action-bar-note'));
    const primary = children.indexOf(screen.getByTestId('action-bar-primary').parent);
    const secondary = children.indexOf(screen.getByTestId('action-bar-secondary').parent);
    expect(note).toBeGreaterThanOrEqual(0);
    expect(primary).toBe(note + 1);
    expect(secondary).toBe(primary + 1);
  });

  it('puts a leading element (the dog selector) on the line of the primary', async () => {
    await renderBar(
      <ActionBar
        primary={{ label: 'Inscrire', onPress: () => {} }}
        leading={<Text>chiens</Text>}
      />,
    );
    expect(screen.getByText('chiens')).toBeTruthy();
    expect(buttonsStyle().flexDirection).toBe('row');
  });

  it('keeps the label of the primary on one line beside a leading element: the leading one gives way', async () => {
    await renderBar(
      <ActionBar
        primary={{ label: 'Inscrire', onPress: () => {} }}
        leading={<Text>chiens</Text>}
      />,
    );
    // The primary never shrinks below its label (no « Inscri / re »); the selector shrinks instead.
    expect(StyleSheet.flatten(screen.getByTestId('action-bar-primary-slot').props.style)).toEqual({
      flexGrow: 1,
      flexShrink: 0,
    });
    expect(StyleSheet.flatten(screen.getByTestId('action-bar-leading').props.style)).toMatchObject({
      flexShrink: 1,
      minWidth: 0,
    });
  });

  it('keeps clear of the home indicator, and drops it when the keyboard comes up (iOS: will show)', async () => {
    const listeners = captureKeyboard();
    await renderBar(<ActionBar primary={{ label: 'Enregistrer', onPress: () => {} }} />);
    expect(materialStyle().paddingBottom).toBe(SAFE_BOTTOM);
    expect(listeners.has('keyboardWillShow')).toBe(true);

    await act(async () => listeners.get('keyboardWillShow')!());
    expect(materialStyle().paddingBottom).toBe(spacing.md);

    await act(async () => listeners.get('keyboardWillHide')!());
    expect(materialStyle().paddingBottom).toBe(SAFE_BOTTOM);
  });

  it('has 12 above its buttons on iOS and 16 from its top edge on Android (the mock-up: 15 + the 1 px border)', async () => {
    await renderBar(<ActionBar primary={{ label: 'Enregistrer', onPress: () => {} }} />);
    expect(materialStyle().paddingTop).toBe(12);
    Platform.OS = 'android';
    await renderBar(<ActionBar primary={{ label: 'Enregistrer', onPress: () => {} }} />);
    expect(materialStyle().paddingTop).toBe(15);
  });

  it('rounds its top corners to 24 on iOS and stays square on Android (the mock-ups)', async () => {
    await renderBar(<ActionBar primary={{ label: 'Enregistrer', onPress: () => {} }} />);
    expect(materialStyle()).toMatchObject({ borderTopLeftRadius: 24, borderTopRightRadius: 24 });
    Platform.OS = 'android';
    await renderBar(<ActionBar primary={{ label: 'Enregistrer', onPress: () => {} }} />);
    expect(materialStyle().borderTopLeftRadius).toBeUndefined();
  });

  it('follows the keyboard once it has shown on Android', async () => {
    Platform.OS = 'android';
    const listeners = captureKeyboard();
    await renderBar(<ActionBar primary={{ label: 'Enregistrer', onPress: () => {} }} />);
    expect(listeners.has('keyboardDidShow')).toBe(true);
    await act(async () => listeners.get('keyboardDidShow')!());
    expect(materialStyle().paddingBottom).toBe(spacing.md);
  });

  it('gives its height, so that a scroll view pads its content', async () => {
    const onHeightChange = jest.fn();
    await renderBar(
      <ActionBar
        testID="bar"
        primary={{ label: 'Enregistrer', onPress: () => {} }}
        onHeightChange={onHeightChange}
      />,
    );
    await fireEvent(screen.getByTestId('bar'), 'layout', {
      nativeEvent: { layout: { x: 0, y: 0, width: 390, height: 110.4 } },
    });
    expect(onHeightChange).toHaveBeenCalledWith(110);
  });

  it('keeps the toast above it', async () => {
    const toast: { current: ReturnType<typeof useToast> | null } = { current: null };
    function Trigger() {
      const api = useToast();
      useEffect(() => {
        toast.current = api;
      });
      return null;
    }
    await renderBar(
      <ToastProvider>
        <Trigger />
        <ActionBar testID="bar" primary={{ label: 'Enregistrer', onPress: () => {} }} />
      </ToastProvider>,
    );
    await fireEvent(screen.getByTestId('bar'), 'layout', {
      nativeEvent: { layout: { x: 0, y: 0, width: 390, height: 120 } },
    });
    await act(async () => toast.current!.show({ message: 'Enregistré' }));
    expect(StyleSheet.flatten(screen.getByTestId('toast-host').props.style).bottom).toBe(
      120 + spacing.md,
    );
  });
});
