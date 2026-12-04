import BottomSheet, {
  BottomSheetBackdrop,
  BottomSheetScrollView,
  type BottomSheetBackdropProps,
} from '@gorhom/bottom-sheet';
import type { Href } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BackHandler, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useMyDogs } from '@/api/dogs';
import { createActionsFor, type CreateActionId } from '@/lib/createActions';
import { dogsICanRequestCareFor } from '@/lib/dogMembers';
import { haptics } from '@/lib/haptics';
import { useGuardedRouter } from '@/lib/navigation';
import { t } from '@/strings';
import { useTheme } from '@/theme';

import { Icon, type IconName } from './Icon';
import { PressableScale } from './PressableScale';
import { Text } from './Text';

export interface CreateMenuProps {
  /** The sheet is shown. The caller owns this state: any trigger can open it. */
  visible: boolean;
  /** Called when the sheet closes (a row, the backdrop, a swipe down, the Android back button). */
  onClose: () => void;
  /**
   * The tab the member is on (its route name: `index`, `feed`, `inbox`, `profile`): the action
   * that belongs to it comes first. Without it, the default order.
   */
  activeTab?: string | null;
}

interface ActionDefinition {
  label: string;
  subtitle: string;
  icon: IconName;
  href: Href;
}

const ACTIONS: Record<CreateActionId, ActionDefinition> = {
  walk: {
    label: t.create.walk,
    subtitle: t.create.walkSubtitle,
    icon: 'paw',
    href: '/walks/new',
  },
  care: {
    label: t.create.care,
    subtitle: t.create.careSubtitle,
    icon: 'handRaised',
    href: '/care-requests/new',
  },
  souvenir: {
    label: t.create.souvenir,
    subtitle: t.create.souvenirSubtitle,
    icon: 'photo',
    href: '/souvenirs/new',
  },
  dog: {
    label: t.create.dog,
    subtitle: t.create.dogSubtitle,
    icon: 'pawFilled',
    href: '/dogs/new',
  },
  organization: {
    label: t.create.organization,
    subtitle: t.create.organizationSubtitle,
    icon: 'building',
    href: '/organizations/new',
  },
};

/**
 * « Créer »: the bottom sheet of everything a member can create, opened by the round « + » at the
 * right of the tab bar (ADR 0058, 0068). One row per action (an icon in a tinted circle, a label, a
 * one-line description); « Demander une garde » only for someone who owns, or co-owns, at least one dog
 * (the Agenda's rule); the action of the current tab comes first (`createActionsFor`). A row closes
 * the sheet, then goes to its screen. The sheet knows nothing of the button that opens it.
 *
 * The sheet is mounted the first time it opens, then stays mounted. A closed
 * `@gorhom/bottom-sheet` mounted at index -1 does not follow a later change of its container's
 * height, and on Android edge-to-edge the container grows by the navigation bar after the first
 * layout: a sheet mounted with the tabs stayed at the old closed position, peeking under the tab
 * bar, its animated index above -1, so its full-screen backdrop stayed touchable and swallowed
 * every tap. Unmounting it after each close is not an option either: on iOS the first tap after
 * that unmount was lost.
 */
export function CreateMenu({ visible, onClose, activeTab }: CreateMenuProps) {
  const router = useGuardedRouter();
  const myDogs = useMyDogs();
  const { colors, radii, spacing, minTouchSize } = useTheme();
  const insets = useSafeAreaInsets();
  const window = useWindowDimensions();
  const sheet = useRef<BottomSheet>(null);
  const [mounted, setMounted] = useState(visible);
  if (visible && !mounted) setMounted(true);

  const canAskCare = dogsICanRequestCareFor(myDogs.data ?? []).length > 0;
  const actions = useMemo(
    () => createActionsFor(activeTab, { canAskCare }),
    [activeTab, canAskCare],
  );

  useEffect(() => {
    if (visible) sheet.current?.snapToIndex(0);
    else sheet.current?.close();
  }, [visible]);

  // Android's back button closes the sheet first.
  useEffect(() => {
    if (!visible) return;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      onClose();
      return true;
    });
    return () => subscription.remove();
  }, [visible, onClose]);

  const renderBackdrop = useCallback(
    (props: BottomSheetBackdropProps) => (
      <BottomSheetBackdrop
        {...props}
        appearsOnIndex={0}
        disappearsOnIndex={-1}
        pressBehavior="close"
        accessible={false}
      />
    ),
    [],
  );

  function choose(id: CreateActionId) {
    haptics.selection();
    onClose();
    router.push(ACTIONS[id].href);
  }

  if (!mounted) return null;

  return (
    <BottomSheet
      ref={sheet}
      index={0}
      enableDynamicSizing
      maxDynamicContentSize={Math.round(window.height * 0.9)}
      enablePanDownToClose
      onClose={onClose}
      backdropComponent={renderBackdrop}
      backgroundStyle={{
        backgroundColor: colors.background,
        borderTopLeftRadius: radii.lg,
        borderTopRightRadius: radii.lg,
      }}
      handleIndicatorStyle={{ backgroundColor: colors.border }}
      accessible={false}
    >
      <BottomSheetScrollView
        testID="create-sheet"
        accessibilityViewIsModal
        accessibilityLabel={t.create.title}
        contentContainerStyle={{
          paddingHorizontal: spacing.lg,
          paddingBottom: insets.bottom + spacing.lg,
          gap: spacing.xs,
        }}
      >
        <Text variant="title" accessibilityRole="header" style={{ paddingBottom: spacing.sm }}>
          {t.create.title}
        </Text>
        {actions.map((id) => {
          const action = ACTIONS[id];
          return (
            <PressableScale
              key={id}
              testID={`create-${id}`}
              accessibilityRole="button"
              accessibilityLabel={action.label}
              accessibilityHint={action.subtitle}
              onPress={() => choose(id)}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: spacing.md,
                minHeight: minTouchSize + spacing.md,
                paddingVertical: spacing.xs,
              }}
            >
              <View
                style={{
                  width: minTouchSize,
                  height: minTouchSize,
                  borderRadius: minTouchSize / 2,
                  alignItems: 'center',
                  justifyContent: 'center',
                  backgroundColor: colors.primarySoft,
                }}
              >
                <Icon name={action.icon} size="lg" color="primary" />
              </View>
              <View style={{ flex: 1 }}>
                <Text variant="subheading">{action.label}</Text>
                <Text variant="caption" color="textMuted">
                  {action.subtitle}
                </Text>
              </View>
            </PressableScale>
          );
        })}
      </BottomSheetScrollView>
    </BottomSheet>
  );
}
