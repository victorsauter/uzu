import type { ReactNode } from 'react';
import { View } from 'react-native';

import {
  Button,
  IconButton,
  Text,
  TextLink,
  type ButtonSize,
  type ButtonVariant,
  type IconButtonVariant,
} from '@/components';
import { useTheme } from '@/theme';

import { Section } from './Section';

const variants: ButtonVariant[] = ['primary', 'tonal', 'plain', 'dangerSoft', 'danger'];
const sizes: ButtonSize[] = ['sm', 'md', 'lg'];
const iconVariants: IconButtonVariant[] = ['tonal', 'compact', 'material'];

const noop = () => {};

function Group({
  id,
  title,
  note,
  children,
}: {
  id: string;
  title: string;
  note?: string;
  children: ReactNode;
}) {
  const { spacing } = useTheme();
  return (
    <View testID={`gallery-buttons-${id}`} style={{ gap: spacing.sm }}>
      <View>
        <Text variant="subheading">{title}</Text>
        {note ? (
          <Text variant="caption" color="textMuted">
            {note}
          </Text>
        ) : null}
      </View>
      {children}
    </View>
  );
}

/** A wrapping row: at large text the buttons stack instead of being clipped. */
function Row({ children }: { children: ReactNode }) {
  const { spacing } = useTheme();
  return (
    <View
      style={{
        flexDirection: 'row',
        flexWrap: 'wrap',
        alignItems: 'center',
        gap: spacing.md,
      }}
    >
      {children}
    </View>
  );
}

/**
 * Button (charter 4.1), TextLink (4.3) and IconButton (4.2) in every variant, size and state that
 * can be drawn still. The pressed state (a scale on iOS, a ripple on Android) needs a finger: press
 * a button to see it.
 */
export function ButtonsSection() {
  const { colors, spacing, radii } = useTheme();
  return (
    <Section
      id="buttons"
      title="Buttons"
      note="Button variants and sizes, TextLink and IconButton. Press one to see the scale (iOS) or the ripple (Android)."
    >
      <View style={{ gap: spacing.xl }}>
        {sizes.map((size) => (
          <Group key={size} id={`size-${size}`} title={`Button · ${size}`}>
            <Row>
              {variants.map((variant) => (
                <Button
                  key={variant}
                  size={size}
                  variant={variant}
                  label={variant}
                  onPress={noop}
                />
              ))}
            </Row>
          </Group>
        ))}
        <Group id="icon" title="Button with an icon" note="20, left of the label, 8 apart.">
          <Row>
            {variants.map((variant) => (
              <Button key={variant} icon="plus" variant={variant} label={variant} onPress={noop} />
            ))}
          </Row>
        </Group>
        <Group
          id="disabled"
          title="Button · disabled"
          note="A muted fill and a muted label, no transparency, whatever the variant."
        >
          <Row>
            {sizes.map((size) => (
              <Button key={size} size={size} label={`disabled ${size}`} disabled onPress={noop} />
            ))}
            <Button label="plain" variant="plain" disabled onPress={noop} />
          </Row>
        </Group>
        <Group
          id="loading"
          title="Button · loading"
          note="A spinner in place of the label; the width does not change."
        >
          <Row>
            {variants.map((variant) => (
              <Button key={variant} variant={variant} label={variant} loading onPress={noop} />
            ))}
          </Row>
        </Group>
        <Group id="text-link" title="TextLink" note="Label metrics, primary, a target of 44 / 48.">
          <Row>
            <TextLink label="Annuler l'invitation" accessibilityRole="button" onPress={noop} />
            <TextLink label="Conditions d'utilisation" onPress={noop} />
            <TextLink label="Disabled" disabled onPress={noop} />
          </Row>
        </Group>
        <Group
          id="icon-button"
          title="IconButton"
          note="Tonal 44, compact 36 with a target of 44 / 48, on material 44 (iOS) or 48 (Android) over a map or a photo."
        >
          <Row>
            {iconVariants.map((variant) => (
              <View
                key={variant}
                style={[
                  { alignItems: 'center', gap: spacing.xs },
                  variant === 'material'
                    ? {
                        padding: spacing.md,
                        borderRadius: radii.md,
                        backgroundColor: colors.infoSoft,
                      }
                    : null,
                ]}
              >
                <IconButton
                  icon={variant === 'compact' ? 'more' : 'locate'}
                  variant={variant}
                  accessibilityLabel={`${variant} icon button`}
                  onPress={noop}
                />
                <Text variant="caption" color="textMuted">
                  {variant}
                </Text>
              </View>
            ))}
            <View style={{ alignItems: 'center', gap: spacing.xs }}>
              <IconButton
                icon="locate"
                accessibilityLabel="disabled icon button"
                disabled
                onPress={noop}
              />
              <Text variant="caption" color="textMuted">
                disabled
              </Text>
            </View>
          </Row>
        </Group>
      </View>
    </Section>
  );
}
