import { fireEvent, screen } from '@testing-library/react-native';

import { t } from '@/strings';

/**
 * The person places the meeting point of the walk form: they touch the small map, which opens the
 * full map, touch it where the walk starts, then close it with « Terminer ».
 */
export async function placeMeetingPoint(
  coordinate: { latitude: number; longitude: number } = { latitude: 47.5287, longitude: 7.1912 },
): Promise<void> {
  await fireEvent.press(screen.getByRole('button', { name: t.walk.meetingPointPreview }));
  await fireEvent(screen.getByTestId('meeting-point-map'), 'press', {
    nativeEvent: { coordinate },
  });
  await fireEvent.press(screen.getByRole('button', { name: t.walk.meetingPointDone }));
}
