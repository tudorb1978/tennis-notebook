import { matchBehaviourAnalysis } from '../reports/behaviourAnalysis.ts';
import { useMemo, useState } from 'react';
import { ActivityIndicator, Platform, View } from 'react-native';
import { availableMatchPDFs, type MatchPDFVariant } from '../reports/matchPDFOptions.ts';
import { Button, Checkbox, Heading, Row, Stack, T, useTheme } from './kit.tsx';
import { PDFReady } from './PDFReady.tsx';
import { Icon } from './Icon.tsx';
import type { IconName } from './Icon.tsx';
import type { NotebookController } from '../application/useNotebook.ts';

const reportIcons: Record<MatchPDFVariant, IconName> = {
  summary: 'chart', 'match-and-sets': 'court', 'point-by-point': 'history', combined: 'report',
};
type DialogState = Pick<NotebookController,
  'panel' | 'busy' | 'record' | 'projection' | 'exportMatchPDF' | 'exportPlayerPDF' | 'sharePlayerPDF' | 'viewPDF' | 'sharePDF'>;

export function ReportDialogs({ state }: { state: DialogState }) {
  const { panel, busy, viewPDF, sharePDF } = state;
  if (panel?.kind === 'pdf-ready') return <PDFReady title={panel.title} description={panel.description}
    canView={panel.pdf.canView} busy={busy}
    onView={() => void viewPDF(panel.pdf)} onShare={() => void sharePDF(panel.pdf)} />;
  if (panel?.kind !== 'export-match-pdf' && panel?.kind !== 'export-performance-pdf') return null;
  // Mount afresh for every export. Permission to include observations is per file.
  return <PDFOptions key={panel.kind} state={state} />;
}

function PDFOptions({ state }: { state: DialogState }) {
  const c = useTheme();
  const { panel, record, busy, exportMatchPDF, exportPlayerPDF, sharePlayerPDF } = state;
  const [includeMomentum, setIncludeMomentum] = useState(true);
  const hasPoints = !!state.projection?.points.length;
  const [includeInsights, setIncludeInsights] = useState(false);
  const [include, setInclude] = useState(false);
  const performance = panel?.kind === 'export-performance-pdf' ? panel.report : null;
  const { projection } = state;
  const behaviour = useMemo(() => performance ? performance.behaviour
    : projection ? matchBehaviourAnalysis(projection) : undefined, [performance, projection]);
  const [includeBehaviourAnalysis, setAnalysis] = useState(false);
  const [includeBehaviourInsights, setInsights] = useState(false);
  const options = { includeBehaviourAnalysis, includeBehaviourInsights };
  const web = Platform.OS === 'web';
  return <Stack>
    <View style={{ gap: 4 }}>
      <Heading>{performance ? (performance.eventName ? 'Export event PDF' : 'Export player PDF') : 'Export match PDF'}</Heading>
      <T small muted>{performance ? `${performance.name} · ${performance.scope}`
        : web ? 'Choose a report to download.' : 'Choose a report, then view or share the PDF.'}</T>
    </View>
    {panel?.kind === 'export-match-pdf' && hasPoints &&
      <Checkbox testID="pdf-momentum" label="Include momentum chart" checked={includeMomentum}
        disabled={busy} onPress={() => setIncludeMomentum(value => !value)}>
        <T small bold>Include momentum chart</T>
        <T small muted>{record && record.format.stages.length > 1
          ? 'The full report adds a chart for each set, including any deciding tie-break.'
          : 'Show who won more of the last five points throughout the match.'}</T>
      </Checkbox>}
    {panel?.kind === 'export-match-pdf' &&
      <Checkbox testID="pdf-insights" label="Include match insights" checked={includeInsights}
        disabled={busy || !panel.hasInsights} onPress={() => setIncludeInsights(value => !value)}>
        <T small bold>Include match insights</T>
        <T small muted>{panel.hasInsights ? 'Add the insights and supporting figures at the end of the PDF.'
          : 'No insights are available for this match yet.'}</T>
      </Checkbox>}
    {!!behaviour?.tables.length && <Checkbox testID="pdf-behaviour-analysis" label="Include behaviour analysis"
      checked={includeBehaviourAnalysis} disabled={busy} onPress={() => setAnalysis(value => !value)}>
      <T small bold>Include behaviour analysis</T>
      <T small muted>Show how {performance?.name ?? record?.players[0].name} played after incidents and during marked periods.{performance ? ' Completed matches only.' : ''}</T>
    </Checkbox>}
    {!!behaviour?.insights.length && <Checkbox testID="pdf-behaviour-insights" label="Include behaviour insights"
      checked={includeBehaviourInsights} disabled={busy} onPress={() => setInsights(value => !value)}>
      <T small bold>Include behaviour insights</T>
      <T small muted>Add {behaviour.insights.length === 1 ? 'one finding' : behaviour.insights.length + ' findings'} with supporting figures. This does not include written notes.</T>
    </Checkbox>}
    {(!performance || performance.noteSummary.length > 0) &&
      <Checkbox testID="pdf-observations" label="Include personal observations" checked={include}
        disabled={busy} onPress={() => setInclude(value => !value)}>
        <T small bold>Include personal observations</T>
        <T small muted>{performance ? 'Add totals for player behaviour and calls. Written notes stay private.'
          : 'Show match notes first. Include behaviour tables in stats and a timeline under momentum charts. Point logs include notes, behaviour, calls and custom reasons.'}</T>
      </Checkbox>}
    {performance ? <>
      <Button primary icon={web ? 'download' : 'report'} disabled={busy} testID="prepare-performance-pdf"
        onPress={() => void exportPlayerPDF(performance, include, options)}>{web ? 'Download PDF' : 'Prepare PDF'}</Button>
      {sharePlayerPDF && <Button icon="upload" disabled={busy} onPress={() => void sharePlayerPDF(performance, include, options)}>Share PDF</Button>}
    </> : record &&
      <View style={{ gap: 8 }}>
        {availableMatchPDFs(record.format).map(({ variant, title, description }) => <Button
          key={variant} testID={`match-pdf-${variant}`} label={`${title}. ${description}`} disabled={busy}
          onPress={() => void exportMatchPDF(variant, title, { ...options, includeObservations: include, includeInsights, includeMomentum: hasPoints && includeMomentum })}>
          <Row style={{ flexWrap: 'nowrap', gap: 12 }}>
            <View style={{ padding: 9, borderRadius: 9, backgroundColor: c.soft }}><Icon name={reportIcons[variant]} color={c.accent} /></View>
            <View style={{ flex: 1, minWidth: 0 }}><T bold>{title}</T><T small muted>{description}</T></View>
            <Icon name={Platform.OS === 'web' ? 'download' : 'chevron-right'} color={c.sub} size={16} />
          </Row>
        </Button>)}
      </View>}
    {busy && <Row style={{ justifyContent: 'center' }}>
      <ActivityIndicator color={c.accent} />
      <View accessibilityLiveRegion="polite"><T small muted>Preparing PDF…</T></View>
    </Row>}
  </Stack>;
}
