import { View } from 'react-native';

import { t } from '@/strings';
import type { LegalSection } from '@/strings/legal';
import { useTheme } from '@/theme';

import { Banner } from './Banner';
import { SectionHeader } from './SectionHeader';
import { Text } from './Text';

export interface LegalDocumentProps {
  title: string;
  intro: string;
  sections: readonly LegalSection[];
}

/**
 * A legal text: the provisional notice first, then the introduction and numbered sections. The
 * title is a `title`, the sections are `SectionHeader`s (`heading`, 24 apart), the running text is
 * `body`, and the column keeps a reading width (`readingWidth`) centred on a wide screen.
 */
export function LegalDocument({ title, intro, sections }: LegalDocumentProps) {
  const { spacing, readingWidth } = useTheme();
  return (
    <View
      testID="legal-document"
      style={{ width: '100%', maxWidth: readingWidth, alignSelf: 'center', gap: spacing.md }}
    >
      <Banner tone="warning" title={t.legal.provisionalNotice} message={t.legal.placeholdersNote} />
      <View style={{ gap: spacing.xs }}>
        <Text variant="title">{title}</Text>
        <Text color="textMuted" variant="caption">
          {t.legal.lastUpdate}
        </Text>
      </View>
      <Text>{intro}</Text>
      <View>
        {sections.map((section, index) => (
          <View key={section.title}>
            <SectionHeader title={`${index + 1}. ${section.title}`} />
            <View style={{ gap: spacing.md }}>
              {section.paragraphs.map((paragraph) => (
                <Text key={paragraph}>{paragraph}</Text>
              ))}
            </View>
          </View>
        ))}
      </View>
    </View>
  );
}
