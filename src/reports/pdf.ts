import { returnCoverage, returnExplanation, returnFilters, returnRate, returnReport, returnRows, strokeColumns, strokeExplanation } from './returns.ts';
import { matchComparison, type MatchComparison } from './matchComparison.ts';
import { reportInsights, type Insight } from './playerInsights.ts';
import { limits, reportSample } from './insightEvidence.ts';
import type { PointDetailStats } from '../domain/pointDetails.ts';
import { PDFDocument, rgb } from 'pdf-lib';
import type { PDFPage } from 'pdf-lib';
import fontkit from '@pdf-lib/fontkit';
import { pointDetailTables, coverageLabel, countRows, formattedRates, servePointTable, strokeMetrics, strokeRows, strokeValues } from './metrics.ts';
import type { PlayerStats, summarisePoints } from '../domain/points.ts';
import { incidents, ongoing, ongoingKeys } from '../domain/observations.ts';
import { behaviourCaution, behaviourRate, matchBehaviourAnalysis, selectedBehaviour, type BehaviourAnalysis } from './behaviourAnalysis.ts';
import { behaviourSummary } from './behaviour.ts';
import { pointNoteSummary } from './pointNotes.ts';
import type { MomentumPlot } from './pdfChart.ts';
import { pdfMomentum } from './pdfMomentum.ts';
import { availableMatchPDFs, type MatchPDFExtras, type MatchPDFVariant } from './matchPDFOptions.ts';
import { buildPointByPoint } from './pointByPoint.ts';
import type { PointByPointEntry, PointByPointStage } from './pointByPoint.ts';
import { adjustmentSummary, pressurePointExplanation, pressurePointGroups, replayMatchForReport, resultParts, timingLabels } from './report.ts';
import type { ResultPart } from './report.ts';
import { performanceCountLabels, performanceNotice } from './playerPerformance.ts';
import type { PlayerPerformanceReport } from './playerPerformance.ts';
import type { MatchRecord } from '../storage/model.ts';

export interface ReportAssets {
  regular: Uint8Array;
  bold: Uint8Array;
  mark: Uint8Array;
  wordmark: Uint8Array;
}
export type { MatchPDFVariant } from './matchPDFOptions.ts';
type TextRole = 'title' | 'lead' | 'heading' | 'subheading' | 'body' | 'caption' | 'tableHeader' | 'tableBody' | 'tableTotal' | 'pointResult'
  | 'positive' | 'negative' | 'rally';
type TextBlock = readonly [text: string, role: TextRole, gapAfter?: number];
type RowTone = 'header' | 'labels' | 'plain' | 'stripe' | 'total';

interface ReportWriter {
  group: (blocks: readonly TextBlock[]) => void;
  summary: (lead: string | readonly ResultPart[], details: readonly string[]) => void;
  eventResults: (results: PlayerPerformanceReport['results']) => void;
  statsTable: (title: string, names: readonly [string, string], stats: ReturnType<typeof summarisePoints>, stage?: string) => void;
  returns: (names: readonly [string, string], players: readonly [PlayerStats, PlayerStats], stage?: string) => void;
  strokeTable: (names: readonly [string, string], stats: readonly [PlayerStats, PlayerStats], title?: string) => void;
  pointDetails: (name: string, stats: PointDetailStats, section?: 'serve' | 'other', stage?: string) => void;
  pressurePoints: (names: readonly string[], stats: readonly PlayerStats[]) => void;
  matchNotes: (notes: string) => void;
  behaviourAppendix: (name: string, data: BehaviourAnalysis) => void;
  matchInsights: (comparison: MatchComparison | null, cards: Insight[], player: string) => void;
  behaviour: (summary: ReturnType<typeof behaviourSummary>, names: readonly [string, string], stage?: string) => void;
  notesSummary: (summary: ReturnType<typeof pointNoteSummary>) => void;
  momentum: (chart: MomentumPlot) => void;
  pointTable: (stage: PointByPointStage, intro: readonly TextBlock[], chart?: MomentumPlot) => void;
}

/** Generate on-device without a WebView, remote service, or system print renderer. */
async function createReportPDF(title: string, kind: string, assets: ReportAssets, render: (writer: ReportWriter) => void): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);
  const regular = await doc.embedFont(assets.regular, { subset: true });
  const bold = await doc.embedFont(assets.bold, { subset: true });
  const mark = await doc.embedPng(assets.mark);
  const wordmark = await doc.embedPng(assets.wordmark);
  const markSize = mark.scale(26 / mark.height);
  const wordmarkSize = wordmark.scale(26 / wordmark.height);
  const regularCharacters = new Set(regular.getCharacterSet());
  const boldCharacters = new Set(bold.getCharacterSet());
  const court = rgb(.08, .22, .17);
  const ink = rgb(.10, .18, .14);
  const muted = rgb(.29, .38, .33);
  const line = rgb(.82, .87, .83);
  const soft = rgb(.92, .95, .90);
  const stripe = rgb(.97, .98, .97);
  const white = rgb(1, 1, 1);
  const green = rgb(.13, .36, .20);
  const blue = rgb(.15, .32, .56);
  const playerFills = [
    { labels: rgb(.88, .93, .84), plain: rgb(.96, .98, .94), stripe: rgb(.93, .96, .90), total: rgb(.88, .93, .84) },
    { labels: rgb(.87, .92, .95), plain: rgb(.95, .97, .99), stripe: rgb(.92, .95, .97), total: rgb(.87, .92, .95) },
  ];
  const styles = {
    title: { font: bold, color: court, size: 25, leading: 31 },
    lead: { font: bold, color: court, size: 19, leading: 24 },
    heading: { font: bold, color: court, size: 14, leading: 19 },
    subheading: { font: bold, color: ink, size: 10.5, leading: 15 },
    body: { font: regular, color: ink, size: 10, leading: 15 },
    caption: { font: regular, color: muted, size: 9, leading: 13 },
    tableHeader: { font: bold, color: white, size: 9, leading: 13 },
    tableBody: { font: regular, color: ink, size: 9, leading: 13 },
    tableTotal: { font: bold, color: ink, size: 9, leading: 13 },
    pointResult: { font: bold, color: ink, size: 16, leading: 19 },
    positive: { font: bold, color: green, size: 9, leading: 13 },
    negative: { font: bold, color: rgb(.58, .21, .16), size: 9, leading: 13 },
    rally: { font: bold, color: blue, size: 9, leading: 13 },
  };
  const width = 595.28, height = 841.89, left = 44, contentWidth = width - left * 2;
  const top = height - 72, bottom = 52;
  let page: PDFPage, y = 0;

  function rule(target: PDFPage, at: number) {
    target.drawLine({ start: { x: left, y: at }, end: { x: width - left, y: at }, thickness: .6, color: line });
  }
  function newPage() {
    page = doc.addPage([width, height]);
    const headerCenter = height - 39;
    page.drawImage(mark, { x: left, y: headerCenter - markSize.height / 2, ...markSize });
    page.drawImage(wordmark, { x: left + markSize.width + 4, y: headerCenter - wordmarkSize.height / 2, ...wordmarkSize });
    page.drawText(kind, { x: width - left - bold.widthOfTextAtSize(kind, 8), y: headerCenter - 3, size: 8, font: bold, color: muted });
    rule(page, height - 57);
    y = top;
  }
  function ensure(space: number) {
    if (space <= top - bottom && y - space < bottom) newPage();
  }
  function layout([value, role, gap = 0]: TextBlock, maxWidth = contentWidth) {
    const text = value.replace(/[\u2010-\u2015\u2212]/g, '-').replace(/\t/g, ' ').replace(/\r/g, '');
    const characters = [...text].filter(c => c !== '\n').map(c => c.codePointAt(0)!);
    if (characters.some(c => !regularCharacters.has(c))) {
      throw new Error('This report contains a character the bundled font cannot display. A records backup preserves the original text.');
    }
    const { font: preferredFont, color, size, leading } = styles[role];
    const font = preferredFont === bold && characters.some(c => !boldCharacters.has(c)) ? regular : preferredFont;
    const lines: string[] = [];
    for (const paragraph of text.split('\n')) {
      let current = '';
      for (const word of paragraph.split(/\s+/).filter(Boolean)) {
        if (font.widthOfTextAtSize(word, size) > maxWidth) {
          if (current) { lines.push(current); current = ''; }
          for (const c of word) {
            if (font.widthOfTextAtSize(current + c, size) > maxWidth) { lines.push(current); current = c; }
            else current += c;
          }
        } else if (!current || font.widthOfTextAtSize(current + ' ' + word, size) <= maxWidth) {
          current += (current ? ' ' : '') + word;
        } else { lines.push(current); current = word; }
      }
      lines.push(current);
    }
    return { lines, font, color, size, leading, gap, height: lines.length * leading + gap };
  }
  function draw(block: ReturnType<typeof layout>, x = left) {
    const { lines, font, color, size, leading, gap } = block;
    for (const text of lines) {
      ensure(leading);
      if (text) page.drawText(text, { x, y: y - size, font, size, color });
      y -= leading;
    }
    y -= gap;
  }
  function group(parts: readonly TextBlock[]) {
    const blocks = parts.map(part => layout(part));
    ensure(blocks.reduce((space, block) => space + block.height, 0));
    blocks.forEach(block => draw(block));
  }
  function layoutResult(parts: readonly ResultPart[], maxWidth: number) {
    const { font, size, color, leading } = styles.lead;
    const smallSize = 12;
    const gap = 12;
    let line = 0, offset = 0;
    const cells = parts.map(({ score, setTieBreak }) => {
      const text = score.replace(/–/g, '-');
      const mainWidth = font.widthOfTextAtSize(text, size);
      const cellWidth = mainWidth + font.widthOfTextAtSize(setTieBreak, smallSize);
      if (offset && offset + cellWidth > maxWidth) { line++; offset = 0; }
      const cell = { text, setTieBreak, mainWidth, line, offset };
      offset += cellWidth + gap;
      return cell;
    });
    return {
      height: (line + 1) * leading + 3,
      draw(x: number) {
        let currentLine = -1;
        for (const cell of cells) {
          if (cell.line !== currentLine) {
            if (currentLine >= 0) y -= leading;
            ensure(leading);
            currentLine = cell.line;
          }
          const left = x + cell.offset;
          const baseline = y - size;
          page.drawText(cell.text, { x: left, y: baseline, font, size, color });
          if (cell.setTieBreak) page.drawText(cell.setTieBreak, { x: left + cell.mainWidth, y: baseline, font, size: smallSize, color });
        }
        y -= leading + 3;
      },
    };
  }
  function summary(lead: string | readonly ResultPart[], details: readonly string[]) {
    const inset = 13;
    const maxWidth = contentWidth - inset * 2;
    const plainLead = typeof lead === 'string' ? layout([lead, 'lead', 3], maxWidth) : null;
    const resultLead = typeof lead === 'string' ? null : layoutResult(lead, maxWidth);
    const blocks = details.map(detail => layout([detail, 'caption'], maxWidth));
    const panelHeight = blocks.reduce((space, block) => space + block.height, 22 + (plainLead?.height ?? resultLead?.height ?? 0));
    const drawLead = (x: number) => plainLead ? draw(plainLead, x) : resultLead?.draw(x);
    if (panelHeight > top - bottom) {
      drawLead(left);
      blocks.forEach(block => draw(block));
      return;
    }
    ensure(panelHeight);
    page.drawRectangle({ x: left, y: y - panelHeight, width: contentWidth, height: panelHeight, color: soft });
    page.drawRectangle({ x: left, y: y - panelHeight, width: 2, height: panelHeight, color: court });
    y -= 11;
    drawLead(left + inset);
    blocks.forEach(block => draw(block, left + inset));
    y -= 27;
  }
  function tableRow(cells: readonly (number | string)[], widths: readonly number[], tone: RowTone, padding = 10) {
    const role = tone === 'header' ? 'tableHeader' : tone === 'total' || tone === 'labels' ? 'tableTotal' : 'tableBody';
    const blocks = cells.map((cell, i) => layout([String(cell), role], widths[i]! - 2 * padding));
    const height = Math.max(...blocks.map(block => block.height)) + 5;
    return { blocks, widths, tone, height, padding };
  }
  function drawTableRow({ blocks, widths, tone, height, padding }: ReturnType<typeof tableRow>, players?: readonly (number | null)[], leftAligned: readonly number[] = [0]) {
    const fill = { header: court, labels: soft, plain: white, stripe, total: soft }[tone];
    let x = left;
    for (const [index, block] of blocks.entries()) {
      const { lines, font, size, color, leading } = block;
      const cellWidth = widths[index]!;
      const player = players?.[index];
      const tint = tone !== 'header' && player != null ? playerFills[player]?.[tone] : undefined;
      page.drawRectangle({ x, y: y - height, width: cellWidth, height, color: tint ?? fill });
      if (players && index > 0) {
        const groupBoundary = player !== players[index - 1];
        page.drawLine({ start: { x, y }, end: { x, y: y - height }, thickness: groupBoundary ? .8 : .4, color: line });
      }
      let baseline = y - (height - block.height) / 2 - size;
      for (const text of lines) {
        if (text) page.drawText(text, { x: leftAligned.includes(index) ? x + padding : x + (cellWidth - font.widthOfTextAtSize(text, size)) / 2, y: baseline, font, size, color });
        baseline -= leading;
      }
      x += cellWidth;
    }
    y -= height;
    rule(page, y);
  }
  function eventResults(results: PlayerPerformanceReport['results']) {
    const widths = [122, contentWidth - 122 - 135 - 80 - 48, 135, 80, 48];
    const header = tableRow(['Date / round', 'Opponent', 'Score', 'Result', 'Points'], widths, 'header', 6);
    for (const [i, result] of results.entries()) {
      const row = tableRow([[result.date, result.round].filter(Boolean).join(' · '), result.opponent,
        result.score, result.outcome, result.points], widths, i % 2 ? 'stripe' : 'plain', 6);
      if (i === 0 || y - row.height < bottom) {
        const title = layout([i ? 'Match results (continued)' : 'Match results', 'heading', 5]);
        ensure(title.height + header.height + row.height);
        draw(title);
        drawTableRow(header, undefined, [0, 1]);
      }
      drawTableRow(row, undefined, [0, 1]);
    }
    y -= 13;
  }
  function comparisonTable(heading: string, firstColumn: string, names: readonly [string, string], rows: readonly (readonly (string | number)[])[], detail?: string) {
    const caption = detail ? layout([detail, 'caption', 5]) : null;
    const title = layout([heading, 'heading', 5]);
    const widths = [150, (contentWidth - 150) / 2, (contentWidth - 150) / 2];
    const table = [tableRow([firstColumn, ...names], widths, 'header'),
      ...rows.map((row, index) => tableRow(row, widths, index % 2 ? 'stripe' : 'plain'))];
    ensure(title.height + (caption?.height ?? 0) + table.reduce((sum, row) => sum + row.height, 0));
    draw(title);
    if (caption) draw(caption);
    const playerColumns = [null, 0, 1];
    table.forEach(row => drawTableRow(row, playerColumns));
    y -= 13;
  }
  function groupedTable(heading: string, firstColumn: string, names: readonly string[], columns: readonly string[],
    rows: readonly (readonly (string | number)[])[], options: { bands?: readonly string[]; detail?: string; footerRows?: number; footnote?: string; labelWidth?: number } = {}) {
    const title = layout([heading, 'heading', 5]);
    const caption = options.detail ? layout([options.detail, 'caption', 7]) : null;
    const footnote = options.footnote ? layout([options.footnote, 'caption', 0]) : null;
    // Leave room for complete words in the expanded error-type headings.
    const dense = names.length === 1 && columns.length >= 7;
    const labelWidth = options.labelWidth ?? (dense ? 82 : 113);
    const playerWidth = (contentWidth - labelWidth) / names.length;
    const numberWidth = playerWidth / columns.length;
    const widths = [labelWidth, ...names.flatMap(() => columns.map(() => numberWidth))];
    const players = [null, ...names.flatMap((_, index) => columns.map(() => index))];
    const header = tableRow([firstColumn, ...names], [labelWidth, ...names.map(() => playerWidth)], 'header');
    const labels = tableRow(['', ...names.flatMap(() => columns)], widths, 'labels', dense ? 2 : 6);
    const bands = options.bands ?? [];
    const bandRow = bands.length ? tableRow(['', ...names.flatMap(() => bands)],
      [labelWidth, ...names.flatMap(() => bands.map(() => playerWidth / bands.length))], 'labels', 6) : null;
    const body = rows.map((row, index) => tableRow(row, widths,
      index >= rows.length - (options.footerRows ?? 0) ? 'total' : index % 2 ? 'stripe' : 'plain', 6));
    const tableHeight = [header, labels, ...body].reduce((sum, row) => sum + row.height, bandRow?.height ?? 0);
    ensure(title.height + (caption?.height ?? 0) + tableHeight + (footnote ? 5 + footnote.height : 0));
    draw(title);
    if (caption) draw(caption);
    drawTableRow(header, [null, ...names.map((_, index) => index)]);
    if (bandRow) drawTableRow(bandRow, [null, ...names.flatMap((_, index) => bands.map(() => index))]);
    drawTableRow(labels, players);
    body.forEach(row => drawTableRow(row, players));
    if (footnote) {
      y -= 5;
      draw(footnote);
    }
    y -= 13;
  }
  function statsTable(title: string, names: readonly [string, string], summary: ReturnType<typeof summarisePoints>, stage?: string) {
    const { players: stats } = summary;
    const rows = [...countRows(stats, 'Not recorded'), ...formattedRates(stats, 'Not recorded')];
    comparisonTable(title, 'Metric', names, rows.map(row => [row.label, ...row.values]));
    if (summary.coverage.points) group([[coverageLabel(summary), 'caption', 8]]);
    const serves = servePointTable(names[0], stats);
    if (serves) {
      comparisonTable(stage ? `${serves.title} · ${stage}` : serves.title, 'Serve', serves.columns,
        serves.rows.map(row => [row.label, ...row.values]), serves.detail);
    }
  }
  function returns(names: readonly [string, string], players: readonly [PlayerStats, PlayerStats], stage?: string) {
    if (!players.some(p => p.returnsObserved)) return;
    const reports = players.map(returnReport);
    const filters = returnFilters.filter(({ value }) => reports.some(r => r[value].total.attempts));
    const suffix = stage ? ' · ' + stage : '';
    const serveLabels = { all: 'All', first: '1st', second: '2nd' };
    const rows = returnRows(reports.flatMap(r => filters.map(f => r[f.value].total)));
    groupedTable('Returns' + suffix, 'Receiver', names, filters.map(f => serveLabels[f.value] + (f.value === 'all' ? ' serves' : ' serve')),
      rows.map(row => [row.label, ...row.values]), {
        labelWidth: 115, detail: returnExplanation, footnote: returnCoverage(reports, names, 'all'),
      });

    // Keep each receiver's strokes on one page, with the serve splits directly
    // below the totals so the reader can compare the same side across serves.
    for (const [side, report] of reports.entries()) {
      if (!report.all.total.attempts) continue;
      const heading = layout([names[side] + ' returning by stroke' + suffix, 'heading', 5]);
      const widths = [88, 60, 55, 25, 32, 29, 23, 22, 65, 44];
      widths.push(contentWidth - widths.reduce((a, b) => a + b));
      const header = tableRow(['Serve · Stroke', 'Attempts', 'In', 'W', 'Miss', 'UFE', 'FE', '?', 'Points won', 'Rallies', 'Rallies won'], widths, 'header', 2);
      const tints = widths.map(() => side);
      const body = filters.flatMap(({ value }) => {
        const group = report[value];
        const serve = serveLabels[value];
        return strokeColumns(group).filter(s => s.figures.attempts).map(({ name, figures: f }, i) =>
          tableRow([serve + ' · ' + name, returnRate(f.attempts, group.total.attempts), returnRate(f.returned, f.attempts),
            f.winners, f.missed, f.unforced, f.forced, f.unclassified, returnRate(f.won, f.attempts),
            f.rallies, returnRate(f.ralliesWon, f.rallies)], widths, value === 'all' ? 'total' : i % 2 ? 'stripe' : 'plain', 2));
      });
      const key = layout(['W = return winners · UFE = unforced errors · FE = forced errors · ? = unclassified misses', 'caption', 1]);
      const note = layout([strokeExplanation, 'caption', 0]);
      ensure(heading.height + header.height + body.reduce((h, r) => h + r.height, 0) + 5 + key.height + note.height);
      draw(heading);
      drawTableRow(header, tints);
      body.forEach(row => drawTableRow(row, tints));
      y -= 5;
      draw(key);
      draw(note);
      y -= 13;
    }
  }
  function strokeTable(names: readonly [string, string], stats: readonly [PlayerStats, PlayerStats], title = 'Shot breakdown') {
    const rows = strokeRows(stats).map(row => [row.label, ...row.values.flatMap(strokeValues)]);
    const labels = strokeMetrics.map(metric => metric.fullLabel.replace(' ', '\n'));
    groupedTable(title, 'Stroke', names, labels, rows, { footerRows: 1 });
  }
  function pointDetails(name: string, stats: PointDetailStats, section?: 'serve' | 'other', stage?: string) {
    for (const table of pointDetailTables(stats, section)) {
      const heading = stage ? `${table.title} · ${stage}` : table.title;
      groupedTable(heading, table.label, [name], table.columns, table.rows, table);
    }
  }
  function pressurePoints(names: readonly string[], stats: readonly PlayerStats[]) {
    const data = pressurePointGroups(stats);
    if (!data.length) return;
    const rows = data.map(({ label, values }) => [
      label, ...values.flatMap(({ chances, faced }) => [chances.won, chances.lost, faced.won, faced.lost]),
    ]);
    groupedTable('Pressure points', 'Point type', names, ['Won', 'Lost', 'Saved', 'Lost'], rows,
      { bands: ['Own chances', 'Faced'], detail: pressurePointExplanation });
  }
  function behaviour(summary: ReturnType<typeof behaviourSummary>, names: readonly [string, string], stage = 'Match') {
    if (summary.incidents.length) {
      const total = summary.incidents.reduce((sum, row) => sum + row.values[0] + row.values[1], 0);
      comparisonTable(`Individual incidents · ${stage}`, 'Observation', names,
        summary.incidents.map(({ key, values }) => [incidents[key].title, ...values]),
        `${total} ${total === 1 ? 'incident' : 'incidents'} recorded. A point may have several incidents.`);
    }
    if (!summary.ranges.length) return;
    const rows = ongoingKeys.flatMap(key => {
      const entries = summary.players.map(player => player.rows.find(row => row.key === key));
      if (!entries.some(Boolean)) return [];
      return [[ongoing[key].title, ...entries.flatMap(row => [row?.occurrences ?? 0, row?.covered ?? 0])]];
    });
    groupedTable(`Ongoing behaviour · ${stage}`, 'Observation', names, ['Periods', 'Points'], rows, {
      labelWidth: 150,
      detail: `${summary.ranges.length} ${summary.ranges.length === 1 ? 'period' : 'periods'} recorded. ` +
        (stage === 'Match' ? 'Periods spanning sets count once. Different behaviours can overlap.'
          : 'Only points in this part of the match count. A period may span more than one set.'),
    });
  }
  function notesSummary(summary: ReturnType<typeof pointNoteSummary>) {
    for (const [index, section] of summary.entries()) {
      const blocks: TextBlock[] = index === 0
        ? [['Point notes summary', 'heading', 4], ['Counts are based on recorded observations.', 'caption', 10]]
        : [];
      blocks.push([section.title, 'subheading', 3], ...section.lines.map((text): TextBlock => [text, 'body', 2]));
      group(blocks);
      y -= 8;
    }
  }
  function behaviourAppendix(name: string, { coverage, tables, insights }: BehaviourAnalysis) {
    if (!tables.length && !insights.length) return;
    const intro: TextBlock[] = [
      [(tables.length ? 'Behaviour analysis' : 'Behaviour insights') + ' · ' + name, 'lead', 5],
      [coverage, 'caption', 3], [behaviourCaution, 'caption', 10],
    ];
    if (insights.length) {
      if (tables.length) intro.push(['Behaviour insights', 'heading', 5]);
      for (const finding of insights) {
        intro.push([finding.title, 'subheading', 2], [finding.text, 'body', 2], [finding.evidence, 'caption', 9]);
      }
      group(intro);
      intro.length = 0;
    }
    // Keep each comparison on one page. Both columns describe the same
    // player, so reserve the opponent's blue for the match statistics.
    for (const { title, detail, columns, rows } of tables) {
      const incidents = !!rows[0]?.three;
      const labelWidth = incidents ? 161 : 207;
      const half = (contentWidth - labelWidth) / 2;
      const widths = incidents ? [labelWidth, half / 2, half / 2, half / 2, half / 2] : [labelWidth, half, half];
      const header = tableRow([incidents ? 'Incident (count)' : 'Metric', ...columns], [labelWidth, half, half], 'header', 6);
      const body = rows.map(({ label, samples: [a, b], three }, i) => tableRow([
        label, ...(three ? [a, three[0], b, three[1]] : [a, b]).map(behaviourRate),
      ], widths, i % 2 ? 'stripe' : 'plain', 5));
      if (incidents) body.unshift(tableRow(['', 'Next point', 'Next 3', 'Next point', 'Next 3'], widths, 'labels', 5));
      const heading = [...intro, [title, 'heading', 3] as const, [detail, 'caption', 6] as const].map(block => layout(block));
      intro.length = 0;
      ensure([...heading, header, ...body].reduce((sum, part) => sum + part.height, 0));
      heading.forEach(block => draw(block));
      drawTableRow(header, [null, 0, null]);
      body.forEach(row => drawTableRow(row, incidents ? [null, 0, 0, null, null] : [null, 0, null]));
      y -= 14;
    }
  }
  function matchInsights(comparison: MatchComparison | null, cards: Insight[], player: string) {
    if (!comparison && !cards.length) return;
    // A comparison starts a dedicated closing page. A short list alone can
    // fit below the last table, so keep the first finding with its heading.
    if (comparison) newPage();
    const intro: TextBlock[] = [['Match insights', 'lead', 9]];
    if (comparison) {
      group([...intro, [comparison.summary, 'body', 12]]);
      for (const battle of comparison.battles) {
        comparisonTable(battle.title, 'Metric', comparison.names,
          battle.rows.map(row => [row.label, ...row.values]), battle.verdict + ' ' + battle.note);
      }
      if (comparison.returnInsights.length) {
        group([['Return insights', 'heading', 5], ...comparison.returnInsights.map((text): TextBlock => [text, 'body', 8])]);
      }
      if (comparison.rows.length > 1) {
        comparisonTable('Other differences', 'Metric', comparison.names,
          comparison.rows.map(row => [row.label, ...row.values]), comparison.explanation);
      }
      intro.length = 0;
    }
    if (!cards.length) return;
    intro.push([`Recorded highlights · ${player}`, 'heading', 4],
      [`This match only. Each figure uses at least ${reportSample} observations with at least ${limits.coverage}% coverage.`, 'caption', 10]);
    const findings = cards.map(({ title, observation, recent, comparison: other }) => {
      const blocks: TextBlock[] = [[title, 'subheading', 1], [observation, 'body', other ? 1 : 9]];
      // Single rates already include their counts in the observation.
      if (other) blocks.push([
        `${recent.label} ${recent.count}/${recent.total} · ${other.label} ${other.count}/${other.total}`, 'caption', 9,
      ]);
      return blocks;
    });
    findings[0]!.unshift(...intro);
    // Keep the last two together so a longer report never ends with a lone finding.
    const tail = findings.splice(-2);
    findings.forEach(group);
    group(tail.flat());
  }
  function matchNotes(notes: string) {
    const title = layout(['Match notes', 'heading', 5]);
    const body = layout([notes, 'body', 14]);
    ensure(title.height + body.leading);
    draw(title);
    draw(body);
  }
  function momentum(chart: MomentumPlot) {
    ensure(chart.height);
    chart.draw(page, left, y, contentWidth, regular, bold);
    y -= chart.height;
  }
  function pointTable(stage: PointByPointStage, intro: readonly TextBlock[], chart?: MomentumPlot) {
    const numberWidth = 44, scoreWidth = 96, resultWidth = 46, inset = 8, verticalPadding = 5;
    const columns = [left, left + numberWidth, left + numberWidth + scoreWidth, left + numberWidth + scoreWidth + resultWidth];
    const descriptionX = columns[3]!;
    const detailsWidth = contentWidth - numberWidth - scoreWidth - resultWidth;
    const header = tableRow(['No.', 'Score', 'W/L', `Point description · ${stage.title}`],
      [numberWidth, scoreWidth, resultWidth, detailsWidth], 'header', inset);
    const headerHeight = stage.points.length ? header.height : 0;
    const drawHeader = () => {
      if (headerHeight) drawTableRow(header, [null, null, null, null], [3]);
    };
    const introduction = intro.map(part => layout(part));
    // Reserve the plot, table header and first row together before breaking the page.
    const introHeight = introduction.reduce((sum, block) => sum + block.height, chart?.height ?? 0);
    const continuedLabel = layout(['Continued', 'caption']);

    function pointContent(point: PointByPointEntry) {
      const won = point.winnerSide === 0;
      const color = won ? green : blue;
      const cells = [
        layout([String(point.number), 'tableTotal'], numberWidth - 2 * inset),
        layout([point.scoreBefore, 'tableTotal'], scoreWidth - 2 * inset),
        layout([won ? 'W' : 'L', 'pointResult'], resultWidth - 2 * inset),
      ].map(cell => ({ ...cell, color }));
      const details: TextBlock[] = [
        [`${point.ending} · ${point.serve}`, 'tableBody'],
      ];
      if (point.pressure.length) details.push([point.pressure.join(' · '), 'tableTotal']);
      for (const tone of ['rally', 'positive', 'negative', 'neutral'] as const) {
        const labels = point.labels.filter(label => label.tone === tone).map(label => label.text);
        if (labels.length) details.push([labels.join('  ·  '), tone === 'neutral' ? 'caption' : tone]);
      }
      if (point.notes) details.push([point.notes, 'body']);
      return { cells, details };
    }

    for (const [index, row] of stage.rows.entries()) {
      const adjustment = 'reason' in row;
      const { cells, details } = adjustment ? {
        cells: [],
        details: [
          ['from' in row ? `Server change · ${row.from} → ${row.to} · ${row.score}`
            : `Score adjustment · Before ${row.scoreBefore} → After ${row.scoreAfter}`, 'tableTotal'],
          [`Reason · ${row.reason}`, 'tableBody'],
        ] as TextBlock[],
      } : pointContent(row);
      const textX = (adjustment ? left : descriptionX) + inset;
      const summaryHeight = Math.max(0, ...cells.map(cell => cell.height));
      const blocks = details.map(detail => layout(detail, (adjustment ? contentWidth : detailsWidth) - 2 * inset));
      const detailsHeight = blocks.reduce((sum, block) => sum + block.height, 0);
      const detailLines = blocks.flatMap(block => block.lines.map(text => ({ ...block, lines: [text], gap: 0, height: block.leading })));
      const rowHeight = Math.max(summaryHeight, detailsHeight) + 2 * verticalPadding;
      const headingHeight = index === 0 ? introHeight : 0;
      const roomOnFreshPage = top - bottom - headerHeight - headingHeight;
      const openingLinesHeight = detailLines.slice(0, 3).reduce((sum, block) => sum + block.height, 0);
      const minimumHeight = Math.max(summaryHeight, openingLinesHeight) + 2 * verticalPadding;
      const requiredHeight = rowHeight <= roomOnFreshPage ? rowHeight : minimumHeight;
      let needsHeader = index === 0;
      if (y - bottom - headingHeight - (needsHeader ? headerHeight : 0) < requiredHeight) {
        newPage();
        needsHeader = true;
      }
      if (index === 0) {
        introduction.forEach(block => draw(block));
        if (chart) momentum(chart);
      }
      if (needsHeader) drawHeader();

      // Keep normal rows together and carry long notes onto the next page.
      let start = 0;
      while (start < detailLines.length) {
        const room = y - bottom - 2 * verticalPadding;
        let end = start;
        let textHeight = start > 0 ? continuedLabel.height : 0;
        while (end < detailLines.length) {
          const nextLine = detailLines[end]!;
          if (textHeight + nextLine.leading > room) break;
          textHeight += nextLine.leading;
          end++;
        }
        const rowTop = y;
        const segmentHeight = Math.max(summaryHeight, textHeight) + 2 * verticalPadding;
        const rowBottom = rowTop - segmentHeight;
        const contentTop = rowTop - verticalPadding;
        if (adjustment) {
          page.drawRectangle({ x: left, y: rowBottom, width: contentWidth, height: segmentHeight, color: soft });
          page.drawRectangle({ x: left, y: rowBottom, width: 2, height: segmentHeight, color: court });
        } else {
          for (const divider of columns.slice(1)) {
            page.drawLine({ start: { x: divider, y: rowTop }, end: { x: divider, y: rowBottom }, thickness: .6, color: line });
          }
        }
        for (const [column, cell] of cells.entries()) {
          const width = Math.max(...cell.lines.map(text => cell.font.widthOfTextAtSize(text, cell.size)));
          y = contentTop - (summaryHeight - cell.height) / 2;
          draw(cell, (columns[column]! + columns[column + 1]! - width) / 2);
        }
        y = contentTop - Math.max(0, (summaryHeight - textHeight) / 2);
        if (start > 0) draw(continuedLabel, textX);
        detailLines.slice(start, end).forEach(block => draw(block, textX));
        y = rowBottom;
        rule(page, y);
        start = end;
        if (start < detailLines.length) {
          newPage();
          drawHeader();
        }
      }
    }
    y -= 10;
  }

  doc.setTitle(title);
  doc.setCreator('tennis-notebook');
  doc.setProducer('tennis-notebook');
  newPage();
  render({ group, summary, behaviourAppendix, eventResults, statsTable, returns, strokeTable, pointDetails, pressurePoints, matchNotes, matchInsights, notesSummary, behaviour, momentum, pointTable });
  for (const [index, item] of doc.getPages().entries()) {
    const number = `Page ${index + 1} of ${doc.getPageCount()}`;
    rule(item, 39);
    item.drawText(number, { x: width - left - regular.widthOfTextAtSize(number, 8), y: 24, size: 8, font: regular, color: muted });
  }
  return doc.save();
}

function overviewStats(writer: ReportWriter, title: string, names: readonly [string, string], stats: ReturnType<typeof summarisePoints>) {
  const { group, statsTable, strokeTable, pointDetails, pressurePoints } = writer;
  statsTable(title, names, stats);
  pointDetails(names[0], stats.details, 'serve');
  writer.returns(names, stats.players);
  if (stats.coverage.endings > 0) strokeTable(names, stats.players);
  if (stats.coverage.endings) group([['Aces count as serve winners. Double faults count as unforced serve errors.', 'caption', 8]]);
  pressurePoints(names, stats.players);
  pointDetails(names[0], stats.details, 'other');
}

export async function createMatchPDF(record: MatchRecord, assets: ReportAssets, variant: MatchPDFVariant = 'combined',
  { includeObservations = false, includeInsights = false, includeMomentum = true, ...options }: Partial<MatchPDFExtras> = {},
): Promise<Uint8Array> {
  const option = availableMatchPDFs(record.format).find(item => item.variant === variant);
  if (!option) throw new Error('This PDF is unavailable for the selected match format.');
  const title = `${record.players[0].name} vs ${record.players[1].name}`;
  return createReportPDF(title, option.title.toUpperCase(), assets, writer => {
    const { group, summary, statsTable, strokeTable, pointDetails, matchNotes, notesSummary, pointTable } = writer;
    const projection = replayMatchForReport(record);
    const { score, stats, points, timing } = projection;
    const names = [record.players[0].name, record.players[1].name] as const;
    const metadata = [record.date, record.group, record.round, record.venue, record.surface, record.courtSetting, record.conditions].filter(Boolean).join(' · ');
    group([[title, 'title', 5], [metadata, 'body', 14]]);
    const status = score.winner !== null ? `${record.players[score.winner].name} wins${score.status === 'retired' ? ' by retirement' : ''}` : score.status === 'abandoned' ? 'Abandoned without a winner' : score.status === 'suspended' ? 'Match paused' : 'In progress';
    const times = timingLabels(timing);
    summary(resultParts(score), [`${status} · ${record.format.name}`, ...(times.length ? [times.join(' · ')] : [])]);
    if (projection.adjustments.length) group([[adjustmentSummary(projection), 'caption', 10]]);
    const notes = record.matchNotes?.trim();
    if (includeObservations && notes) matchNotes(notes);
    const stages = variant === 'summary' && !includeMomentum ? [] : buildPointByPoint(projection, names, includeObservations);
    const charts = includeMomentum ? pdfMomentum(stages, names, variant === 'combined' && record.format.stages.length > 1,
      includeObservations ? projection : undefined) : null;
    if (charts) writer.momentum(charts.overview);
    if (variant !== 'point-by-point') {
      overviewStats(writer, 'Match stats', names, stats);
      if (includeObservations) {
        writer.behaviour(behaviourSummary(projection, null), names);
        if (variant === 'combined') notesSummary(pointNoteSummary(points, names, false));
      }
    }

    const showPoints = variant === 'point-by-point' || variant === 'combined';
    // A single set has the same figures as the match summary already in the combined report.
    const showSetStats = variant === 'match-and-sets' || (variant === 'combined' && record.format.stages.length > 1);
    const logIntro: TextBlock[] = [
      ['Point by point', 'heading', 4],
      [`Scores are shown before each point, with ${names[0]} first. Green W and blue L show whether ${names[0]} won or lost the point.`, 'caption', 8],
    ];
    if (showPoints && !stages.length) group([...logIntro, ['No points recorded yet.', 'body']]);
    for (const [index, stage] of stages.entries()) {
      const count = stage.points.length === 1 ? '1 recorded point' : `${stage.points.length} recorded points`;
      const status = stage.status === 'completed' ? '' : stage.status === 'in-progress' ? 'In progress' : stage.status === 'paused' ? 'Paused' : 'Unfinished';
      const chart = charts?.sets.get(index);
      if (showPoints) {
        const intro = index === 0 ? [...logIntro] : [];
        if (!chart) intro.push([stage.title, 'heading', 4], [status ? `${count} · ${status}` : count, 'caption', 7]);
        else if (status) intro.push([status, 'caption', 4]);
        pointTable(stage, intro, chart);
      }
      if (showSetStats && stage.points.length) {
        const heading = [`${stage.title} stats`, stage.score + stage.setTieBreak, status].filter(Boolean).join(' · ');
        statsTable(heading, names, stage.stats, stage.title);
        pointDetails(names[0], stage.stats.details, 'serve', stage.title);
        writer.returns(names, stage.stats.players, stage.title);
        if (stage.stats.coverage.endings > 0) {
          strokeTable(names, stage.stats.players, `${stage.title} shot breakdown`);
        }
        pointDetails(names[0], stage.stats.details, 'other', stage.title);
        if (includeObservations) writer.behaviour(behaviourSummary(projection, index), names, stage.title);
      }
    }
    if (options.includeBehaviourAnalysis || options.includeBehaviourInsights) {
      const { behaviour } = selectedBehaviour(matchBehaviourAnalysis(projection), options);
      if (behaviour) writer.behaviourAppendix(names[0], behaviour);
    }
    if (includeInsights) {
      writer.matchInsights(matchComparison(projection, names), reportInsights({ kind: 'match', match: record, stages: [] }), names[0]);
    }
  });
}

export function createPlayerPerformancePDF(report: PlayerPerformanceReport, assets: ReportAssets): Promise<Uint8Array> {
  const kind = report.eventName ? 'Event report' : 'Player performance';
  const title = [kind, report.name, report.eventName].filter(Boolean).join(' · ');
  return createReportPDF(title, kind.toUpperCase(), assets, writer => {
    const { group, summary, eventResults, notesSummary } = writer;
    group([[report.name, 'title', 5], [report.scope, 'body', 14]]);
    const [volume, result] = performanceCountLabels(report);
    summary(volume, [result]);
    if (report.results.length) eventResults(report.results);
    const notice = performanceNotice(report);
    if (notice) group([[notice, 'caption', 10]]);
    overviewStats(writer, report.eventName ? 'Event totals' : 'Player totals', report.names, report.stats);
    notesSummary(report.noteSummary);
    if (report.behaviour) writer.behaviourAppendix(report.name, report.behaviour);
  });
}
