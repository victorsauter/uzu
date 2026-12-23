import { act, fireEvent, screen } from '@testing-library/react-native';
import { Text } from 'react-native';
import * as Reanimated from 'react-native-reanimated';

import { motion } from '@/theme';
import { renderWithTheme } from '@/test/render';

import { PawStamp, PhotoTarget } from '..';

// The animations run on the UI thread, out of reach of a test: what is checked is what the stamp
// asks for.
jest.mock('react-native-reanimated', () => {
  const actual = jest.requireActual('react-native-reanimated');
  return {
    ...actual,
    __esModule: true,
    withSpring: jest.fn(actual.withSpring),
    withTiming: jest.fn(actual.withTiming),
    useReducedMotion: jest.fn(actual.useReducedMotion),
  };
});

const spring = jest.mocked(Reanimated.withSpring);
const timing = jest.mocked(Reanimated.withTiming);
const reducedMotion = jest.mocked(Reanimated.useReducedMotion);

beforeEach(() => {
  spring.mockClear();
  timing.mockClear();
  reducedMotion.mockReset();
  reducedMotion.mockReturnValue(false);
});

/** The stamp is decoration, hidden from a screen reader: it is looked for with the hidden ones. */
const stamp = () => screen.queryByTestId('paw-stamp', { includeHiddenElements: true });

describe('PawStamp', () => {
  it('lands with the pop spring and fades out', async () => {
    await renderWithTheme(<PawStamp />);

    expect(spring).toHaveBeenCalledWith(motion.pawStamp.restScale, motion.springs.pop);
    expect(timing).toHaveBeenCalledWith(0, { duration: motion.durations.fade });
    expect(stamp()).toBeTruthy();
  });

  it('is tilted by the charter angle', async () => {
    await renderWithTheme(<PawStamp />);
    const style = [stamp()!.props.style].flat(Infinity) as { transform?: object[] }[];
    const transforms = style.flatMap((entry) => entry?.transform ?? []);
    expect(transforms).toContainEqual({ rotate: motion.pawStamp.tilt });
  });

  it('is hidden from a screen reader: the paw button says what changed', async () => {
    await renderWithTheme(<PawStamp />);
    expect(screen.queryByTestId('paw-stamp')).toBeNull();
    expect(stamp()).toBeTruthy();
  });

  it('only fades in and out with Reduce Motion, with no spring', async () => {
    reducedMotion.mockReturnValue(true);
    await renderWithTheme(<PawStamp />);

    expect(spring).not.toHaveBeenCalled();
    expect(timing).toHaveBeenCalledWith(1, { duration: motion.durations.fade });
    expect(timing).toHaveBeenCalledWith(0, { duration: motion.durations.fade });
  });
});

describe('PhotoTarget', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  const wait = (ms: number) => act(async () => jest.advanceTimersByTime(ms));

  async function renderTarget(onDoubleTap?: () => void) {
    const onOpen = jest.fn();
    await renderWithTheme(
      <PhotoTarget accessibilityLabel="Photo" onOpen={onOpen} onDoubleTap={onDoubleTap}>
        <Text>photo</Text>
      </PhotoTarget>,
    );
    return onOpen;
  }

  it('opens at once when there is no double tap to wait for', async () => {
    const onOpen = await renderTarget();
    await fireEvent.press(screen.getByRole('button', { name: 'Photo' }));
    expect(onOpen).toHaveBeenCalledTimes(1);
  });

  it('opens after the double tap window when a single tap is not followed by a second one', async () => {
    const onDoubleTap = jest.fn();
    const onOpen = await renderTarget(onDoubleTap);

    await fireEvent.press(screen.getByRole('button', { name: 'Photo' }));
    expect(onOpen).not.toHaveBeenCalled();

    await wait(motion.doubleTapWindow - 1);
    expect(onOpen).not.toHaveBeenCalled();
    await wait(1);
    expect(onOpen).toHaveBeenCalledTimes(1);
    expect(onDoubleTap).not.toHaveBeenCalled();
    expect(stamp()).toBeNull();
  });

  it('reports a double tap, shows the stamp and does not open', async () => {
    const onDoubleTap = jest.fn();
    const onOpen = await renderTarget(onDoubleTap);
    const target = screen.getByRole('button', { name: 'Photo' });

    await fireEvent.press(target);
    await fireEvent.press(target);

    expect(onDoubleTap).toHaveBeenCalledTimes(1);
    expect(stamp()).toBeTruthy();
    await wait(motion.doubleTapWindow + 50);
    expect(onOpen).not.toHaveBeenCalled();
  });

  it('stamps with Reduce Motion too, without the spring, and still reports the double tap', async () => {
    reducedMotion.mockReturnValue(true);
    const onDoubleTap = jest.fn();
    await renderTarget(onDoubleTap);
    const target = screen.getByRole('button', { name: 'Photo' });

    await fireEvent.press(target);
    await fireEvent.press(target);

    expect(onDoubleTap).toHaveBeenCalledTimes(1);
    expect(stamp()).toBeTruthy();
    expect(spring).not.toHaveBeenCalledWith(motion.pawStamp.restScale, motion.springs.pop);
  });
});
