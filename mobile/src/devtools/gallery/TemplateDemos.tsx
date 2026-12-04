import { createContext, useState } from 'react';
import { View } from 'react-native';

import {
  Button,
  Card,
  Chip,
  ChipRow,
  DetailScreen,
  DogSelector,
  FormScreen,
  ListGroup,
  ListRow,
  ListScreen,
  SectionHeader,
  SettingsScreen,
  SlotsSummary,
  Text,
  TextField,
  useToast,
} from '@/components';
import { useTheme } from '@/theme';

import { galleryDogs, gallerySlotDogs } from './galleryData';

export type TemplateDemoId = 'detail' | 'form' | 'list' | 'settings';

export const templateDemos: { id: TemplateDemoId; label: string }[] = [
  { id: 'detail', label: 'Detail template' },
  { id: 'form', label: 'Form template' },
  { id: 'list', label: 'List template' },
  { id: 'settings', label: 'Settings template' },
];

/** Opens a template demo in place of the gallery (no route: the gallery is one screen). */
export const GalleryDemoContext = createContext<(id: TemplateDemoId) => void>(() => undefined);

function BackToGallery({ onClose }: { onClose: () => void }) {
  return (
    <View style={{ alignSelf: 'flex-start' }}>
      <Button label="Back to the gallery" variant="tonal" size="sm" onPress={onClose} />
    </View>
  );
}

function DetailDemo({ onClose }: { onClose: () => void }) {
  const { colors, radii, spacing, avatarSizes } = useTheme();
  const [selected, setSelected] = useState<string[]>([]);
  const toast = useToast();
  return (
    <DetailScreen
      testID="gallery-demo-detail"
      edges={['top', 'left', 'right', 'bottom']}
      media={<View style={{ height: avatarSizes.xl * 2, backgroundColor: colors.infoSoft }} />}
      header={
        <View style={{ gap: spacing.sm }}>
          <BackToGallery onClose={onClose} />
          <Text variant="title">Tour du lac tranquille</Text>
          <Text color="textMuted">Samedi 14 décembre · 10:00 · Seppois-le-Haut</Text>
        </View>
      }
      actionBar={{
        primary: {
          label: selected.length > 1 ? 'Inscrire mes chiens' : 'Inscrire',
          disabled: selected.length === 0,
          onPress: () => {
            setSelected([]);
            toast.show({ message: 'Inscription envoyée' });
          },
        },
        reason: 'Choisis au moins un chien',
        leading: (
          <DogSelector
            dogs={galleryDogs}
            selected={selected}
            showNames={false}
            onToggle={(id) =>
              setSelected((current) =>
                current.includes(id) ? current.filter((item) => item !== id) : [...current, id],
              )
            }
          />
        ),
      }}
    >
      <SectionHeader title="Participants" figure="3 / 8" />
      <Card>
        <SlotsSummary dogs={gallerySlotDogs.slice(0, 3)} capacity={8} />
      </Card>
      <SectionHeader title="Le parcours" />
      <Card>
        <Text>
          Une boucle de quatre kilomètres autour de l’étang, à plat, avec une pause à mi-chemin.
        </Text>
      </Card>
      <SectionHeader title="Discussion" />
      <View
        style={{
          height: avatarSizes.xl * 3,
          borderRadius: radii.lg,
          backgroundColor: colors.surfaceMuted,
        }}
      />
    </DetailScreen>
  );
}

function FormDemo({ onClose }: { onClose: () => void }) {
  const { spacing } = useTheme();
  const [title, setTitle] = useState('');
  const [place, setPlace] = useState('');
  const [notes, setNotes] = useState('');
  const missing = !title.trim()
    ? 'Donne un titre à la balade'
    : !place.trim()
      ? 'Indique un lieu de rendez-vous'
      : null;
  const toast = useToast();
  return (
    <FormScreen
      testID="gallery-demo-form"
      edges={['top', 'left', 'right', 'bottom']}
      actionBar={{
        primary: {
          label: 'Créer la balade',
          disabled: missing !== null,
          onPress: () => toast.show({ message: 'Balade créée' }),
        },
        reason: missing ?? undefined,
      }}
    >
      <BackToGallery onClose={onClose} />
      <SectionHeader title="La balade" />
      <View style={{ gap: spacing.md }}>
        <TextField
          label="Titre"
          value={title}
          onChangeText={setTitle}
          placeholder="Par exemple : Tour du lac tranquille."
        />
        <TextField label="Lieu de rendez-vous" value={place} onChangeText={setPlace} />
      </View>
      <SectionHeader title="Pour les participants" />
      <TextField
        label="Description"
        optional
        multiline
        value={notes}
        onChangeText={setNotes}
        hint="300 caractères au maximum."
      />
      <SectionHeader title="Dernière section" />
      <Text color="textMuted">
        Its title stays visible above the docked bar once scrolled to the end.
      </Text>
    </FormScreen>
  );
}

function ListDemo({ onClose }: { onClose: () => void }) {
  const [filter, setFilter] = useState('Tout');
  const [refreshing, setRefreshing] = useState(false);
  return (
    <ListScreen
      testID="gallery-demo-list"
      title="Discussions"
      filters={
        <ChipRow>
          {['Tout', 'Balades', 'Privées', 'Gardes'].map((label) => (
            <Chip
              key={label}
              label={label}
              selected={filter === label}
              onPress={() => setFilter(label)}
            />
          ))}
        </ChipRow>
      }
      endOfList
      refreshing={refreshing}
      onRefresh={() => {
        setRefreshing(true);
        setTimeout(() => setRefreshing(false), 600);
      }}
    >
      <BackToGallery onClose={onClose} />
      {['Tour du lac', 'Balade des crêtes', 'Garde de Pixel'].map((name) => (
        <Card key={name} onPress={() => undefined} accessibilityLabel={name}>
          <Text variant="subheading">{name}</Text>
          <Text variant="caption" color="textMuted">
            The whole card is the target.
          </Text>
        </Card>
      ))}
    </ListScreen>
  );
}

function SettingsDemo({ onClose }: { onClose: () => void }) {
  const [notifications, setNotifications] = useState(true);
  return (
    <SettingsScreen
      testID="gallery-demo-settings"
      edges={['top', 'left', 'right', 'bottom']}
      destructive={{ label: 'Supprimer mon compte', onPress: () => undefined }}
    >
      <BackToGallery onClose={onClose} />
      <SectionHeader title="Compte" />
      <ListGroup>
        <ListRow icon="person" title="Mon profil" onPress={() => undefined} />
        <ListRow icon="paw" title="Mes chiens" value="2" onPress={() => undefined} />
      </ListGroup>
      <SectionHeader title="Notifications" />
      <ListGroup>
        <ListRow
          title="Recevoir les notifications"
          toggle={{ value: notifications, onValueChange: setNotifications }}
        />
      </ListGroup>
    </SettingsScreen>
  );
}

/** One template, filled with sample content, shown in place of the gallery. */
export function TemplateDemo({ id, onClose }: { id: TemplateDemoId; onClose: () => void }) {
  switch (id) {
    case 'detail':
      return <DetailDemo onClose={onClose} />;
    case 'form':
      return <FormDemo onClose={onClose} />;
    case 'list':
      return <ListDemo onClose={onClose} />;
    case 'settings':
      return <SettingsDemo onClose={onClose} />;
  }
}
