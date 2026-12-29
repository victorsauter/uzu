import { Stack } from 'expo-router';
import { useEffect } from 'react';

import { useGuardedRouter } from '@/lib/navigation';
import { stackScreenOptions } from '@/lib/stackHeader';
import { useSession } from '@/auth';
import { takePendingInvitation, usePendingInvitation } from '@/lib/pendingInvitation';
import { takePendingLink, usePendingLink } from '@/lib/pendingLink';
import { isWelcomeInProgress, shouldShowWelcome, useWelcomeInProgress } from '@/lib/welcomeNudge';
import { t } from '@/strings';
import { useTheme } from '@/theme';

/**
 * Signed-in area: the tabs, and the screens pushed on top of them (edit
 * profile, public profile, dogs, walks, organisations, reports, administration, account). The
 * screens are declared in the order Expo Router sorts the route files (groups,
 * then static routes by name length, then dynamic ones): any other order makes
 * the navigator report a « not handled » ROUTE_NAMES_CHANGED action (ADR 0026).
 * Also opens the edit-profile screen once for
 * a new member who still has the default display name (then `welcome`, the
 * choice « J'ai un chien / Je peux garder des chiens », for one without a dog:
 * see `edit-profile`), and the screen of an invitation link that arrived
 * before the sign-in (`pendingInvitation`): at once for a known member, right
 * after the profile step for a new one (which hands it over itself, see
 * `edit-profile`), before the welcome choice.
 */
export default function AppLayout() {
  const theme = useTheme();
  const { user } = useSession();
  const router = useGuardedRouter();

  useEffect(() => {
    if (user && shouldShowWelcome(user)) {
      router.push({ pathname: '/edit-profile', params: { welcome: '1' } });
    }
  }, [user, router]);

  // The link is opened once: taking it forgets it, so « Plus tard » on the invitation does not bring it back.
  const invitationWaiting = usePendingInvitation();
  const welcomeOpen = useWelcomeInProgress();
  useEffect(() => {
    if (!user || !invitationWaiting || welcomeOpen || isWelcomeInProgress()) return;
    const token = takePendingInvitation();
    if (token) router.push({ pathname: '/invitation/[token]', params: { token } });
  }, [user, invitationWaiting, welcomeOpen, router]);

  // A link to a walk or a care (calendar events) waits the same way, and opens over the tabs.
  const linkWaiting = usePendingLink();
  useEffect(() => {
    if (!user || !linkWaiting || welcomeOpen || isWelcomeInProgress()) return;
    const target = takePendingLink();
    if (target) router.push(target);
  }, [user, linkWaiting, welcomeOpen, router]);

  return (
    <Stack screenOptions={stackScreenOptions(theme)}>
      <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
      <Stack.Screen name="agenda" options={{ title: t.agenda.title }} />
      <Stack.Screen name="report" options={{ title: t.report.title }} />
      <Stack.Screen name="blocked" options={{ title: t.block.listTitle }} />
      <Stack.Screen name="friends" options={{ title: t.friends.title }} />
      <Stack.Screen name="welcome" options={{ title: t.welcome.title }} />
      <Stack.Screen name="dogs/new" options={{ title: t.dog.addTitle }} />
      <Stack.Screen name="home-area" options={{ title: t.homeArea.title }} />
      <Stack.Screen name="walks/new" options={{ title: t.walk.newTitle }} />
      <Stack.Screen
        name="edit-profile"
        options={{ title: t.profile.editTitle, presentation: 'modal' }}
      />
      <Stack.Screen name="calendar-sync" options={{ title: t.calendarSync.title }} />
      <Stack.Screen name="carer-profile" options={{ title: t.carer.title }} />
      <Stack.Screen name="notifications" options={{ title: t.notifications.title }} />
      <Stack.Screen name="souvenirs/new" options={{ title: t.souvenir.newTitle }} />
      <Stack.Screen name="delete-account" options={{ title: t.deleteAccount.title }} />
      <Stack.Screen name="care-requests/new" options={{ title: t.care.newTitle }} />
      <Stack.Screen name="organizations/new" options={{ title: t.organization.createTitle }} />
      <Stack.Screen name="admin/reports/index" options={{ title: t.admin.listTitle }} />
      <Stack.Screen name="organizations/index" options={{ title: t.organization.findTitle }} />
      <Stack.Screen
        name="admin/organizations/index"
        options={{ title: t.adminOrganizations.listTitle }}
      />
      <Stack.Screen
        name="admin/organization-change-requests/[id]/decline"
        options={{ title: t.adminOrganizations.declineTitle }}
      />
      <Stack.Screen
        name="admin/organization-change-requests/[id]/index"
        options={{ title: t.adminOrganizations.changeTitle }}
      />
      <Stack.Screen
        name="admin/organizations/[id]/index"
        options={{ title: t.adminOrganizations.detailTitle }}
      />
      <Stack.Screen
        name="admin/organizations/[id]/reject"
        options={{ title: t.adminOrganizations.refuseTitle }}
      />
      <Stack.Screen
        name="admin/organizations/[id]/withdraw"
        options={{ title: t.adminOrganizations.withdraw }}
      />
      <Stack.Screen name="admin/reports/[id]" options={{ title: t.admin.detailTitle }} />
      <Stack.Screen name="care-requests/[id]/index" options={{ title: t.care.newTitle }} />
      <Stack.Screen name="care-requests/[id]/review" options={{ title: t.review.promptTitle }} />
      <Stack.Screen name="cares/[id]/index" options={{ title: t.care.detailTitle }} />
      <Stack.Screen name="cares/[id]/journal" options={{ title: t.careJournal.title }} />
      <Stack.Screen name="conversations/[id]" options={{ title: t.conversation.title }} />
      <Stack.Screen name="dogs/[id]/edit" options={{ title: t.dog.editTitle }} />
      <Stack.Screen name="dogs/[id]/index" options={{ title: t.dog.detailTitle }} />
      <Stack.Screen
        name="dogs/[id]/invite"
        options={{ title: t.dogInvitation.screenTitle, presentation: 'modal' }}
      />
      <Stack.Screen name="invitation/[token]" options={{ title: t.dogInvitation.screenTitle }} />
      <Stack.Screen
        name="organizations/[id]/change-request"
        options={{ title: t.organization.change.ask }}
      />
      <Stack.Screen name="organizations/[id]/edit" options={{ title: t.organization.editTitle }} />
      <Stack.Screen
        name="organizations/[id]/index"
        options={{ title: t.organization.detailTitle }}
      />
      <Stack.Screen
        name="organizations/[id]/members"
        options={{ title: t.organization.membersTitle }}
      />
      <Stack.Screen name="reviews/[userId]" options={{ title: t.review.listTitle }} />
      <Stack.Screen name="souvenirs/[id]" options={{ title: t.souvenir.detailTitle }} />
      <Stack.Screen name="users/[id]" options={{ title: t.profile.publicTitle }} />
      <Stack.Screen name="walks/[id]/edit" options={{ title: t.walk.editTitle }} />
      <Stack.Screen name="walks/[id]/index" options={{ title: t.walk.detailTitle }} />
      <Stack.Screen name="walks/[id]/messages" options={{ title: t.thread.title }} />
    </Stack>
  );
}
