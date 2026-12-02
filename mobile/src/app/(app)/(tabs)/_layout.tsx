import { Tabs } from 'expo-router/js-tabs';
import type { ColorValue } from 'react-native';

import { useUnreadCount } from '@/api/conversations';
import { useSession } from '@/auth';
import { Icon, type IconName } from '@/components';
import { tabBadge } from '@/lib/unread';
import { plural, t } from '@/strings';
import { useTheme } from '@/theme';

function tabIcon(name: IconName) {
  return function TabIcon({ color, size }: { color: ColorValue; size: number }) {
    return <Icon name={name} color={color} size={size} />;
  };
}

/**
 * Screens are declared in the order Expo Router sorts the route files (index,
 * then by name length, ties in the alphabetical order of the files: `feed` before `mine`, then
 * `inbox`, then `profile`), which is also the tab order (ADR 0055).
 * A different order makes the navigator report a ROUTE_NAMES_CHANGED action
 * « not handled by any navigator » at start-up (ADR 0026).
 * The Discussions tab carries the unread badge: refreshed when the app comes back in front, when the
 * tab is opened, after a conversation is read and when a notification arrives (no real time, ADR 0008).
 */
export default function AppTabsLayout() {
  const { colors } = useTheme();
  const { status } = useSession();
  const unread = useUnreadCount(status === 'signedIn');
  const badge = tabBadge(unread.data);
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.textMuted,
        tabBarStyle: { backgroundColor: colors.surface, borderTopColor: colors.border },
        sceneStyle: { backgroundColor: colors.background },
      }}
    >
      <Tabs.Screen name="index" options={{ title: t.tabs.discover, tabBarIcon: tabIcon('map') }} />
      <Tabs.Screen name="feed" options={{ title: t.tabs.feed, tabBarIcon: tabIcon('feed') }} />
      <Tabs.Screen
        name="mine"
        options={{ title: t.tabs.agenda, tabBarIcon: tabIcon('calendar') }}
      />
      <Tabs.Screen
        name="inbox"
        options={{
          title: t.tabs.inbox,
          tabBarIcon: tabIcon('conversations'),
          tabBarBadge: badge,
          tabBarAccessibilityLabel:
            badge === undefined
              ? t.tabs.inbox
              : plural(t.tabs.inboxUnreadA11y, unread.data?.total ?? 0),
        }}
      />
      <Tabs.Screen
        name="profile"
        options={{ title: t.tabs.profile, tabBarIcon: tabIcon('person') }}
      />
    </Tabs>
  );
}
