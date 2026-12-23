import { useState, type ReactNode } from 'react';
import { View } from 'react-native';

import {
  DateField,
  DateTimeField,
  DurationField,
  FieldRow,
  SelectField,
  Stepper,
  SwitchRow,
  Text,
  TextField,
} from '@/components';
import { useTheme } from '@/theme';

import { Section } from './Section';

function Group({ title, children }: { title: string; children: ReactNode }) {
  const { spacing } = useTheme();
  return (
    <View style={{ gap: spacing.md }}>
      <Text variant="subheading">{title}</Text>
      {children}
    </View>
  );
}

const noop = () => {};

/**
 * The fields of the charter (4.10): text field, date, time, select, stepper and switch row, in every
 * state a form shows. The focus state is shown by touching a field; a press cannot be frozen.
 */
export function FieldsSection() {
  const { spacing } = useTheme();
  const [title, setTitle] = useState('Petit tour du soir au village');
  const [description, setDescription] = useState('');
  const [bio, setBio] = useState('');
  const [date, setDate] = useState<Date | null>(null);
  const [filledDate, setFilledDate] = useState<Date | null>(new Date(2020, 2, 4));
  const [startsAt, setStartsAt] = useState(new Date(2026, 11, 10, 18, 30));
  const [maxDogs, setMaxDogs] = useState(8);
  const [duration, setDuration] = useState(60);
  const [repeat, setRepeat] = useState(false);
  const [notifications, setNotifications] = useState(true);

  return (
    <Section
      id="fields"
      title="Fields"
      note="Text, date, time, select, stepper and switch row (charter 4.10). Touch a field to see its focus."
    >
      <View style={{ gap: spacing.xl }}>
        <Group title="TextField">
          <TextField label="Titre" value={title} onChangeText={setTitle} />
          <TextField
            label="Description"
            optional
            value={description}
            onChangeText={setDescription}
            placeholder="Le parcours, le rythme, ce qu’il faut savoir"
            hint="300 caractères au maximum."
          />
          <TextField
            label="Lieu de rendez-vous"
            value=""
            onChangeText={noop}
            error="Indique un lieu de rendez-vous."
          />
          <TextField
            label="Quelques mots sur toi"
            optional
            multiline
            value={bio}
            onChangeText={setBio}
            placeholder="Trois lignes au minimum, puis le champ grandit."
          />
          <TextField label="Identifiant" value="dev-user-1" editable={false} onChangeText={noop} />
        </Group>

        <Group title="DateField">
          <DateField
            label="Date de naissance"
            optional
            value={date}
            onChange={setDate}
            maximumDate={new Date()}
            pickLabel="Choisir la date"
            clearLabel="Effacer la date"
            hint="Facultatif pour un chien dont tu ne connais pas l’âge."
          />
          <DateField
            label="Date de naissance"
            value={filledDate}
            onChange={setFilledDate}
            pickLabel="Choisir la date"
            clearLabel="Effacer la date"
          />
          <DateField
            label="Jusqu’au"
            value={null}
            onChange={noop}
            pickLabel="Choisir une date de fin"
            clearLabel="Sans date de fin"
            error="La fin doit être après le début."
          />
        </Group>

        <Group title="DateTimeField (day and time side by side)">
          <DateTimeField
            label="Date et heure"
            value={startsAt}
            onChange={setStartsAt}
            dateA11yLabel="Choisir la date"
            timeA11yLabel="Choisir l’heure"
            hint="La balade doit commencer dans le futur."
          />
          <DateTimeField
            label="Date et heure"
            value={startsAt}
            onChange={setStartsAt}
            dateA11yLabel="Choisir la date"
            timeA11yLabel="Choisir l’heure"
            error="La balade doit commencer dans le futur."
          />
        </Group>

        <Group title="FieldRow (two fields on one line)">
          <FieldRow>
            <SelectField label="Gabarit" value="Moyen" onPress={noop} />
            <SelectField label="Durée" value="1 h" onPress={noop} />
          </FieldRow>
        </Group>

        <Group title="SelectField">
          <SelectField label="Gabarit" value="Moyen" onPress={noop} />
          <SelectField
            label="Logement"
            optional
            placeholder="Choisir un logement"
            onPress={noop}
            hint="Appartement, maison, ferme…"
          />
          <SelectField
            label="Gabarit"
            placeholder="Choisir un gabarit"
            onPress={noop}
            error="Choisis un gabarit."
          />
          <SelectField label="Gabarit" value="Moyen" disabled onPress={noop} />
        </Group>

        <Group title="DurationField">
          <DurationField
            label="Durée"
            value={duration}
            onChange={setDuration}
            min={15}
            max={180}
            step={15}
            hint="3 h au maximum."
          />
        </Group>

        <Group title="Stepper">
          <Stepper
            label="Nombre maximum de chiens"
            value={maxDogs}
            onChange={setMaxDogs}
            min={2}
            max={20}
            hint="Entre 2 et 20."
          />
          <Stepper label="Au minimum" value={2} onChange={noop} min={2} max={10} />
          <Stepper label="Au maximum" value={10} onChange={noop} min={2} max={10} />
          <Stepper
            label="Nombre maximum de chiens"
            value={1}
            onChange={noop}
            min={1}
            max={20}
            error="Entre 1 et 20."
          />
        </Group>

        <Group title="SwitchRow">
          <SwitchRow
            label="Répéter chaque semaine"
            description="Une nouvelle balade est créée chaque semaine, à la même heure."
            value={repeat}
            onValueChange={setRepeat}
          />
          <SwitchRow label="Notifications" value={notifications} onValueChange={setNotifications} />
          <SwitchRow label="Me montrer sur la carte" value={false} disabled onValueChange={noop} />
        </Group>
      </View>
    </Section>
  );
}
