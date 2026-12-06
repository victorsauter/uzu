import { useState } from 'react';
import { Modal, View } from 'react-native';

import type { GeoPoint } from '@/api/types';
import { useWindowInsets } from '@/lib/windowInsets';
import { t } from '@/strings';
import { useTheme } from '@/theme';

import { Button } from './Button';
import { FieldMessage } from './FieldShell';
import { FieldAnchor } from './FormScroll';
import { MeetingPointPicker } from './MeetingPointPicker';
import { PressableScale } from './PressableScale';
import { Text } from './Text';
import { WalkMapStrip } from './WalkMapStrip';

export interface MeetingPointPreviewProps {
  /** The meeting point: where the pin is. */
  value: GeoPoint;
  onChange: (point: GeoPoint) => void;
  /** Moves the map (not the pin) when the user's position arrives after the form opened. */
  recenterOn?: GeoPoint | null;
  error?: string;
  /** Name in the form's errors, to scroll to it when it is the first in error. */
  name?: string;
}

/**
 * The meeting point in the walk form (mock-ups « Formulaire »): a small quiet map, 92 high with a
 * radius of 16, that shows where the pin is and cannot be moved itself. It is one button: touching
 * it opens the full map where the pin is placed (`MeetingPointPicker`, unchanged: touch the map or
 * drag the pin), in a full-screen modal that the « Terminer » button closes. The error of a missing
 * pin shows under the small map.
 */
export function MeetingPointPreview({
  value,
  onChange,
  recenterOn,
  error,
  name,
}: MeetingPointPreviewProps) {
  const { colors, spacing, borderWidths, walkForm } = useTheme();
  const [open, setOpen] = useState(false);

  return (
    <FieldAnchor name={name} style={{ gap: spacing.xs }}>
      <PressableScale
        testID="meeting-point-preview"
        accessibilityRole="button"
        accessibilityLabel={t.walk.meetingPointPreview}
        accessibilityHint={t.walk.meetingPointHint}
        onPress={() => setOpen(true)}
        style={{
          height: walkForm.mapPreview.height,
          borderRadius: walkForm.mapPreview.radius,
          overflow: 'hidden',
          backgroundColor: colors.surfaceMuted,
          ...(error ? { borderWidth: borderWidths.control, borderColor: colors.danger } : null),
        }}
      >
        {/* A new map when the pin moves: the strip is drawn once, from its first region. */}
        <WalkMapStrip key={`${value.latitude},${value.longitude}`} location={value} />
      </PressableScale>
      <FieldMessage error={error} />
      {open ? (
        <MeetingPointModal
          value={value}
          onChange={onChange}
          recenterOn={recenterOn}
          onClose={() => setOpen(false)}
        />
      ) : null}
    </FieldAnchor>
  );
}

/** The full-screen map where the pin is placed: its title, the map and the « Terminer » button. */
function MeetingPointModal({
  value,
  onChange,
  recenterOn,
  onClose,
}: {
  value: GeoPoint;
  onChange: (point: GeoPoint) => void;
  recenterOn?: GeoPoint | null;
  onClose: () => void;
}) {
  const { colors, spacing } = useTheme();
  const insets = useWindowInsets();
  return (
    <Modal
      testID="meeting-point-modal"
      visible
      animationType="slide"
      statusBarTranslucent
      navigationBarTranslucent
      supportedOrientations={['portrait', 'landscape']}
      onRequestClose={onClose}
    >
      <View
        accessibilityViewIsModal
        style={{
          flex: 1,
          backgroundColor: colors.background,
          paddingTop: insets.top + spacing.lg,
          paddingBottom: Math.max(insets.bottom, spacing.md),
          paddingHorizontal: spacing.lg,
          gap: spacing.md,
        }}
      >
        <Text variant="heading" accessibilityRole="header">
          {t.walk.meetingPoint}
        </Text>
        <MeetingPointPicker
          label={null}
          fill
          value={value}
          onChange={onChange}
          recenterOn={recenterOn}
        />
        <Button
          testID="meeting-point-done"
          size="lg"
          variant="primary"
          label={t.walk.meetingPointDone}
          onPress={onClose}
        />
      </View>
    </Modal>
  );
}
