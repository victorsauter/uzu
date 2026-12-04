import { useEffect, useState } from 'react';
import { AppState } from 'react-native';

import {
  preferenceNames,
  useNotificationPreferences,
  useUpdateNotificationPreferences,
  type PreferenceName,
} from '@/api/notifications';
import {
  ListGroup,
  ListRow,
  SectionHeader,
  SettingsScreen,
  SkeletonList,
  Text,
} from '@/components';
import { openAppSettings } from '@/lib/linking';
import { enableNotifications, getPermissionState, type PermissionState } from '@/notifications';
import { t } from '@/strings';
import { useTheme } from '@/theme';

const labels: Record<PreferenceName, { label: string; hint: string }> = {
  registrations: { label: t.notifications.registrations, hint: t.notifications.registrationsHint },
  walkChanges: { label: t.notifications.walkChanges, hint: t.notifications.walkChangesHint },
  messages: { label: t.notifications.messages, hint: t.notifications.messagesHint },
  reminders: { label: t.notifications.reminders, hint: t.notifications.remindersHint },
  social: { label: t.notifications.social, hint: t.notifications.socialHint },
  care: { label: t.notifications.care, hint: t.notifications.careHint },
};

const permissionText: Record<PermissionState, string> = {
  granted: t.notifications.systemGranted,
  denied: t.notifications.systemDenied,
  undetermined: t.notifications.systemUndetermined,
  unavailable: t.notifications.systemUnavailable,
};

/** System permission state, refreshed when the app comes back from the system settings. */
function usePermissionState() {
  const [state, setState] = useState<PermissionState | null>(null);
  useEffect(() => {
    let active = true;
    const refresh = () => void getPermissionState().then((next) => active && setState(next));
    refresh();
    const subscription = AppState.addEventListener('change', (status) => {
      if (status === 'active') refresh();
    });
    return () => {
      active = false;
      subscription.remove();
    };
  }, []);
  return [state, setState] as const;
}

/** Which notifications I receive (saved at once), and the permission of this phone. */
export default function NotificationSettingsScreen() {
  const { spacing } = useTheme();
  const preferences = useNotificationPreferences();
  const update = useUpdateNotificationPreferences();
  const [permission, setPermission] = usePermissionState();
  const [error, setError] = useState<string | null>(null);

  const status = preferences.isPending ? 'loading' : preferences.isError ? 'error' : 'ready';
  const values = preferences.data;

  function toggle(name: PreferenceName, value: boolean) {
    setError(null);
    update.mutate({ [name]: value }, { onError: () => setError(t.notifications.saveFailed) });
  }

  return (
    <SettingsScreen
      status={status}
      loading={<SkeletonList shape="listItem" />}
      error={{ error: preferences.error, onRetry: () => preferences.refetch() }}
    >
      <ListGroup>
        {values
          ? preferenceNames.map((name) => (
              <ListRow
                key={name}
                title={labels[name].label}
                subtitle={labels[name].hint}
                subtitleLines={4}
                accessibilityLabel={labels[name].label}
                accessibilityHint={labels[name].hint}
                toggle={{ value: values[name], onValueChange: (value) => toggle(name, value) }}
              />
            ))
          : null}
      </ListGroup>
      {error ? (
        <Text color="danger" accessibilityLiveRegion="polite" style={{ marginTop: spacing.md }}>
          {error}
        </Text>
      ) : null}

      <SectionHeader title={t.notifications.systemTitle} />
      {permission ? <Text color="textMuted">{permissionText[permission]}</Text> : null}
      {permission === 'denied' ? (
        <ListGroup style={{ marginTop: spacing.md }}>
          <ListRow title={t.notifications.openSettings} onPress={() => void openAppSettings()} />
        </ListGroup>
      ) : null}
      {permission === 'undetermined' ? (
        <ListGroup style={{ marginTop: spacing.md }}>
          <ListRow
            title={t.notifications.enable}
            onPress={() => void enableNotifications().then(setPermission)}
          />
        </ListGroup>
      ) : null}
    </SettingsScreen>
  );
}
