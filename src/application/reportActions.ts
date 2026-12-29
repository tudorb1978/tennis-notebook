import { selectedBehaviour, type BehaviourOptions } from '../reports/behaviourAnalysis.ts';
import type { PlayerPerformanceReport } from '../reports/playerPerformance.ts';
import type { MatchPDFExtras, MatchPDFVariant } from '../reports/matchPDFOptions.ts';
import { reportCSV } from '../reports/report.ts';
import type { MatchRecord } from '../storage/model.ts';
import type { NotebookFiles, PreparedPDF, RunOperation } from './ports.ts';
import type { Panel } from './navigation.ts';

export function reportActions(files: NotebookFiles, record: MatchRecord | null, run: RunOperation, setPanel: (panel: Panel) => void) {
  function ready(pdf: PreparedPDF | null, title: string, summary: string, include: boolean, options: BehaviourOptions) {
    const description = [summary, options.includeBehaviourAnalysis && 'Behaviour analysis included',
      options.includeBehaviourInsights && 'Behaviour insights included', include && 'Personal observations included'].filter(Boolean).join(' · ');
    setPanel(pdf ? { kind: 'pdf-ready', pdf, title, description } : null);
  }

  const exportMatchPDF = (variant: MatchPDFVariant, title: string, extras: MatchPDFExtras) => run('Preparing PDF…', async () => {
    if (!record) return;
    const pdf = await files.exportMatchPDF(record, variant, extras);
    const details = `${record.players[0].name} vs ${record.players[1].name}`;
    ready(pdf, title, extras.includeInsights ? details + ' · Match insights included' : details, extras.includeObservations, extras);
  });
  const exportPlayerPDF = (report: PlayerPerformanceReport, include: boolean, options: BehaviourOptions = {}, share = false) => run('Preparing PDF…', async () => {
    // Apply the same privacy choice to download, native preview and web sharing.
    const { behaviour, noteSummary, ...stats } = report;
    const output = { ...stats, noteSummary: include ? noteSummary : [], ...selectedBehaviour(behaviour, options) };
    if (share && files.sharePlayerPDF) {
      await files.sharePlayerPDF(output);
      setPanel(null);
      return;
    }
    const pdf = await files.exportPlayerPDF(output);
    ready(pdf, report.eventName ? 'Event report' : 'Player performance', `${report.name} · ${report.scope}`, include, options);
  });
  const sharePlayerPDF = files.sharePlayerPDF &&
    ((report: PlayerPerformanceReport, include: boolean, options: BehaviourOptions = {}) => exportPlayerPDF(report, include, options, true));
  const exportMatchCSV = () => run('Preparing CSV…', async () => {
    if (record) await files.shareText(`tennis-match-${record.id}.csv`, reportCSV(record), 'text/csv');
  });
  const viewPDF = (pdf: PreparedPDF) => run('Opening PDF…', () => files.viewPDF(pdf));
  const sharePDF = (pdf: PreparedPDF) => run('Sharing PDF…', () => files.sharePDF(pdf));
  return { exportMatchPDF, exportPlayerPDF, sharePlayerPDF, exportMatchCSV, viewPDF, sharePDF };
}
