import { Platform } from 'react-native';

import { currentTouchTarget, hitSlopFor } from '../touchTarget';

afterEach(() => {
  Platform.OS = 'ios';
});

describe('currentTouchTarget', () => {
  it('is 44 on iOS and 48 on Android', () => {
    Platform.OS = 'ios';
    expect(currentTouchTarget()).toBe(44);
    Platform.OS = 'android';
    expect(currentTouchTarget()).toBe(48);
  });
});

describe('hitSlopFor', () => {
  it('lifts a control drawn at 36 to the target of the platform', () => {
    Platform.OS = 'ios';
    expect(hitSlopFor(36)).toEqual({ top: 4, bottom: 4 });
    Platform.OS = 'android';
    expect(hitSlopFor(36)).toEqual({ top: 6, bottom: 6 });
  });

  it('adds nothing once the control reaches the target', () => {
    Platform.OS = 'ios';
    expect(hitSlopFor(44)).toBeUndefined();
    Platform.OS = 'android';
    expect(hitSlopFor(44)).toEqual({ top: 2, bottom: 2 });
    expect(hitSlopFor(52)).toBeUndefined();
  });
});
