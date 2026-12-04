import * as Haptics from 'expo-haptics';
import { Platform } from 'react-native';

import { haptics } from '../haptics';

const impactAsync = jest.mocked(Haptics.impactAsync);
const notificationAsync = jest.mocked(Haptics.notificationAsync);
const selectionAsync = jest.mocked(Haptics.selectionAsync);

beforeEach(() => {
  jest.clearAllMocks();
});

describe('haptics', () => {
  it('ticks with the selection feedback', () => {
    haptics.selection();
    expect(selectionAsync).toHaveBeenCalledTimes(1);
  });

  it('taps lightly and medium with the matching impact style', () => {
    haptics.impactLight();
    expect(impactAsync).toHaveBeenLastCalledWith(Haptics.ImpactFeedbackStyle.Light);
    haptics.impactMedium();
    expect(impactAsync).toHaveBeenLastCalledWith(Haptics.ImpactFeedbackStyle.Medium);
    expect(impactAsync).toHaveBeenCalledTimes(2);
  });

  it('notifies success, warning and error with the matching type', () => {
    haptics.success();
    expect(notificationAsync).toHaveBeenLastCalledWith(Haptics.NotificationFeedbackType.Success);
    haptics.warning();
    expect(notificationAsync).toHaveBeenLastCalledWith(Haptics.NotificationFeedbackType.Warning);
    haptics.error();
    expect(notificationAsync).toHaveBeenLastCalledWith(Haptics.NotificationFeedbackType.Error);
    expect(notificationAsync).toHaveBeenCalledTimes(3);
  });

  it('has no lightImpact any more', () => {
    expect(haptics).not.toHaveProperty('lightImpact');
  });

  it('stays silent on the web', () => {
    jest.replaceProperty(Platform, 'OS', 'web');
    try {
      haptics.selection();
      haptics.impactLight();
      haptics.impactMedium();
      haptics.success();
      haptics.warning();
      haptics.error();
    } finally {
      jest.restoreAllMocks();
    }
    expect(selectionAsync).not.toHaveBeenCalled();
    expect(impactAsync).not.toHaveBeenCalled();
    expect(notificationAsync).not.toHaveBeenCalled();
  });

  it('never throws when the device has no haptic engine', async () => {
    const failure = new Error('no engine');
    selectionAsync.mockRejectedValueOnce(failure);
    impactAsync.mockRejectedValueOnce(failure);
    notificationAsync.mockRejectedValueOnce(failure);
    expect(() => {
      haptics.selection();
      haptics.impactMedium();
      haptics.error();
    }).not.toThrow();
    await Promise.resolve();
  });
});
