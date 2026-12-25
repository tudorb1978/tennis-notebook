import { ActivityIndicator, Platform, View } from 'react-native';
import { availableMatchPDFs, type MatchPDFVariant } from '../reports/matchPDFOptions.ts';
import { Button, Heading, Row, Stack, T, useTheme } from './kit.tsx';
import { PDFReady } from './PDFReady.tsx';
import { Icon } from './Icon.tsx';
import type { IconName } from './Icon.tsx';
import type { NotebookController } from '../application/useNotebook.ts';

const reportIcons: Record<MatchPDFVariant, IconName> = {
  summary: 'chart', 'match-and-sets': 'court', 'point-by-point': 'history', combined: 'report',
};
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
        {availableMatchPDFs(record.format).map(({ variant, title, description }) => <Button
          key={variant} testID={`match-pdf-${variant}`} label={`${title}. ${description}`} disabled={busy}
          onPress={() => void exportMatchPDF(variant, title)}>
          <Row style={{ flexWrap: 'nowrap', gap: 12 }}>
            <View style={{ padding: 9, borderRadius: 9, backgroundColor: c.soft }}><Icon name={reportIcons[variant]} color={c.accent} /></View>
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
