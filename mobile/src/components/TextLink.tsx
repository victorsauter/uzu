import type { PressableProps } from 'react-native';

import { currentTouchTarget } from '@/lib/touchTarget';
import { useTheme } from '@/theme';

import { PressableScale } from './PressableScale';
import { Text } from './Text';

export interface TextLinkProps extends Omit<PressableProps, 'children' | 'style'> {
  label: string;
  /** `link` (default) opens something; `button` runs an action on the screen. */
  accessibilityRole?: 'link' | 'button';
}

/**
 * A text link in the `primary` colour and the `label` metrics (charter 4.3): « Annuler
 * l'invitation », « Signaler », the legal links. The text keeps its size and the target is at
 * least 44 high (48 on Android), taller than the line.
 */
export function TextLink({
  label,
  accessibilityRole = 'link',
  accessibilityLabel,
  disabled = false,
  ...props
}: TextLinkProps) {
  const { colors } = useTheme();
  return (
    <PressableScale
      accessibilityRole={accessibilityRole}
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      ripple={{ color: colors.primary }}
      style={{
        minHeight: currentTouchTarget(),
        minWidth: currentTouchTarget(),
        justifyContent: 'center',
      }}
      {...props}
    >
      <Text variant="label" color={disabled ? 'textMuted' : 'primary'}>
        {label}
      </Text>
    </PressableScale>
  );
}
