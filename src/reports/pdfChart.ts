import type { PDFFont, PDFPage } from 'pdf-lib';
import type { MomentumPoint } from './momentumChart.ts';

export interface MomentumPlot {
  height: number;
  draw: (page: PDFPage, left: number, top: number, width: number, regular: PDFFont, bold: PDFFont) => void;
}

export function chartLabel(value: string, font: PDFFont, maxWidth: number) {
  const chars = Array.from(value);
  let label = value;
  while (font.widthOfTextAtSize(label, 9) > maxWidth && chars.length) {
    chars.pop();
    label = chars.join('') + '…';
  }
  return label;
}

// Always label both endpoints. Leave extra room for the final number because
// it sits inside the right margin even when the last bar is very narrow.
export function pointTicks(data: readonly MomentumPoint[], step: number) {
  const interval = [1, 2, 5, 10, 20, 25, 50, 100].find(n => n * step >= 38) ?? Math.ceil(38 / step);
  return data.flatMap(({ point }, i) => {
    if (i && i < data.length - 1 &&
      (point.number % interval || i * step < 30 || (data.length - 1 - i) * step < 38)) return [];
    return [{ value: '#' + point.number, offset: (i + .5) * step }];
  });
}
