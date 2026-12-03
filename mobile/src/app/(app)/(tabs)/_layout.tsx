import { Tabs } from 'expo-router/js-tabs';
import { useState } from 'react';
import { View, type ColorValue } from 'react-native';

import { useUnreadCount } from '@/api/conversations';
import { useSession } from '@/auth';
import { CentreTabBar, CREATE_GAP, CreateMenu, Icon, type IconName } from '@/components';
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
 * then by name length: `feed`, `inbox`, `profile`), which is also the tab order (ADR 0055, 0058).
 * A different order makes the navigator report a ROUTE_NAMES_CHANGED action
 * « not handled by any navigator » at start-up (ADR 0026).
 * The four tabs are Carte, Fil, Discussions and Profil; the centre « + » is not a route (ADR 0058): the
 * custom tab bar draws it in the hole that `tabBarItemStyle` leaves between Fil and Discussions, and
 * the « Créer » sheet is rendered around the tabs so it covers the whole screen.
 * The Discussions tab carries the unread badge: refreshed when the app comes back in front, when the
 * tab is opened, after a conversation is read and when a notification arrives (no real time, ADR 0008).
 */
export default function AppTabsLayout() {
  const { colors } = useTheme();
  const { status } = useSession();
  const unread = useUnreadCount(status === 'signedIn');
  const badge = tabBadge(unread.data);
  const [create, setCreate] = useState<{ open: boolean; tab: string | null }>({
    open: false,
    tab: null,
  });
  return (
    <View style={{ flex: 1 }}>
      <Tabs
        tabBar={(props) => (
          <CentreTabBar {...props} onCreate={(tab) => setCreate({ open: true, tab })} />
        )}
        screenOptions={{
          headerShown: false,
          tabBarActiveTintColor: colors.primary,
          tabBarInactiveTintColor: colors.textMuted,
          tabBarStyle: { backgroundColor: colors.surface, borderTopColor: colors.border },
          sceneStyle: { backgroundColor: colors.background },
        }}
      >
        <Tabs.Screen
          name="index"
          options={{ title: t.tabs.discover, tabBarIcon: tabIcon('map') }}
        />
        <Tabs.Screen
          name="feed"
          options={{
            title: t.tabs.feed,
            tabBarIcon: tabIcon('feed'),
            tabBarItemStyle: { marginRight: CREATE_GAP / 2 },
          }}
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
            tabBarItemStyle: { marginLeft: CREATE_GAP / 2 },
          }}
        />
        <Tabs.Screen
          name="profile"
          options={{ title: t.tabs.profile, tabBarIcon: tabIcon('person') }}
        />
      </Tabs>
      <CreateMenu
        visible={create.open}
        activeTab={create.tab}
        onClose={() =>
          setCreate((current) => (current.open ? { ...current, open: false } : current))
        }
      />
    </View>
  );
}
