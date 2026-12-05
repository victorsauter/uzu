import { screen } from '@testing-library/react-native';
import { AccessibilityInfo, Platform } from 'react-native';
import * as Reanimated from 'react-native-reanimated';

import { renderWithTheme } from '@/test/render';
import { lightTheme } from '@/theme';

import { SuccessCapsule } from '..';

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

beforeEach(() => {
  timing.mockClear();
  reducedMotion.mockReset();
  reducedMotion.mockReturnValue(false);
  Platform.OS = 'ios';
});

describe('SuccessCapsule', () => {
  it('turns over the slow duration when it comes from an action, and is announced', async () => {
    const announce = jest.spyOn(AccessibilityInfo, 'announceForAccessibility');
    await renderWithTheme(<SuccessCapsule label="Inscrit" animate />);
    expect(timing).toHaveBeenCalledWith(1, { duration: lightTheme.motion.durations.slow });
    expect(screen.getByRole('text', { name: 'Inscrit' })).toBeTruthy();
    expect(announce).toHaveBeenCalledWith('Inscrit');
  });

  it('is at rest at once with Reduce Motion, and still announced', async () => {
    reducedMotion.mockReturnValue(true);
    const announce = jest.spyOn(AccessibilityInfo, 'announceForAccessibility');
    await renderWithTheme(<SuccessCapsule label="Inscrit" animate />);
    expect(timing).not.toHaveBeenCalled();
    expect(screen.getByRole('text', { name: 'Inscrit' })).toBeTruthy();
    expect(announce).toHaveBeenCalledWith('Inscrit');
  });

  it('is drawn at rest, without a word, when the screen only finds the state again', async () => {
    const announce = jest.spyOn(AccessibilityInfo, 'announceForAccessibility');
    announce.mockClear();
    await renderWithTheme(<SuccessCapsule label="Inscrit" />);
    expect(timing).not.toHaveBeenCalled();
    expect(announce).not.toHaveBeenCalled();
  });
});
