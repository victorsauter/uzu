import { View } from 'react-native';

import type { AvatarPhotoFields } from '@/api/photo';
import { plural, t } from '@/strings';
import { useTheme } from '@/theme';

import { Avatar } from './Avatar';
import { Icon } from './Icon';
import { Text } from './Text';

/** The most slots drawn on the line (charter 4.13): beyond, a « +N » marker. */
export const MAX_SLOTS = 8;

/** A dog registered on the walk, drawn in a filled slot. */
export interface SlotsSummaryDog {
  id: string;
  name: string;
  photo?: AvatarPhotoFields | null;
  /** The member's own dog: a fawn ring. */
  mine?: boolean;
}

export interface SlotsSummaryProps {
  /** The registered dogs, in the order they are drawn. */
  dogs: SlotsSummaryDog[];
  /** The places of the walk, or `null` for a walk without a place limit. */
  capacity: number | null;
  /** Drawn on the sand participants block (mock-ups « Balade, inscrit »): darker empty slots. */
  onSand?: boolean;
  testID?: string;
}

/** What the line draws: filled slots, empty slots, and the count of the « +N » marker (0 for none). */
export interface SlotsLayout {
  filled: number;
  empty: number;
  more: number;
}

/**
 * The slots of the line (charter 4.13). One slot per place, at most eight; beyond eight places,
 * eight slots and « +N » for the places not drawn (« +4 » for twelve places). Without a place
 * limit, only the registered dogs, with the same « +N » beyond eight. Never a second line.
 */
export function slotsLayout(registered: number, capacity: number | null): SlotsLayout {
  const count = Math.max(0, registered);
  if (capacity === null) {
    const filled = Math.min(count, MAX_SLOTS);
    return { filled, empty: 0, more: count - filled };
  }
  const places = Math.max(0, capacity);
  const drawn = Math.min(places, MAX_SLOTS);
  const filled = Math.min(count, drawn);
  // More dogs than places drawn (an organiser who accepted beyond the limit) still shows in the count.
  const more = Math.max(places - drawn, count - drawn, 0);
  return { filled, empty: drawn - filled, more };
}

/** What a screen reader reads for the whole summary: « 3 chiens sur 8 », or « 3 chiens » without a limit. */
export function slotsSummaryLabel(registered: number, capacity: number | null): string {
  return capacity === null
    ? plural(t.slotsSummary.count, registered)
    : plural(t.slotsSummary.countOfMax, registered, { max: capacity });
}

/**
 * The places of a walk on one line (charter 4.13, mock-ups « Balade »): slots of 34
 * (`participantsBlock.slot`) spread over the width. A filled slot shows the dog's photo in a 2 ring
 * of `surface`; the member's own dog has a 2 gap (`slotMineGap`) then a 2 fawn ring. An empty slot
 * is a dashed circle with an outline paw. `onSand`: drawn on the sand participants block, where the
 * empty slots are darker (`slotEmptyOnSand`). It is a summary: the screen reader reads only the
 * count. The rows of the members go under it, in a `ListGroup` drawn by the caller.
 */
export function SlotsSummary({ dogs, capacity, onSand = false, testID }: SlotsSummaryProps) {
  const { avatarMarks, colors, borderWidths, radii, participantsBlock } = useTheme();
  const { filled, empty, more } = slotsLayout(dogs.length, capacity);
  const slot = participantsBlock.slot;
  // A ring drawn around the photo, outside it, so that the slot keeps its size.
  const ring = (offset: number, color: string, testID?: string) => (
    <View
      testID={testID}
      pointerEvents="none"
      style={{
        position: 'absolute',
        top: -offset,
        right: -offset,
        bottom: -offset,
        left: -offset,
        borderRadius: radii.pill,
        borderWidth: avatarMarks.ring,
        borderColor: color,
      }}
    />
  );

  return (
    <View
      testID={testID}
      accessible
      accessibilityRole="text"
      accessibilityLabel={slotsSummaryLabel(dogs.length, capacity)}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        minHeight: slot + avatarMarks.ring * 4,
      }}
    >
      {dogs.slice(0, filled).map((dog) => (
        <View key={dog.id} testID="slot-filled">
          <Avatar name={dog.name} photo={dog.photo} kind="dog" size="slot" decorative />
          {dog.mine ? (
            <>
              {ring(avatarMarks.ring, colors.slotMineGap)}
              {ring(avatarMarks.ring * 2, colors.primary, 'slot-mine')}
            </>
          ) : (
            ring(avatarMarks.ring, colors.surface)
          )}
        </View>
      ))}
      {Array.from({ length: empty }, (_, index) => (
        <View
          key={`empty-${index}`}
          testID="slot-empty"
          style={{
            width: slot,
            height: slot,
            borderRadius: radii.pill,
            borderWidth: borderWidths.control,
            borderStyle: 'dashed',
            borderColor: onSand ? colors.slotEmptyOnSand : colors.slotEmpty,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Icon
            name="rowPaw"
            size="sm"
            color={onSand ? 'slotEmptyGlyphOnSand' : 'slotEmptyGlyph'}
          />
        </View>
      ))}
      {more > 0 ? (
        <View style={{ minWidth: slot, alignItems: 'center' }}>
          <Text
            variant="captionStrong"
            color={onSand ? 'participantsCaption' : 'textMuted'}
            testID="slots-more"
          >
            {`+${more}`}
          </Text>
        </View>
      ) : null}
    </View>
  );
}
