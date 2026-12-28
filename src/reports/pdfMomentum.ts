import { rgb, type PDFFont } from 'pdf-lib';
import type { MatchProjection } from '../domain/history.ts';
import { chartLabel, pointTicks, type MomentumPlot } from './pdfChart.ts';
import { pdfBehaviour } from './pdfBehaviour.ts';
import { buildMomentumChart, windowSize, type MomentumPoint } from './momentumChart.ts';
import type { PointByPointStage } from './pointByPoint.ts';

const colours = [rgb(.086, .455, .329), rgb(.22, .424, .651)] as const;
const fills = [rgb(.96, .98, .94), rgb(.95, .97, .99)] as const;
const court = rgb(.08, .22, .17), muted = rgb(.29, .38, .33);
const boundary = rgb(.47, .55, .53), amber = rgb(.69, .42, .08);

interface Section { title: string; first: number; last: number }
// Compute one continuous timeline. A set is a zoom into the same bars,
// including the preceding set's points until they leave the five-point window.
export function pdfMomentum(stages: PointByPointStage[], names: readonly [string, string], showSets: boolean,
  observations?: MatchProjection) {
  const timeline = buildMomentumChart(stages);
  if (!timeline.length) return null;
  const behaviour = (stage: number | null) => observations ? pdfBehaviour(observations, timeline, stage, names) : null;
  const sections: Section[] = [];
  const sets = new Map<number, MomentumPlot>();
  stages.forEach((stage, index) => {
    const first = stage.points[0]?.number, last = stage.points.at(-1)?.number;
    if (!first || !last) return;
    const title = stage.title + (stage.status === 'completed' ? '   ' + stage.score + stage.setTieBreak : '');
    sections.push({ title, first, last });
    if (showSets) {
      const score = stage.status === 'completed' ? ' · ' + stage.score + stage.setTieBreak : '';
      sets.set(index, plot(timeline.slice(first - 1, last), names, stage.title + ' momentum' + score, behaviour(index)));
    }
  });
  return { overview: plot(timeline, names, 'Match momentum', behaviour(null), sections), sets };
}

function plot(data: MomentumPoint[], names: readonly [string, string], title: string,
  behaviour: ReturnType<typeof pdfBehaviour>, sections?: Section[]): MomentumPlot {
  const adjusted = data.some(d => d.changes.some(change => 'scoreAfter' in change));
  const half = behaviour ? 32 : sections ? 39 : 55;
  const caption = sections ? 'Each bar shows who won more of the last five points and by how many. A full bar means they won all five.'
    : `${data.length} recorded ${data.length === 1 ? 'point' : 'points'} · Point numbers match the log below. The five-point window continues across sets.`;
  const plotTop = 40 + (adjusted ? 13 : 0);
  const axisHeight = sections ? (behaviour ? 35 : 44) : (behaviour ? 10 : 30);
  const chartHeight = plotTop + 2 * half + axisHeight;
  return {
    height: chartHeight + (behaviour?.height ?? 0),
    draw(page, left, top, width, regular, bold) {
      const text = (s: string, x: number, y: number, size: number, font: PDFFont, color = muted, align = 0) => {
        page.drawText(s, { x: x - font.widthOfTextAtSize(s, size) * align, y, size, font, color });
      };
      const line = (x: number, y: number, x2: number, y2: number, color = boundary, thickness = .6) =>
        page.drawLine({ start: { x, y }, end: { x: x2, y: y2 }, color, thickness });
      const mid = top - plotTop - half;
      const gutter = behaviour?.gutter ?? 0;
      const origin = left + gutter;
      const step = (width - gutter) / data.length;
      text(title, left, top - 14, 14, bold, court);
      let right = left + width;
      const maxLabel = (width - bold.widthOfTextAtSize(title, 14) - 30) / 2;
      for (const side of [1, 0] as const) {
        const label = chartLabel((side ? '▼  ' : '▲  ') + names[side], bold, maxLabel);
        text(label, right, top - 14, 9, bold, colours[side], 1);
        right -= bold.widthOfTextAtSize(label, 9) + 15;
        page.drawRectangle({ x: origin, y: mid - side * half, width: width - gutter, height: half, color: fills[side] });
        text((side ? '−' : '+') + windowSize, origin - 5, mid + (side ? 1 - half : half - 7), 8, regular, muted, 1);
      }
      text(caption, left, top - 29, 9, regular);
      if (adjusted) text('An amber line marks a score adjustment and restarts the count.', left, top - 42, 9, regular, amber);
      text('0', origin - 5, mid - 3, 8, regular, muted, 1);
      const barWidth = Math.min(26, step * .87);
      data.forEach(({ balance, changes, stage }, index) => {
        const x = origin + index * step;
        const height = Math.abs(balance) * (half - 4) / windowSize;
        if (height) page.drawRectangle({
          x: x + (step - barWidth) / 2, y: balance > 0 ? mid : mid - height,
          width: barWidth, height, color: colours[balance > 0 ? 0 : 1],
        });
        if (index && stage !== data[index - 1]!.stage) line(x, mid + half, x, mid - half, boundary, .9);
        if (changes.some(change => 'scoreAfter' in change)) line(x, mid + half, x, mid - half, amber, 1.6);
      });
      line(origin, mid, left + width, mid, muted);
      if (behaviour) {
        text('Momentum', left + 5, mid - 3, 9, bold, court);
        behaviour.draw(page, left, top - chartHeight, width, regular, bold);
      }

      const base = mid - half;
      if (sections) {
        // Centre labels on their sets. A short deciding tie-break can be
        // narrower than its caption, so shift only labels that need room.
        const labels = sections.map(({ title, first, last }) => {
          const range = first === last ? 'Point ' + first : `Points ${first}–${last}`;
          const radius = Math.max(bold.widthOfTextAtSize(title, 9), regular.widthOfTextAtSize(range, 8)) / 2;
          const center = origin + (first + last - 1) * step / 2;
          return { title, range, center, radius, x: center };
        });
        let end = left + width;
        for (const label of [...labels].reverse()) {
          label.x = Math.min(label.center, end - label.radius);
          end = label.x - label.radius - 12;
        }
        let start = origin;
        labels.forEach(({ title, range, center, radius, x: preferred }) => {
          const x = Math.max(preferred, start + radius);
          start = x + radius + 12;
          if (Math.abs(center - x) > 3) line(center, base, x, base - 7);
          text(title, x, base - 16, 9, bold, court, .5);
          text(range, x, base - 28, 8, regular, muted, .5);
        });
      } else if (!behaviour) {
        for (const { value, offset } of pointTicks(data, step)) {
          const x = origin + offset;
          line(x, base, x, base - 4);
          text(value, x, base - 15, 8, regular, muted, .5);
        }
      }
    },
  };
}
