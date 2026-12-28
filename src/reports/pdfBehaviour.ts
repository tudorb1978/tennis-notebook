import { rgb, type PDFFont } from 'pdf-lib';
import type { MatchProjection } from '../domain/history.ts';
import { ongoing } from '../domain/observations.ts';
import { behaviourTimeline } from './behaviourTimeline.ts';
import type { MomentumPoint } from './momentumChart.ts';
import { chartLabel, pointTicks, type MomentumPlot } from './pdfChart.ts';

const tones = {
  positive: { color: rgb(.08, .48, .33), label: 'Positive', offset: 6 },
  neutral: { color: rgb(.25, .44, .65), label: 'Other', offset: 0 },
  negative: { color: rgb(.75, .33, .09), label: 'Negative', offset: -6 },
};
const muted = rgb(.29, .38, .33);
const ink = rgb(.08, .22, .17);
const track = rgb(.92, .94, .93);
const divider = rgb(.48, .56, .53);
const heading = 18, incidentHeight = 21, bandHeight = 12.5;

// Put both players on the same point axis. Clip the bands to the current
// set with the same logic as the interactive timeline, even across a tie-break.
export function pdfBehaviour(projection: MatchProjection, timeline: MomentumPoint[],
  stage: number | null, names: readonly [string, string]): (MomentumPlot & { gutter: number }) | null {
  const rows = ([0, 1] as const).map(side => ({
    side, chart: behaviourTimeline(projection, timeline, stage, side),
  })).filter(row => row.chart.stops.length);
  if (!rows.length) return null;
  const gutter = 114;
  const hasDots = rows.some(row => row.chart.markers.length);
  const hasBands = rows.some(row => row.chart.tracks.length);
  const height = rows.reduce((sum, { chart }) => sum + heading +
    (chart.markers.length ? incidentHeight : 0) + chart.tracks.length * bandHeight, 43);
  return {
    gutter, height,
    draw(page, left, top, width, regular, bold) {
      const origin = left + gutter;
      const plotWidth = width - gutter;
      const text = (value: string, x: number, y: number, font: PDFFont, size = 8, color = muted) =>
        page.drawText(value, { x, y, size, font, color });
      text('Behaviour timeline', left, top - 11, bold, 11, ink);
      let legendX = left + width - 173;
      for (const tone of Object.values(tones)) {
        page.drawCircle({ x: legendX, y: top - 8, size: 2.5, color: tone.color });
        text(tone.label, legendX + 6, top - 11, regular);
        legendX += 62;
      }
      let y = top - 17;
      for (const { chart, side } of rows) {
        const { first, data, markers, tracks, sections } = chart;
        const step = plotWidth / data.length;
        const x = (n: number) => origin + (n - first) * step;
        const player = side === 0 ? rgb(.09, .40, .29) : rgb(.17, .34, .59);
        const tint = side === 0 ? rgb(.91, .95, .88) : rgb(.89, .93, .97);
        page.drawRectangle({ x: left, y: y - 15, width, height: 14, color: tint });
        text(chartLabel(names[side], bold, gutter - 22), left + 6, y - 11, bold, 9, player);
        // Repeat the scale on each strip so both players can be read independently.
        for (const { value, offset } of pointTicks(data, step)) {
          const half = regular.widthOfTextAtSize(value, 8) / 2;
          const center = Math.min(left + width - half - 2, origin + offset);
          text(value, center - half, y - 11, regular);
        }
        y -= heading;
        const start = y;
        if (markers.length) {
          const middle = y - incidentHeight / 2;
          text('Incidents', left + 5, middle - 3, regular);
          page.drawRectangle({ x: origin, y: y - incidentHeight + 1, width: plotWidth, height: incidentHeight - 2,
            color: rgb(.97, .98, .97) });
          for (const marker of markers) {
            for (const tone of marker.tones) {
              page.drawCircle({ x: x(marker.entry.point.number + .5), y: middle + tones[tone].offset,
                size: Math.min(2.6, Math.max(1.5, step * .51)), color: tones[tone].color });
            }
          }
          y -= incidentHeight;
        }
        for (const { key, bands } of tracks) {
          const { title, tone } = ongoing[key];
          text(title, left + 5, y - 10, regular);
          page.drawRectangle({ x: origin, y: y - 10, width: plotWidth, height: 6, color: track });
          for (const { from, to } of bands) {
            const span = (to - from + 1) * step;
            const gap = Math.min(.5, span * .08);
            page.drawRectangle({ x: x(from) + gap, y: y - 10, width: span - 2 * gap, height: 6, color: tones[tone].color });
          }
          y -= bandHeight;
        }
        for (const { offset } of sections.slice(1)) {
          const at = origin + offset * step;
          page.drawLine({ start: { x: at, y: start }, end: { x: at, y }, thickness: .6, color: divider });
        }
      }
      const key = [hasDots && 'Dots mark points with incidents.', hasBands && 'Bands show ongoing observations.',
        'Gaps mean no observation was recorded.'].filter(Boolean).join(' ');
      text(key, left, y - 13, regular);
    },
  };
}
