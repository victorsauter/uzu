import { View } from 'react-native';

import type { DogBuddy } from '@/api/types';
import { format, plural, t } from '@/strings';

import { Avatar } from './Avatar';
import { ListGroup } from './ListGroup';
import { ListRow } from './ListRow';
import { SectionHeader } from './SectionHeader';

export interface DogBuddiesProps {
  /** Already ordered by the API (most shared walks first). */
  buddies: readonly DogBuddy[] | undefined;
  /** Opens a buddy's page. */
  onOpenDog: (dogId: string) => void;
}

/**
 * « Ses copains de balade »: a grouped list (charter 4.8) of the other dogs met on walks, a row of
 * 68 each with its picture, its name and « 7 balades » (the walks done together). The whole row
 * opens the page of that dog. The block is absent when there is no buddy (or while they are not
 * known yet). Its title is the first of its block: the screen gives the 24 between sections.
 */
export function DogBuddies({ buddies, onOpenDog }: DogBuddiesProps) {
  if (!buddies || buddies.length === 0) return null;

  return (
    <View testID="dog-buddies">
      <SectionHeader first title={t.dog.buddiesTitle} />
      <ListGroup>
        {buddies.map(({ dog, sharedWalks }) => {
          const walks = plural(t.dog.buddyWalks, sharedWalks);
          return (
            <ListRow
              key={dog.id}
              title={dog.name}
              subtitle={walks}
              avatar={<Avatar name={dog.name} photo={dog} size="md" kind="dog" />}
              accessibilityLabel={format(t.dog.buddyA11y, { name: dog.name, walks })}
              onPress={() => onOpenDog(dog.id)}
            />
          );
        })}
      </ListGroup>
    </View>
  );
}
