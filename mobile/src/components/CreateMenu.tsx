import { useMemo } from 'react';
import { useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useMyDogs } from '@/api/dogs';
import { dogsICanRequestCareFor } from '@/lib/dogMembers';
import { haptics } from '@/lib/haptics';
import { useGuardedRouter } from '@/lib/navigation';
import { t } from '@/strings';
import { useTheme } from '@/theme';

import { AnchoredMenu, type Anchor, type MenuOption } from './AnchoredMenu';

type CreateChoice = 'walk' | 'care' | 'souvenir';

export interface CreateMenuProps {
  /** The menu is shown. The caller owns this state: any trigger can open it. */
  visible: boolean;
  /** Called once the menu has closed (after a choice, or a touch outside). */
  onClose: () => void;
  /**
   * Where the menu grows from (the trigger's position in the window, from
   * `measureInWindow`). Without it the menu opens at the top right of the screen.
   */
  anchor?: Anchor | null;
}

/**
 * What a person can create from the app: « Proposer une balade »,
 * « Demander une garde » (only for someone who owns, or co-owns, at least one
 * dog: the same rule as the Agenda's button) and « Publier un souvenir ». The
 * menu owns its items and their destinations; it knows nothing of the screen
 * or the button that opens it, so the trigger can live anywhere.
 */
export function CreateMenu({ visible, onClose, anchor }: CreateMenuProps) {
  const router = useGuardedRouter();
  const myDogs = useMyDogs();
  const { spacing, controlHeight } = useTheme();
  const window = useWindowDimensions();
  const insets = useSafeAreaInsets();

  const canAskCare = dogsICanRequestCareFor(myDogs.data ?? []).length > 0;
  const options = useMemo(() => {
    const items: MenuOption<CreateChoice>[] = [
      { value: 'walk', label: t.create.walk, icon: 'paw' },
    ];
    if (canAskCare) items.push({ value: 'care', label: t.create.care, icon: 'handRaised' });
    items.push({ value: 'souvenir', label: t.create.souvenir, icon: 'photo' });
    return items;
  }, [canAskCare]);

  if (!visible) return null;

  function choose(choice: CreateChoice) {
    haptics.selection();
    if (choice === 'walk') router.push('/walks/new');
    else if (choice === 'care') router.push('/care-requests/new');
    else router.push('/souvenirs/new');
  }

  return (
    <AnchoredMenu
      label={t.create.title}
      anchor={
        anchor ?? {
          x: window.width - spacing.lg,
          y: insets.top,
          width: 0,
          height: controlHeight,
        }
      }
      options={options}
      onChoose={choose}
      onClose={onClose}
    />
  );
}
