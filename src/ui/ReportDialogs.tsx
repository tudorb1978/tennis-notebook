import { ActivityIndicator, Platform, View } from 'react-native';
import type { MatchPDFVariant } from '../reports/pdf.ts';
import { Button, Heading, Row, Stack, T, useTheme } from './kit.tsx';
import { PDFReady } from './PDFReady.tsx';
import { Icon } from './Icon.tsx';
import type { IconName } from './Icon.tsx';
import type { NotebookController } from '../application/useNotebook.ts';

const matchPDFOptions: readonly { variant: MatchPDFVariant; title: string; description: string; icon: IconName }[] = [
  { variant: 'summary', title: 'Stats summary', description: 'A short report with match stats and match notes.', icon: 'chart' },
  { variant: 'point-by-point', title: 'Point-by-point', description: 'The score, shots and observations for each point, with stats after each set.', icon: 'history' },
  { variant: 'combined', title: 'Combined report', description: 'The stats summary and full point-by-point report in one PDF.', icon: 'report' },
];
type DialogState = Pick<NotebookController,
  'panel' | 'busy' | 'record' | 'exportMatchPDF' | 'viewPDF' | 'sharePDF'>;

export function ReportDialogs({ state }: { state: DialogState }) {
  const c = useTheme();
  const {
    panel, busy, record, exportMatchPDF, viewPDF, sharePDF
  } = state;
  return <>
    {panel?.kind === 'export-match-pdf' && record && <Stack>
      <View style={{ gap: 4 }}>
        <Heading>Export match PDF</Heading>
        <T small muted>{Platform.OS === 'web' ? 'Choose a report to download.' : 'Choose a report, then view or share the PDF.'}</T>
      </View>
      <View style={{ gap: 8 }}>
        {matchPDFOptions.map(({ variant, title, description, icon }) => <Button
          key={variant} testID={`match-pdf-${variant}`} label={`${title}. ${description}`} disabled={busy}
          onPress={() => void exportMatchPDF(variant, title)}>
          <Row style={{ flexWrap: 'nowrap', gap: 12 }}>
            <View style={{ padding: 9, borderRadius: 9, backgroundColor: c.soft }}><Icon name={icon} color={c.accent} /></View>
            <View style={{ flex: 1, minWidth: 0 }}><T bold>{title}</T><T small muted>{description}</T></View>
            <Icon name={Platform.OS === 'web' ? 'download' : 'chevron-right'} color={c.sub} size={16} />
          </Row>
        </Button>)}
      </View>
      {busy && <Row style={{ justifyContent: 'center' }}>
        <ActivityIndicator color={c.accent} />
        <View accessibilityLiveRegion="polite"><T small muted>Preparing PDF…</T></View>
      </Row>}
    </Stack>}
    {panel?.kind === 'pdf-ready' && <PDFReady title={panel.title} description={panel.description}
      canView={panel.pdf.canView} busy={busy}
      onView={() => void viewPDF(panel.pdf)}
      onShare={() => void sharePDF(panel.pdf)}
    />}
  </>;
}
