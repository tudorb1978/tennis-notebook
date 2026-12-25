const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { mkdirSync } = require('node:fs');
const path = require('node:path');
const pw = process.env.PLAYWRIGHT_MODULE || 'playwright';
const { chromium } = require(pw);
const { expect } = require(pw + '/test');
const { presets } = require('../../src/domain/presets.ts');
const { emptyDraft } = require('../../src/storage/model.ts');

function fixture() {
  const player = { id: 'p1', name: 'Alex', createdAt: '2026-11-04T12:00:00.000Z' };
  // Alternate winners through deuce to keep all 40 serves with one player.
  const events = Array.from({ length: 40 }, (_, i) => {
    const observations = {
      ...emptyDraft().observations, firstServe: i < 23 ? 'in' : 'fault',
      secondServe: i < 23 ? 'unknown' : i === 23 ? 'fault' : 'in',
      notes: i === 2 ? 'Aim <deep> & wide' : '',
    };
    const input = i === 0 ? { type: 'ace', actor: 0 } : i === 23 ? { type: 'double-fault', actor: 0 }
      : { type: 'ending', ending: 'winner', actor: i % 2, stroke: 'forehand' };
    return { id: 'point-' + i, type: 'point', input: { ...input, observations } };
  });
  const match = {
    schemaVersion: 1, id: 'rate', revision: 1, createdAt: player.createdAt, updatedAt: player.createdAt,
    players: [{ id: player.id, name: player.name }, { id: null, name: 'Jamie' }],
    date: '2026-11-04', group: 'Practice', round: '', venue: '', surface: '', conditions: '',
    format: presets['normal-best-of-three'], firstServer: 0, mode: 'detailed', events, draft: emptyDraft(),
    matchNotes: 'Worked on consistency.',
  };
  return { schemaVersion: 1, application: 'tennis-tracker', exportedAt: player.createdAt, players: [player], matches: [match] };
}

(async () => {
  const output = process.env.TEST_OUTPUT || 'output/report-parity';
  mkdirSync(output, { recursive: true });
  const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_EXECUTABLE, args: ['--no-sandbox'] });
  try {
    const page = await browser.newPage({ viewport: { width: 360, height: 800 } });
    page.setDefaultTimeout(12000);
    const button = name => page.getByRole('button', { name, exact: true });
    async function pdf(name, trigger) {
      const file = path.join(output, name + '.pdf');
      const [download] = await Promise.all([page.waitForEvent('download'), trigger.click()]);
      await download.saveAs(file);
      return execFileSync('pdftotext', ['-layout', file, '-'], { encoding: 'utf8' }).replace(/\s+/g, ' ');
    }
    await page.goto(process.env.APP_URL || 'http://localhost:8093');
    await button('Settings').click();
    const pick = page.waitForEvent('filechooser');
    await button('Restore backup').click();
    await (await pick).setFiles({ name: 'parity.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(fixture())) });
    await button('Import new records').click();
    await button(/^Alex vs Jamie, In progress/).click();
    await button('Adjust score').click();
    await expect(page.getByRole('heading', { name: 'Adjust score', exact: true })).toBeVisible();
    await page.getByRole('textbox', { name: 'Alex games' }).fill('');
    await page.getByTestId('apply-correction').click();
    await expect(page.getByRole('alert')).toBeVisible();
    await expect(button('Retry saving')).toHaveCount(0);
    await button('Cancel').click();
    console.log('PASS Invalid score stays in the editor without a retry prompt');

    await page.getByTestId('tab-report').click();
    await expect(page.getByLabel('Alex, First serves in: 58% (23/40)', { exact: true })).toBeVisible();
    await expect(page.getByLabel('Jamie, First serves in: not recorded', { exact: true })).toBeVisible();
    await expect(page.getByTestId('shot-serve-0-winners')).toHaveText('1');
    await expect(page.getByTestId('shot-serve-0-unforcedErrors')).toHaveText('1');
    await button('PDF report').click();
    const combined = await pdf('combined', button(/^Combined report\./));
    assert.equal(combined.match(/58% *\(23\/40\)/g)?.length, 2);
    assert.equal(combined.match(/Serve 1 1 0 0 0 0/g)?.length, 2);
    assert.equal(combined.match(/Total 20 1 0 19 0 0/g)?.length, 2);
    assert.match(combined, /Aim <deep> & wide/);
    assert.match(combined, /Worked on consistency\./);
    await page.getByTestId('back-to-matches').click();
    await button('Event performance').click();
    await expect(page.getByText('23/40 · 58%', { exact: true })).toBeVisible();
    const player = await pdf('player', button('Export player PDF'));
    assert.match(player, /Total 20 1 0/);
    assert.match(player, /58% *\(23\/40\)/);
    console.log('PASS Match, set and player PDFs agree with on-screen statistics for 23/40');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
