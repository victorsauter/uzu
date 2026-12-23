import { useEffect, useRef } from 'react';
import { View } from 'react-native';
import type MapView from 'react-native-maps';

import type { GeoPoint } from '@/api/types';
import { regionAround } from '@/lib/geo';
import { WALK_STYLE, type MapKindStyle } from '@/lib/mapKinds';
import { t } from '@/strings';
import { useTheme } from '@/theme';

import { FieldLabel, FieldMessage } from './FieldShell';
import { FieldAnchor } from './FormScroll';
import { PinMarker } from './MapPin';
import { StyledMapView } from './StyledMapView';

export interface MeetingPointPickerProps {
  value: GeoPoint;
  onChange: (point: GeoPoint) => void;
  /** Moves the map (not the pin) when the user's position arrives after mount. */
  recenterOn?: GeoPoint | null;
  error?: string;
  name?: string;
  /** Texts of the walk's meeting point, unless another use (my area) gives its own. `null`: no label. */
  label?: string | null;
  /** « Facultatif » at the right of the label. */
  optional?: boolean;
  hint?: string;
  mapLabel?: string;
  /** What the point is: its pin is the one the map tab draws for that kind (the paw of a walk by default). */
  kind?: MapKindStyle;
  /** The map takes all the height there is (the full screen of the walk form), not `mapPicker.height`. */
  fill?: boolean;
}

const PICKER_DELTA = 0.01;

/**
 * Map to place the meeting point: tap anywhere or drag the pin (a walk's, unless `kind` says otherwise). Drawn like
 * a field of the charter (4.10): label above, box with the field's radius and border, helper replaced by the error.
 */
export function MeetingPointPicker({
  value,
  onChange,
  recenterOn,
  error,
  name,
  label = t.walk.meetingPoint,
  optional,
  hint = t.walk.meetingPointHint,
  mapLabel = t.walk.meetingPointMap,
  kind = WALK_STYLE,
  fill = false,
}: MeetingPointPickerProps) {
  const { colors, radii, spacing, borderWidths, mapPicker } = useTheme();
  const map = useRef<MapView>(null);

  useEffect(() => {
    if (recenterOn) map.current?.animateToRegion(regionAround(recenterOn, PICKER_DELTA), 300);
  }, [recenterOn]);

  return (
    <FieldAnchor name={name} style={[{ gap: spacing.xs }, fill ? { flex: 1 } : null]}>
      {label ? <FieldLabel label={label} optional={optional} /> : null}
      <View
        style={{
          ...(fill ? { flex: 1 } : { height: mapPicker.height }),
          borderRadius: radii.md,
          overflow: 'hidden',
          borderWidth: borderWidths.control,
          borderColor: error ? colors.danger : colors.border,
        }}
      >
        <StyledMapView
          ref={map}
          testID="meeting-point-map"
          accessibilityLabel={mapLabel}
          style={{ flex: 1 }}
          initialRegion={regionAround(value, PICKER_DELTA)}
          onPress={(event) => onChange(event.nativeEvent.coordinate)}
          showsUserLocation
        >
          <PinMarker
            kind={kind}
            pinTestID="picker-pin"
            coordinate={value}
            draggable
            onDragEnd={(event) => onChange(event.nativeEvent.coordinate)}
          />
        </StyledMapView>
      </View>
      <FieldMessage error={error} hint={hint} />
    </FieldAnchor>
  );
}
