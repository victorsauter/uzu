import { act, render, screen } from '@testing-library/react-native';
import { HeaderHeightContext } from 'expo-router/build/react-navigation/elements/index';
import { createRef } from 'react';
import { Platform, Text, type ScrollViewInstance } from 'react-native';

import { ThemeProvider } from '@/theme';

import { Screen } from '../Screen';

describe('a screen that shows a refusal at its top', () => {
  const original = Platform.OS;
  afterEach(() => {
    Platform.OS = original;
  });

  async function refuse(os: typeof Platform.OS, headerHeight: number) {
    Platform.OS = os;
    const scrollRef = createRef<ScrollViewInstance>();
    const ui = (refusal: string | null) => (
      <HeaderHeightContext.Provider value={headerHeight}>
        <ThemeProvider scheme="light">
          <Screen testID="page" scrollRef={scrollRef} scrollToTopOn={refusal}>
            <Text>contenu</Text>
          </Screen>
        </ThemeProvider>
      </HeaderHeightContext.Provider>
    );
    await render(ui(null));
    const scrollTo = jest.spyOn(scrollRef.current!, 'scrollTo').mockImplementation(() => {});
    expect(screen.getByTestId('page').props.scrollToOverflowEnabled).toBe(false);
    await act(async () => screen.rerender(ui('Refusé')));
    return scrollTo;
  }

  it('scrolls back to its top', async () => {
    const scrollTo = await refuse('android', 80);
    expect(scrollTo).toHaveBeenCalledTimes(1);
    expect((scrollTo.mock.calls[0]![0] as { y: number }).y).toBeCloseTo(0);
    expect(screen.getByTestId('page').props.scrollToOverflowEnabled).toBe(false);
  });

  it('stops below the glass header on iOS, where the content is inset by the system', async () => {
    const scrollTo = await refuse('ios', 116);
    expect(scrollTo).toHaveBeenCalledWith({ y: -116, animated: true });
    expect(screen.getByTestId('page').props.scrollToOverflowEnabled).toBe(true);
  });
});
