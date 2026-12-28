const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const { expect } = require((process.env.PLAYWRIGHT_MODULE || 'playwright') + '/test');
const { presets } = require('../../src/domain/presets.ts');
const { emptyDraft } = require('../../src/storage/model.ts');

function fixture() {
  const createdAt = '2026-12-24T10:00:00.000Z';
  const player = { id: 'a', name: 'Alex', createdAt };
  const matches = ['Jamie', 'Dylan'].map((name, index) => ({
    id: 'game-' + index, schemaVersion: 1, revision: 1, createdAt, updatedAt: createdAt,
    date: '2026-12-24', group: 'Practice', venue: '', round: '', surface: '', conditions: '',
    mode: index ? 'detailed' : 'score', players: [player, { id: null, name }],
    format: presets['fast4-single'], firstServer: 0, draft: emptyDraft(),
    events: Array.from({ length: index ? 0 : 14 }, (_, i) => ({
      type: 'point', id: 'p' + i, input: { type: 'winner-only', winner: 0 },
    })),
  }));
  return { application: 'tennis-tracker', schemaVersion: 1, exportedAt: createdAt, players: [player], matches };
}

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_EXECUTABLE, args: ['--no-sandbox'] });
  try {
    const page = await browser.newPage({ viewport: { width: 360, height: 800 }, hasTouch: true });
    const { button, points, idle } = require('./recordingFixture.cjs')(() => page);
    const id = name => page.getByTestId(name);
    const tap = async name => { await id(name).tap(); await idle(); };
    const output = process.env.TEST_OUTPUT || '/tmp';
    const capture = name => page.screenshot({ path: path.join(output, name + '.png') });
    const readPDF = async (label, name) => {
      await button('PDF report').click();
      const pending = page.waitForEvent('download');
      await button(label).click();
      const file = path.join(output, name + '.pdf');
      await (await pending).saveAs(file);
      return execFileSync('pdftotext', ['-layout', file, '-'], { encoding: 'utf8' }).replace(/\s+/g, ' ');
    };
    await page.goto(process.env.APP_URL || 'http://localhost:8093');
    await button('Settings').tap();
    const pick = page.waitForEvent('filechooser');
    await button('Restore backup').tap();
    await (await pick).setFiles({ name: 'scores.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(fixture())) });
    await button('Import new records').tap();

    // Two physical taps on the same spot used to close the match at 3–0, 30–0.
    await tap('match-card-game-0');
    await points('30', '0');
    const box = await id('point-winner-0').boundingBox();
    const sameSpot = () => page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
    await sameSpot();
    await page.waitForTimeout(150);
    await sameSpot();
    await idle();
    await page.reload();
    await points('40', '0');
    await tap('tab-report');
    await expect(page.getByLabel('Alex, Aces: not recorded', { exact: true })).toBeVisible();
    await expect(page.getByText(/No serve, return or shot outcomes recorded/)).toBeVisible();
    await expect(page.getByText(/\b0\/0\b/)).toHaveCount(0);
    const summary = await readPDF(/^Match stats summary\./, 'score-only');
    expect(summary).toContain('Aces Not recorded Not recorded Double faults Not recorded Not recorded Return winners Not recorded Not recorded');
    expect(summary).not.toContain('0/0');
    await tap('tab-record');
    await tap('point-winner-1');
    await tap('point-winner-0');
    await expect(id('tab-record')).toHaveCount(0);
    await expect(id('undo')).toHaveCount(0);
    console.log('PASS A repeated tap cannot close the match. Rapid different choices still count and a finished match stays locked');

    await tap('back-to-matches');
    await tap('match-card-game-1');
    const games = (name, n) => page.getByRole('textbox', { name: name + ' games' }).fill(String(n));
    const score = (i, value) => button(`${i ? 'Dylan' : 'Alex'} points · ${value}`).tap();
    for (const order of [[0, 1], [1, 0]]) {
      await button('Adjust score').tap();
      await expect(page.getByRole('button', { name: /points · Ad$/ })).toHaveCount(0);
      for (const side of order) {
        await games(side ? 'Dylan' : 'Alex', side ? 1 : 2);
        await score(side, side ? 15 : 30);
      }
      await expect(id('adjustment-preview')).toContainText('2–1 · Points 30–15');
      await games('Alex', 3);
      await games('Dylan', 3);
      await page.getByRole('textbox', { name: 'Dylan points' }).fill('4');
      await games('Alex', 2);
      await expect(id('adjustment-preview')).toContainText('2–3 · Points 30–15');
      await games('Alex', 3);
      await expect(id('adjustment-preview')).toContainText('3–3 · Tie-break 0–4');
      await games('Alex', 2);
      await games('Dylan', 1);
      if (order[0] === 0) {
        await capture('adjust-score');
        await button('Cancel').tap();
      }
    }
    await tap('apply-correction');
    await tap('confirm-server-1');
    await points('30', '15');
    console.log('PASS Adjustments preserve both players’ points in either order and across temporary tie-break scores');

    await tap('first-in');
    await tap('missed-unknown-forehand');
    await points('30', '30');
    await tap('tab-history');
    const missed = 'Alex · Missed return · Forehand · Error type unknown';
    await expect(page.getByText(missed, { exact: true })).toBeVisible();
    await tap('tab-report');
    await tap('match-report-points');
    await expect(id('report-point-1')).toContainText(missed);
    const report = await readPDF(/^Point by point\./, 'missed-return');
    expect(report).toContain(missed);
    expect(report).not.toContain('Ending not recorded');
    await tap('tab-record');
    await button('Finish early').tap();
    await expect(id('finish-match')).toBeDisabled();
    await capture('finish-early');
    await button('Alex retired').tap();
    await expect(id('finish-match')).toContainText('Dylan wins by retirement');
    await button('Abandoned · no winner').tap();
    await expect(id('finish-match')).toHaveText('Finish without a winner');
    await button('Dylan retired').tap();
    await expect(id('finish-match')).toContainText('Alex wins by retirement');
    await tap('finish-match');
    await expect(id('tab-record')).toHaveCount(0);
    await expect(id('undo')).toHaveCount(0);
    console.log('PASS Missed returns keep the observed stroke and retirement requires an explicit choice');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
