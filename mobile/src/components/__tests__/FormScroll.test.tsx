import { act, screen } from '@testing-library/react-native';
import * as Haptics from 'expo-haptics';
import { createRef, useEffect } from 'react';
import { Text, type ScrollViewInstance } from 'react-native';
import * as Reanimated from 'react-native-reanimated';

import { renderWithTheme } from '@/test/render';
import { lightTheme } from '@/theme';

import {
  createFieldRegistry,
  FieldAnchor,
  FormScrollProvider,
  shakeSteps,
  useScrollToFirstError,
} from '../FormScroll';

jest.mock('react-native-reanimated', () => {
  const actual = jest.requireActual('react-native-reanimated');
  return {
    ...actual,
    __esModule: true,
    withTiming: jest.fn(actual.withTiming),
    useReducedMotion: jest.fn(actual.useReducedMotion),
  };
});

const timing = jest.mocked(Reanimated.withTiming);
const reducedMotion = jest.mocked(Reanimated.useReducedMotion);
const errorHaptic = jest.mocked(Haptics.notificationAsync);

beforeEach(() => {
  timing.mockClear();
  errorHaptic.mockClear();
  reducedMotion.mockReset();
  reducedMotion.mockReturnValue(false);
});

describe('field registry', () => {
  it('picks the highest field in error and shakes only that one', async () => {
    const registry = createFieldRegistry();
    const shakeTitle = jest.fn();
    const shakeDescription = jest.fn();
    const shakeFine = jest.fn();
    registry.register('title', async () => 300, shakeTitle);
    registry.register('description', async () => 120, shakeDescription);
    registry.register('fine', async () => 10, shakeFine);

    const first = await registry.firstError({ title: 'x', description: 'y', fine: undefined });
    expect(first).toEqual({ name: 'description', offset: 96 });
    registry.shake(first!.name);
    expect(shakeDescription).toHaveBeenCalledTimes(1);
    expect(shakeTitle).not.toHaveBeenCalled();
    expect(shakeFine).not.toHaveBeenCalled();
  });

  it('knows no first error when no field in error is registered', async () => {
    const registry = createFieldRegistry();
    expect(await registry.firstError({ other: 'x' })).toBeNull();
    expect(await registry.firstErrorOffset({})).toBeNull();
  });
});

describe('the fields a form draws', () => {
  it('knows whether a field in error is on the form at the moment', () => {
    const registry = createFieldRegistry();
    const leave = registry.register('note', async () => 0);
    expect(registry.draws({ note: 'x', other: 'x' })).toBe(true);
    expect(registry.draws({ note: undefined, other: 'x' })).toBe(false);
    leave();
    expect(registry.draws({ note: 'x' })).toBe(false);
  });
});

describe('shake of the token', () => {
  it('swings the distance of the token each side and ends at rest', () => {
    const steps = shakeSteps(lightTheme.motion.shake.distance);
    expect(steps).toEqual([-6, 6, -3, 0]);
    expect(lightTheme.motion.shake.duration).toBeLessThan(lightTheme.motion.durations.slow);
  });
});

function Submit({ errors, onReady }: { errors: Record<string, unknown>; onReady: () => void }) {
  const scrollToFirstError = useScrollToFirstError();
  useEffect(() => {
    void scrollToFirstError(errors).then(onReady);
  }, [scrollToFirstError, errors, onReady]);
  return null;
}

describe('a failed submit', () => {
  it('asks for one error haptic, scrolls and shakes the first field in error', async () => {
    const registry = createFieldRegistry();
    const scrollTo = jest.fn();
    const scrollRef = createRef<ScrollViewInstance>() as { current: ScrollViewInstance | null };
    scrollRef.current = { scrollTo } as unknown as ScrollViewInstance;
    const shakeLow = jest.fn();
    const shakeHigh = jest.fn();
    registry.register('low', async () => 500, shakeLow);
    registry.register('high', async () => 200, shakeHigh);
    const ready = jest.fn();

    await renderWithTheme(
      <FormScrollProvider scrollRef={scrollRef} registry={registry}>
        <Submit errors={{ low: 'a', high: 'b', third: 'c' }} onReady={ready} />
      </FormScrollProvider>,
    );
    await act(async () => {});

    // Once for the submit, not once per field.
    expect(errorHaptic).toHaveBeenCalledTimes(1);
    expect(errorHaptic).toHaveBeenCalledWith('error');
    expect(scrollTo).toHaveBeenCalledWith({ y: 176, animated: true });
    expect(shakeHigh).toHaveBeenCalledTimes(1);
    expect(shakeLow).not.toHaveBeenCalled();
  });

  it('asks for the haptic even outside a scrolling screen, and not without an error', async () => {
    const ready = jest.fn();
    await renderWithTheme(<Submit errors={{ title: 'x' }} onReady={ready} />);
    await act(async () => {});
    expect(errorHaptic).toHaveBeenCalledTimes(1);

    errorHaptic.mockClear();
    await renderWithTheme(<Submit errors={{ title: undefined }} onReady={ready} />);
    await act(async () => {});
    expect(errorHaptic).not.toHaveBeenCalled();
  });
});

describe('FieldAnchor', () => {
  async function renderAnchor() {
    const registry = createFieldRegistry();
    const scrollRef = { current: null };
    await renderWithTheme(
      <FormScrollProvider scrollRef={scrollRef} registry={registry}>
        <FieldAnchor name="title" testID="anchor">
          <Text>Titre</Text>
        </FieldAnchor>
      </FormScrollProvider>,
    );
    return registry;
  }

  it('shakes once, in the four moves of the token', async () => {
    const registry = await renderAnchor();
    expect(screen.getByTestId('anchor')).toBeTruthy();
    await act(async () => registry.shake('title'));
    const { distance, duration } = lightTheme.motion.shake;
    expect(timing.mock.calls.map(([to]) => to)).toEqual(shakeSteps(distance));
    expect(timing.mock.calls[0]![1]).toEqual({ duration: duration / 4 });
  });

  it('does not shake with Reduce Motion', async () => {
    reducedMotion.mockReturnValue(true);
    const registry = await renderAnchor();
    await act(async () => registry.shake('title'));
    expect(timing).not.toHaveBeenCalled();
  });
});
