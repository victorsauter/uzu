import { Tabs } from 'expo-router/js-tabs';
import { useState } from 'react';
import { View, type ColorValue } from 'react-native';

import { useUnreadCount } from '@/api/conversations';
import { useSession } from '@/auth';
import { CreateMenu, Icon, TabBar, type IconName } from '@/components';
import { plural, t } from '@/strings';
import { useTheme } from '@/theme';

function tabIcon(name: IconName) {
  return function TabIcon({ color }: { color: ColorValue }) {
    return <Icon name={name} color={color} size="lg" />;
  };
}

/**
 * Screens are declared in the order Expo Router sorts the route files (index,
 * then by name length: `feed`, `inbox`, `profile`), which is also the tab order (ADR 0055, 0058).
 * A different order makes the navigator report a ROUTE_NAMES_CHANGED action
 * « not handled by any navigator » at start-up (ADR 0026).
 * The four tabs are Carte, Fil, Discussions and Profil. The bar is drawn by the app on both
 * platforms (`TabBar`, ADR 0068): a floating capsule over the screens with the round « + » at its
 * right, which is not a route (ADR 0058); the « Créer » sheet is rendered around the tabs so it
 * covers the whole screen.
 * The Discussions tab carries the unread badge: refreshed when the app comes back in front, when the
 * tab is opened, after a conversation is read and when a notification arrives (no real time, ADR 0008).
 */
export default function AppTabsLayout() {
  const { colors } = useTheme();
  const { status } = useSession();
  const unread = useUnreadCount(status === 'signedIn');
  const unreadTotal = unread.data?.total ?? 0;
  const [create, setCreate] = useState<{ open: boolean; tab: string | null }>({
    open: false,
    tab: null,
  });
  return (
    <View style={{ flex: 1 }}>
      <Tabs
        tabBar={(props) => (
          <TabBar
            {...props}
            badges={{ inbox: unreadTotal }}
            onCreate={(tab) => setCreate({ open: true, tab })}
          />
        )}
        screenOptions={{
          headerShown: false,
          sceneStyle: { backgroundColor: colors.background },
        }}
      >
        <Tabs.Screen
          name="index"
          options={{ title: t.tabs.discover, tabBarIcon: tabIcon('tabMap') }}
        />
        <Tabs.Screen
          name="feed"
          options={{
            title: t.tabs.feed,
            tabBarIcon: tabIcon('tabFeed'),
          }}
        />
        <Tabs.Screen
          name="inbox"
          options={{
            title: t.tabs.inbox,
            tabBarIcon: tabIcon('tabInbox'),
            tabBarAccessibilityLabel:
              unreadTotal > 0 ? plural(t.tabs.inboxUnreadA11y, unreadTotal) : t.tabs.inbox,
          }}
        />
        <Tabs.Screen
          name="profile"
          options={{ title: t.tabs.profile, tabBarIcon: tabIcon('tabProfile') }}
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
