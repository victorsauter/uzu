import { act, renderHook } from '@testing-library/react-native';
import { useFonts } from 'expo-font';

import { fonts } from '@/theme';

import { DISPLAY_FONT_TIMEOUT_MS, useDisplayFont } from '../displayFont';

const mockedUseFonts = jest.mocked(useFonts);

afterEach(() => {
  jest.useRealTimers();
});

describe('useDisplayFont', () => {
  it('asks expo-font for the two weights, one family name per file', async () => {
    mockedUseFonts.mockReturnValue([true, null]);
    await renderHook(() => useDisplayFont());
    const files = mockedUseFonts.mock.calls.at(-1)![0] as Record<string, unknown>;
    expect(Object.keys(files).sort()).toEqual([fonts.display, fonts.displayBold].sort());
  });

  it('is ready once the fonts are loaded', async () => {
    mockedUseFonts.mockReturnValue([true, null]);
    const { result } = await renderHook(() => useDisplayFont());
    expect(result.current).toBe('ready');
  });

  it('has failed when loading fails, so the app starts in the system font', async () => {
    mockedUseFonts.mockReturnValue([false, new Error('network')]);
    const { result } = await renderHook(() => useDisplayFont());
    expect(result.current).toBe('failed');
  });

  it('waits while loading, then gives up after the timeout (never blocks for ever)', async () => {
    jest.useFakeTimers();
    mockedUseFonts.mockReturnValue([false, null]);
    const { result } = await renderHook(() => useDisplayFont());
    expect(result.current).toBe('loading');

    await act(() => jest.advanceTimersByTime(DISPLAY_FONT_TIMEOUT_MS - 1));
    expect(result.current).toBe('loading');
    await act(() => jest.advanceTimersByTime(1));
    expect(result.current).toBe('failed');
  });

  it('becomes ready if the font arrives after the timeout', async () => {
    jest.useFakeTimers();
    mockedUseFonts.mockReturnValue([false, null]);
    const { result, rerender } = await renderHook(() => useDisplayFont());
    await act(() => jest.advanceTimersByTime(DISPLAY_FONT_TIMEOUT_MS));
    expect(result.current).toBe('failed');

    mockedUseFonts.mockReturnValue([true, null]);
    await rerender({});
    expect(result.current).toBe('ready');
  });
});
