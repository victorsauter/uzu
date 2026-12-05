import { fireEvent, screen } from '@testing-library/react-native';
import { Platform, StyleSheet, Text } from 'react-native';

import { renderWithTheme } from '@/test/render';

import { lightTheme } from '@/theme';

import {
  measureScreenTop,
  paddingAboveFooter,
  Screen,
  screenEdges,
  scrollTargetToReveal,
} from '../Screen';

// Records the props `Screen` gives to `KeyboardAvoidingView`.
const mockKeyboardAvoidingView = jest.fn();
jest.mock('react-native', () => {
  const actual = jest.requireActual<typeof import('react-native')>('react-native');
  const React = jest.requireActual<typeof import('react')>('react');
  const props = Object.create(actual) as Record<string, unknown>;
  Object.defineProperty(props, 'KeyboardAvoidingView', {
    get: () => (p: { children?: React.ReactNode }) => {
      mockKeyboardAvoidingView(p);
      return React.createElement(actual.View, null, p.children);
    },
  });
  return props;
});

describe('Screen keyboard avoidance', () => {
  const original = Platform.OS;
  afterEach(() => {
    Platform.OS = original;
    mockKeyboardAvoidingView.mockClear();
  });

  it.each(['ios', 'android'] as const)('pads for the keyboard on %s', async (os) => {
    Platform.OS = os;
    await renderWithTheme(
      <Screen>
        <Text>contenu</Text>
      </Screen>,
    );
    expect(screen.getByText('contenu')).toBeTruthy();
    expect(mockKeyboardAvoidingView.mock.calls.at(-1)![0].behavior).toBe('padding');
    expect(mockKeyboardAvoidingView.mock.calls.at(-1)![0].enabled).toBe(true);
  });

  it('stops avoiding the keyboard when asked to', async () => {
    await renderWithTheme(
      <Screen avoidKeyboard={false}>
        <Text>contenu</Text>
      </Screen>,
    );
    expect(screen.getByText('contenu')).toBeTruthy();
    expect(mockKeyboardAvoidingView.mock.calls.at(-1)![0].enabled).toBe(false);
  });
});

describe('the top of the screen given to the keyboard avoidance', () => {
  const original = Platform.OS;
  afterEach(() => {
    Platform.OS = original;
  });

  // Below a header, edge-to-edge: 80 from the top of the screen, but Android's
  // `measureInWindow` leaves out the 24 of the status bar.
  const view = {
    measure: jest.fn((callback: (...values: number[]) => void) => callback(0, 0, 400, 800, 0, 80)),
    measureInWindow: jest.fn((callback: (...values: number[]) => void) =>
      callback(0, Platform.OS === 'android' ? 56 : 80, 400, 800),
    ),
  } as unknown as Parameters<typeof measureScreenTop>[0];

  it.each([
    ['android', 80],
    ['ios', 80],
  ] as const)('is measured from the top of the screen on %s', (os, expected) => {
    Platform.OS = os;
    const onTop = jest.fn();
    measureScreenTop(view, onTop);
    expect(onTop).toHaveBeenCalledWith(expected);
  });

  it('does nothing before the view exists', () => {
    const onTop = jest.fn();
    measureScreenTop(null, onTop);
    expect(onTop).not.toHaveBeenCalled();
  });
});

describe('a docked footer (the ActionBar)', () => {
  const { spacing } = lightTheme;
  const contentStyle = () =>
    StyleSheet.flatten(screen.getByTestId('form').props.contentContainerStyle);

  it('pads the content by the footer height and a section gap, so that the last title stays visible', () => {
    expect(paddingAboveFooter(110, 24, 16)).toBe(134);
    expect(paddingAboveFooter(0, 24, 16)).toBe(16);
  });

  it('leaves the bottom safe area to the footer, and only then', () => {
    expect(screenEdges(['left', 'right', 'bottom'], true)).toEqual(['left', 'right']);
    expect(screenEdges(['left', 'right', 'bottom'], false)).toEqual(['left', 'right', 'bottom']);
    expect(screenEdges(['top', 'left', 'right'], true)).toEqual(['top', 'left', 'right']);
  });

  it('lays the footer over the content and pads the scroll by its measured height', async () => {
    await renderWithTheme(
      <Screen testID="form" footer={<Text>barre</Text>}>
        <Text>contenu</Text>
      </Screen>,
    );
    expect(screen.getByText('barre')).toBeTruthy();
    const footer = screen.getByTestId('screen-footer');
    expect(StyleSheet.flatten(footer.props.style)).toMatchObject({
      position: 'absolute',
      bottom: 0,
    });
    // Before it is measured, the usual padding.
    expect(contentStyle().paddingBottom).toBe(spacing.lg);
    await fireEvent(footer, 'layout', {
      nativeEvent: { layout: { x: 0, y: 700, width: 390, height: 100 } },
    });
    expect(contentStyle().paddingBottom).toBe(100 + spacing.xl);
    expect(screen.getByTestId('form').props.scrollIndicatorInsets).toEqual({ bottom: 100 });
  });

  it('lets the content end right on the footer when asked (a thread)', async () => {
    await renderWithTheme(
      <Screen
        testID="thread"
        scroll={false}
        padded={false}
        footer={<Text>barre</Text>}
        footerGap="none"
      >
        <Text>contenu</Text>
      </Screen>,
    );
    await fireEvent(screen.getByTestId('screen-footer'), 'layout', {
      nativeEvent: { layout: { x: 0, y: 700, width: 390, height: 100 } },
    });
    expect(StyleSheet.flatten(screen.getByTestId('thread').props.style).paddingBottom).toBe(100);
  });

  it('still avoids the keyboard with a footer: the footer rides on the padded view', async () => {
    await renderWithTheme(
      <Screen footer={<Text>barre</Text>}>
        <Text>contenu</Text>
      </Screen>,
    );
    const props = mockKeyboardAvoidingView.mock.calls.at(-1)![0];
    expect(props.behavior).toBe('padding');
    expect(props.enabled).toBe(true);
  });

  it('changes nothing for a screen without a footer', async () => {
    await renderWithTheme(
      <Screen testID="form">
        <Text>contenu</Text>
      </Screen>,
    );
    expect(screen.queryByTestId('screen-footer')).toBeNull();
    expect(contentStyle().paddingBottom).toBeUndefined();
    expect(contentStyle().padding).toBe(spacing.lg);
    expect(screen.getByTestId('form').props.scrollIndicatorInsets).toBeUndefined();
  });

  it('pads a non-scrolling screen the same way', async () => {
    await renderWithTheme(
      <Screen testID="form" scroll={false} footer={<Text>barre</Text>}>
        <Text>contenu</Text>
      </Screen>,
    );
    await fireEvent(screen.getByTestId('screen-footer'), 'layout', {
      nativeEvent: { layout: { x: 0, y: 700, width: 390, height: 80 } },
    });
    expect(StyleSheet.flatten(screen.getByTestId('form').props.style).paddingBottom).toBe(
      80 + spacing.xl,
    );
  });
});

describe('scrollTargetToReveal', () => {
  // Window coordinates: the visible part runs from 100 to 500 (keyboard and docked bar below it).
  const base = { offset: 0, visibleTop: 100, visibleBottom: 500, margin: 16 };

  it('leaves a field that is in view where it is', () => {
    expect(scrollTargetToReveal({ ...base, fieldTop: 200, fieldBottom: 250 })).toBeNull();
  });

  it('scrolls a field hidden under the docked footer or the keyboard up into view', () => {
    // Bottom at 600 + 16 margin, the visible part ends at 500: scroll by 116.
    expect(scrollTargetToReveal({ ...base, offset: 40, fieldTop: 540, fieldBottom: 600 })).toBe(
      156,
    );
  });

  it('never pushes the top of a tall field out of view', () => {
    // It would need 516 to show the bottom, but only 384 before the top (600) reaches the edge.
    expect(scrollTargetToReveal({ ...base, fieldTop: 600, fieldBottom: 1000 })).toBe(484);
  });

  it('brings back a field that sits above the visible part', () => {
    expect(scrollTargetToReveal({ ...base, offset: 300, fieldTop: 60, fieldBottom: 110 })).toBe(
      244,
    );
  });

  it('does nothing while the visible part is unknown or empty', () => {
    expect(
      scrollTargetToReveal({ ...base, visibleBottom: 100, fieldTop: 540, fieldBottom: 600 }),
    ).toBeNull();
  });
});
