import { t } from '@/strings';
import { useTheme } from '@/theme';

import { Button } from './Button';
import { Card } from './Card';
import { Icon } from './Icon';
import { Text } from './Text';

export interface CareDisclaimerProps {
  onAccept: () => void;
}

/**
 * « Uzu met en relation… »: what Uzu does and does not do for a care (spec V2 §4.11). Shown before
 * the first request or application, accepted once (`useCareDisclaimer` remembers it on the device).
 * A `tinted` card (charter 4.6: a highlight): a notice the person must read, not a form field. Its
 * button is the one primary action of the screen while it shows.
 */
export function CareDisclaimer({ onAccept }: CareDisclaimerProps) {
  const { spacing } = useTheme();
  return (
    <Card variant="tinted" style={{ gap: spacing.md }}>
      <Icon name="info" size="xl" color="primary" />
      <Text variant="subheading">{t.care.disclaimerTitle}</Text>
      <Text>{t.care.disclaimer}</Text>
      <Button label={t.care.disclaimerAccept} onPress={onAccept} />
    </Card>
  );
}
