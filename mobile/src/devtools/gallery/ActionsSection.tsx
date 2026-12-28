import { useContext, useState, type ReactNode } from 'react';
import { View } from 'react-native';

import {
  ActionBar,
  Button,
  DogSelector,
  SlotsSummary,
  Text,
  TextField,
  useScrollToFirstError,
  useToast,
} from '@/components';
import { t } from '@/strings';
import { useTheme } from '@/theme';

import { galleryDogs, gallerySlotDogs } from './galleryData';
import { Section } from './Section';
import { GalleryDemoContext, templateDemos } from './TemplateDemos';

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

const noop = () => undefined;

/** The join moment (charter 6.2): the button turns into the capsule in place; « Rejouer » starts again. */
function JoinMoment() {
  const [joined, setJoined] = useState(false);
  const [run, setRun] = useState(0);
  return (
    <View testID="gallery-join-moment">
      <ActionBar
        primary={{
          label: 'Inscrire Filou',
          onPress: () => {
            setRun((n) => n + 1);
            setJoined(true);
          },
        }}
        done={joined ? { label: t.walk.registered, animate: true } : undefined}
        key={run}
      />
      {joined ? (
        <Button label="Replay" variant="plain" size="sm" onPress={() => setJoined(false)} />
      ) : null}
    </View>
  );
}

/** A failed submit (charter 7): the first field in error shakes once and the error haptic is requested once. */
function FailedSubmit() {
  const { spacing } = useTheme();
  const scrollToFirstError = useScrollToFirstError();
  return (
    <View testID="gallery-failed-submit" style={{ gap: spacing.sm }}>
      <TextField name="demo" label="Titre" value="" onChangeText={noop} error={t.common.required} />
      <Button
        label="Fail a submit"
        variant="tonal"
        size="sm"
        onPress={() => void scrollToFirstError({ demo: t.common.required, other: 'x' })}
      />
    </View>
  );
}

/**
 * The docked action bar, the toast, the dog selector, the slots summary (charter 4.12, 4.13, 4.16,
 * 4.17) and the four screen templates of section 5, each opened as a demo screen.
 */
export function ActionsSection() {
  const { spacing } = useTheme();
  const toast = useToast();
  const openDemo = useContext(GalleryDemoContext);
  const [selected, setSelected] = useState<string[]>(['filou']);
  const toggle = (id: string) =>
    setSelected((current) =>
      current.includes(id) ? current.filter((item) => item !== id) : [...current, id],
    );

  return (
    <Section
      id="actions"
      title="Action bar, toast, selector, slots, templates"
      note="Drawn in place here; on a screen the bar is docked at the bottom (Screen footer), rides on the keyboard and pads the scroll."
    >
      <Group title="ActionBar" note="Glass on iOS, opaque surface with a top hairline on Android.">
        <View testID="gallery-actionbar-enabled">
          <ActionBar primary={{ label: 'Inscrire Filou', onPress: noop }} />
        </View>
        <View testID="gallery-actionbar-disabled">
          <ActionBar
            primary={{ label: 'Inscrire', onPress: noop, disabled: true }}
            reason="Choisis au moins un chien"
          />
        </View>
        <View testID="gallery-actionbar-secondary">
          <ActionBar
            primary={{ label: 'Publier', onPress: noop }}
            secondary={{ label: 'Brouillon', onPress: noop }}
            summary="3 photos choisies"
          />
        </View>
        <View testID="gallery-actionbar-danger-soft">
          <ActionBar
            primary={{ label: 'Retirer la validation', onPress: noop, variant: 'dangerSoft' }}
          />
        </View>
        <View testID="gallery-actionbar-leading">
          <ActionBar
            primary={{ label: 'Inscrire', onPress: noop, disabled: selected.length === 0 }}
            reason="Choisis au moins un chien"
            leading={
              <DogSelector
                dogs={galleryDogs}
                selected={selected}
                onToggle={toggle}
                showNames={false}
              />
            }
          />
        </View>
      </Group>
      <Group
        title="Toast"
        note="One at a time, above the action bar or the tab bar; leaves by itself."
      >
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
          <Button
            label="Show a toast"
            variant="tonal"
            size="sm"
            onPress={() => toast.show({ message: 'Souvenir publié' })}
          />
          <Button
            label="Toast with an action"
            variant="tonal"
            size="sm"
            onPress={() =>
              toast.show({
                message: 'Souvenir supprimé',
                action: { label: t.toast.undo, onPress: noop },
              })
            }
          />
        </View>
      </Group>
      <Group
        title="Success and error moments"
        note="The join button turns into the « Inscrit » capsule over 320 ms with a success haptic; a failed submit shakes the first field in error once with an error haptic. Reduce Motion: no shake, no turn, haptics stay."
      >
        <JoinMoment />
        <FailedSubmit />
      </Group>
      <Group
        title="DogSelector"
        note="Avatars 44; chosen: fawn ring and check; unavailable: disabled."
      >
        <DogSelector
          testID="gallery-dog-selector"
          dogs={galleryDogs}
          selected={selected}
          onToggle={toggle}
        />
      </Group>
      <Group title="SlotsSummary" note="8 places · 12 places (+4) · no limit, 10 dogs (+2).">
        <SlotsSummary testID="gallery-slots-8" dogs={gallerySlotDogs.slice(0, 3)} capacity={8} />
        <SlotsSummary testID="gallery-slots-12" dogs={gallerySlotDogs.slice(0, 5)} capacity={12} />
        <SlotsSummary testID="gallery-slots-open" dogs={gallerySlotDogs} capacity={null} />
      </Group>
      <Group title="Templates" note="Each opens a demo screen built on the template.">
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
          {templateDemos.map(({ id, label }) => (
            <Button key={id} label={label} variant="tonal" size="sm" onPress={() => openDemo(id)} />
          ))}
        </View>
      </Group>
    </Section>
  );
}
