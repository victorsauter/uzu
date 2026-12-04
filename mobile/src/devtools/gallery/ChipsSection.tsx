import { useState, type ReactNode } from 'react';
import { View } from 'react-native';

import { Chip, ChipRow, Icon, SegmentedControl, Text } from '@/components';
import { useTheme } from '@/theme';

import { Section } from './Section';

function Group({ title, note, children }: { title: string; note?: string; children: ReactNode }) {
  const { spacing } = useTheme();
  return (
    <View style={{ gap: spacing.sm }}>
      <Text variant="subheading">{title}</Text>
      {note ? (
        <Text variant="caption" color="textMuted">
          {note}
        </Text>
      ) : null}
      {children}
    </View>
  );
}

const families = ['Tout', 'Balades', 'Gardiens', 'Pensions', 'Clubs', 'Demandes', 'Amis'];

/** A round thumbnail for the dog tag: the photo goes here in the app. */
function Thumbnail() {
  const { colors, radii, dogTag, iconSizes } = useTheme();
  return (
    <View
      style={{
        width: dogTag.thumbnail,
        height: dogTag.thumbnail,
        borderRadius: radii.pill,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: colors.infoSoft,
      }}
    >
      <Icon name="paw" size={iconSizes.sm} color="info" />
    </View>
  );
}

/** Chip (four kinds, every state), a row of chips with its fade, and the segmented control (charter 4.4, 4.10). */
export function ChipsSection() {
  const { colors, spacing, radii } = useTheme();
  const [filter, setFilter] = useState('Balades');
  const [size, setSize] = useState<string | null>('Moyen');
  const [several, setSeveral] = useState<string[]>(['Filou']);
  const [floating, setFloating] = useState(true);
  const [access, setAccess] = useState<'open' | 'approval'>('open');
  const [leash, setLeash] = useState<'required' | 'free'>('required');
  const [three, setThree] = useState('week');
  const [four, setFour] = useState('all');
  const row = {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: spacing.sm,
  } as const;
  return (
    <Section
      id="chips"
      title="Chips and segmented control"
      note="Filter 36, form choice 44 with a check, floating 44 on the material, dog tag 28. The pressed state shows while you press (scale on iOS)."
    >
      <Group
        title="Filter chip (36)"
        note="Unselected, selected (touch to change), disabled, with an icon, with a count."
      >
        <View style={row}>
          {families.slice(0, 3).map((label) => (
            <Chip
              key={label}
              label={label}
              selected={filter === label}
              onPress={() => setFilter(label)}
            />
          ))}
          <Chip label="Désactivé" selected={false} disabled />
          <Chip label="Désactivé choisi" selected disabled />
          <Chip label="Filtres" icon="sliders" selected={false} haptic={false} />
          <Chip label="Filtres" icon="sliders" count={2} selected haptic={false} />
        </View>
      </Group>
      <Group title="Form choice chip (44)" note="One value (radio) and several values (checkbox).">
        <View style={row}>
          {['Petit', 'Moyen', 'Grand'].map((label) => (
            <Chip
              key={label}
              kind="choice"
              role="radio"
              label={label}
              selected={size === label}
              onPress={() => setSize(label)}
            />
          ))}
          <Chip kind="choice" label="Indisponible" selected={false} disabled />
        </View>
        <View style={row}>
          {['Filou', 'Biscotte', 'Praline'].map((label) => (
            <Chip
              key={label}
              kind="choice"
              role="checkbox"
              label={label}
              selected={several.includes(label)}
              onPress={() =>
                setSeveral((current) =>
                  current.includes(label)
                    ? current.filter((item) => item !== label)
                    : [...current, label],
                )
              }
            />
          ))}
        </View>
      </Group>
      <Group
        title="Floating chip (44, on the material)"
        note="Over the map or a photo; tinted when selected."
      >
        <View
          style={[
            row,
            { padding: spacing.lg, borderRadius: radii.lg, backgroundColor: colors.infoSoft },
          ]}
        >
          <Chip
            kind="floating"
            label="Autour de moi"
            selected={floating}
            onPress={() => setFloating((current) => !current)}
          />
          <Chip kind="floating" label="Mes amis" selected={false} onPress={() => {}} />
          <Chip kind="floating" label="Taille" trailingIcon="chevronDown" onPress={() => {}} />
          <Chip kind="floating" label="Désactivé" disabled />
        </View>
      </Group>
      <Group
        title="Dog tag (28, not a button)"
        note="Read-only: a dog with its thumbnail, or a plain label."
      >
        <View style={row}>
          <Chip kind="tag" label="Filou" leading={<Thumbnail />} />
          <Chip kind="tag" label="Biscotte" leading={<Thumbnail />} />
          <Chip kind="tag" label="Randonnée" />
        </View>
      </Group>
      <Group
        title="Chip row"
        note="Scrolls to the screen edge with a fade where chips continue, never clipped. With large text it wraps instead."
      >
        <ChipRow bleed={false}>
          {families.map((label) => (
            <Chip
              key={label}
              label={label}
              selected={filter === label}
              onPress={() => setFilter(label)}
            />
          ))}
        </ChipRow>
        <ChipRow wrap>
          {families.slice(0, 4).map((label) => (
            <Chip
              key={label}
              label={label}
              selected={filter === label}
              onPress={() => setFilter(label)}
            />
          ))}
        </ChipRow>
      </Group>
      <Group
        title="Segmented control (44, segments 36)"
        note="Two to four segments; the selected one slides, not under Reduce Motion."
      >
        <SegmentedControl
          accessibilityLabel="Laisse"
          options={[
            { value: 'required', label: 'Laisse obligatoire' },
            { value: 'free', label: 'Liberté possible' },
          ]}
          value={leash}
          onChange={setLeash}
        />
        <SegmentedControl
          accessibilityLabel="Accès"
          options={[
            { value: 'open', label: 'Ouverte' },
            { value: 'approval', label: 'Sur approbation' },
          ]}
          value={access}
          onChange={setAccess}
        />
        <SegmentedControl
          accessibilityLabel="Période"
          options={[
            { value: 'today', label: 'Aujourd’hui' },
            { value: 'week', label: 'Semaine' },
            { value: 'month', label: 'Mois' },
          ]}
          value={three}
          onChange={setThree}
        />
        <SegmentedControl
          accessibilityLabel="Affichage"
          options={[
            { value: 'all', label: 'Tout' },
            { value: 'walks', label: 'Balades' },
            { value: 'care', label: 'Gardes' },
            { value: 'clubs', label: 'Clubs' },
          ]}
          value={four}
          onChange={setFour}
        />
      </Group>
    </Section>
  );
}
