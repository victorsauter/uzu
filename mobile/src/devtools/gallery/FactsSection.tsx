import { View } from 'react-native';

import { AgendaEntryRow, FactGrid, ListGroup, Text } from '@/components';
import { useTheme } from '@/theme';

import { galleryCare } from './galleryData';
import { Section } from './Section';

const facts = [
  { label: 'Taille', value: 'Petit' },
  { label: 'Sociabilité', value: 'Joueur' },
  { label: 'Laisse', value: 'Tire un peu' },
];

/** The quiet cells of the detail screens (`FactGrid`) and the row of the Agenda. */
export function FactsSection() {
  const { spacing } = useTheme();
  return (
    <Section
      id="facts"
      title="Facts and agenda row"
      note="FactGrid (dog, care, care request) and AgendaEntryRow, in a grouped list."
    >
      <View style={{ gap: spacing.sm }}>
        <Text variant="subheading">FactGrid, two columns</Text>
        <FactGrid testID="gallery-fact-grid" facts={facts} />
        <Text variant="subheading">FactGrid, a highlighted cell</Text>
        <FactGrid
          facts={[
            { label: 'Type actuel', value: 'Éducateur' },
            { label: 'Type demandé', value: 'Pension', highlighted: true },
          ]}
        />
        <Text variant="subheading">FactGrid, one column</Text>
        <FactGrid
          facts={[{ label: 'Jouet préféré', value: 'Une balle de tennis usée' }]}
          columns={1}
        />
      </View>
      <View style={{ gap: spacing.sm }}>
        <Text variant="subheading">AgendaEntryRow</Text>
        <ListGroup>
          <AgendaEntryRow care={galleryCare()} role="Owner" onPress={() => {}} />
          <AgendaEntryRow
            care={galleryCare({ id: 'gallery-care-2', status: 'Cancelled' })}
            role="Carer"
            onPress={() => {}}
          />
        </ListGroup>
      </View>
    </Section>
  );
}
