import type { ReactNode } from 'react';

import { useIsAdmin } from '@/api/admin';
import { t } from '@/strings';

import { EmptyState } from './EmptyState';
import { leaveScreen } from './ErrorState';
import { Screen } from './Screen';

/**
 * Shows its content to administrators only. Anyone else, whether they got here by a link or kept
 * a screen open after losing the role, sees a refusal: the content is not mounted, so nothing is
 * asked of the API. The API refuses too (403 `admin.forbidden`); this is only the polite side.
 */
export function AdminGate({ children }: { children: ReactNode }) {
  const isAdmin = useIsAdmin();
  if (!isAdmin) {
    return (
      <Screen scroll={false}>
        <EmptyState
          icon="info"
          title={t.admin.forbiddenTitle}
          message={t.errors['admin.forbidden']}
          action={{ label: t.common.back, onPress: leaveScreen }}
        />
      </Screen>
    );
  }
  return <>{children}</>;
}
