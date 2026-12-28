import { rgb, type PDFFont, type PDFPage } from 'pdf-lib';
import { buildMomentumChart, windowSize, type MomentumPoint } from './momentumChart.ts';
import type { PointByPointStage } from './pointByPoint.ts';

const colours = [rgb(.086, .455, .329), rgb(.22, .424, .651)] as const;
const fills = [rgb(.96, .98, .94), rgb(.95, .97, .99)] as const;
const court = rgb(.08, .22, .17), muted = rgb(.29, .38, .33);
const boundary = rgb(.47, .55, .53), amber = rgb(.69, .42, .08);

interface Section { title: string; first: number; last: number }
export interface MomentumPlot {
  height: number;
  draw: (page: PDFPage, left: number, top: number, width: number, regular: PDFFont, bold: PDFFont) => void;
}

// Compute one continuous timeline. A set is a zoom into the same bars,
// including the preceding set's points until they leave the five-point window.
export function pdfMomentum(stages: PointByPointStage[], names: readonly [string, string], showSets: boolean) {
  const timeline = buildMomentumChart(stages);
  if (!timeline.length) return null;
  const sections: Section[] = [];
  const sets = new Map<number, MomentumPlot>();
  stages.forEach((stage, index) => {
    const first = stage.points[0]?.number, last = stage.points.at(-1)?.number;
    if (!first || !last) return;
    const title = stage.title + (stage.status === 'completed' ? '   ' + stage.score + stage.setTieBreak : '');
    sections.push({ title, first, last });
    if (showSets) {
      const score = stage.status === 'completed' ? ' · ' + stage.score + stage.setTieBreak : '';
      sets.set(index, plot(timeline.slice(first - 1, last), names, stage.title + ' momentum' + score));
    }
  });
  return { overview: plot(timeline, names, 'Match momentum', sections), sets };
}

function plot(data: MomentumPoint[], names: readonly [string, string], title: string, sections?: Section[]): MomentumPlot {
  const adjusted = data.some(d => d.changes.some(change => 'scoreAfter' in change));
  const half = sections ? 39 : 55;
  const caption = sections ? 'Each bar shows who won more of the last five points and by how many. A full bar means they won all five.'
    : `${data.length} recorded ${data.length === 1 ? 'point' : 'points'} · Point numbers match the log below. The five-point window continues across sets.`;
  const plotTop = 40 + (adjusted ? 13 : 0);
  return {
    height: plotTop + 2 * half + (sections ? 44 : 30),
    draw(page, left, top, width, regular, bold) {
      const text = (s: string, x: number, y: number, size: number, font: PDFFont, color = muted, align = 0) => {
        page.drawText(s, { x: x - font.widthOfTextAtSize(s, size) * align, y, size, font, color });
      };
      const line = (x: number, y: number, x2: number, y2: number, color = boundary, thickness = .6) =>
        page.drawLine({ start: { x, y }, end: { x: x2, y: y2 }, color, thickness });
      const mid = top - plotTop - half;
      const step = width / data.length;
      text(title, left, top - 14, 14, bold, court);
      let right = left + width;
      const maxLabel = (width - bold.widthOfTextAtSize(title, 14) - 30) / 2;
      for (const side of [1, 0] as const) {
        const chars = Array.from((side ? '▼  ' : '▲  ') + names[side]);
        let label = chars.join('');
        while (bold.widthOfTextAtSize(label, 9) > maxLabel && chars.length) {
          chars.pop();
          label = chars.join('') + '…';
        }
        text(label, right, top - 14, 9, bold, colours[side], 1);
        right -= bold.widthOfTextAtSize(label, 9) + 15;
        page.drawRectangle({ x: left, y: mid - side * half, width, height: half, color: fills[side] });
        text((side ? '−' : '+') + windowSize, left - 5, mid + (side ? 1 - half : half - 7), 8, regular, muted, 1);
      }
      text(caption, left, top - 29, 9, regular);
      if (adjusted) text('An amber line marks a score adjustment and restarts the count.', left, top - 42, 9, regular, amber);
      text('0', left - 5, mid - 3, 8, regular, muted, 1);
      const barWidth = Math.min(26, step * .87);
      data.forEach(({ balance, changes, stage }, index) => {
        const x = left + index * step;
        const height = Math.abs(balance) * (half - 4) / windowSize;
        if (height) page.drawRectangle({
          x: x + (step - barWidth) / 2, y: balance > 0 ? mid : mid - height,
          width: barWidth, height, color: colours[balance > 0 ? 0 : 1],
        });
        if (index && stage !== data[index - 1]!.stage) line(x, mid + half, x, mid - half, boundary, .9);
        if (changes.some(change => 'scoreAfter' in change)) line(x, mid + half, x, mid - half, amber, 1.6);
      });
      line(left, mid, left + width, mid, muted);

      const base = mid - half;
      if (sections) {
        // Centre labels on their sets. A short deciding tie-break can be
        // narrower than its caption, so shift only labels that need room.
        const labels = sections.map(({ title, first, last }) => {
          const range = first === last ? 'Point ' + first : `Points ${first}–${last}`;
          const radius = Math.max(bold.widthOfTextAtSize(title, 9), regular.widthOfTextAtSize(range, 8)) / 2;
          const center = left + (first + last - 1) * step / 2;
          return { title, range, center, radius, x: center };
        });
        let end = left + width;
        for (const label of [...labels].reverse()) {
          label.x = Math.min(label.center, end - label.radius);
          end = label.x - label.radius - 12;
        }
        let start = left;
        labels.forEach(({ title, range, center, radius, x: preferred }) => {
          const x = Math.max(preferred, start + radius);
          start = x + radius + 12;
          if (Math.abs(center - x) > 3) line(center, base, x, base - 7);
          text(title, x, base - 16, 9, bold, court, .5);
          text(range, x, base - 28, 8, regular, muted, .5);
        });
      } else {
        // Always label the first and last points, leaving room for both.
        const interval = [1, 2, 5, 10, 20, 25, 50, 100].find(n => n * step >= 40) ?? Math.ceil(40 / step);
        data.forEach(({ point }, i) => {
          if (i && i < data.length - 1 &&
            (point.number % interval || Math.min(i, data.length - 1 - i) * step < 32)) return;
          const x = left + (i + .5) * step;
          line(x, base, x, base - 4);
          text('#' + point.number, x, base - 15, 8, regular, muted, .5);
        });
      }
    },
  };
}
