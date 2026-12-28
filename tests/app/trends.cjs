const pw = process.env.PLAYWRIGHT_MODULE || 'playwright';
const { chromium } = require(pw);
const { expect } = require(pw + '/test');
const { emptyDraft } = require('../../src/storage/model.ts');
const { presets } = require('../../src/domain/presets.ts');

function fixture() {
  const createdAt = '2026-11-01T12:00:00Z';
  const players = [{ id: 'alex', name: 'Alex', createdAt }, { id: 'sam', name: 'Sam', createdAt }];
  const matches = Array.from({ length: 12 }, (_, index) => ({
    id: 'test-' + index, schemaVersion: 1, revision: 1, createdAt, updatedAt: createdAt,
    players: [{ id: 'alex', name: 'Alex' }, { id: null, name: 'Opponent ' + index }],
    date: '2026-11-' + String(index + 1).padStart(2, '0'), group: 'Club', round: '', venue: '', surface: '', conditions: '',
    format: presets['single-tiebreak'], firstServer: 0, mode: 'detailed', draft: emptyDraft(),
    events: Array.from({ length: 7 }, (_, i) => ({
      type: 'point', id: 'p' + i, input: i === 0 && index % 2 ? { type: 'double-fault', actor: 0 }
        : { type: 'winner-only', winner: index % 2,
        observations: { ...emptyDraft().observations, firstServe: 'fault', secondServe: 'in' } },
    })),
  }));
  return { application: 'tennis-tracker', schemaVersion: 1, exportedAt: createdAt, players, matches };
}

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_EXECUTABLE, args: ['--no-sandbox'] });
  try {
    const page = await browser.newPage({ viewport: { width: 320, height: 740 } });
    page.setDefaultTimeout(12000);
    const { button } = require('./recordingFixture.cjs')(() => page);
    await page.goto(process.env.APP_URL || 'http://localhost:8093');
    await button('Settings').click();
    const pick = page.waitForEvent('filechooser');
    await button('Restore backup').click();
    await (await pick).setFiles({ name: 'trends.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(fixture())) });
    await button('Import new records').click();
    await button('Player performance').click();
    await button('Trends').click();
    await expect(page.getByTestId('trend-recent')).toContainText('35 of 70');
    await button('Choose statistic').click();
    await button('Serving').click();
    await button('2nd serve points won').click();
    await expect(page.getByTestId('trend-recent')).toContainText('15 of 30');
    await button('Earlier matches').click();
    await expect(button('Later matches')).toBeEnabled();
    await page.getByTestId('trend-previous').click();
    await page.getByTestId('trend-match-test-0').click();
    await expect(page.getByTestId('trend-open-report')).toContainText('3 of 3');
    await page.getByTestId('trend-open-report').click();
    await expect(page.getByText('Match stats', { exact: true })).toBeVisible();
    await page.getByTestId('back-to-matches').click();
    await expect(page.getByTestId('trend-open-report')).toContainText('vs Opponent 0');
    await expect(button('Choose statistic')).toContainText('2nd serve points won');
    await button('Summary').click();
    await button('Trends').click();
    await expect(page.getByTestId('trend-open-report')).toContainText('vs Opponent 0');
    await button('Trend filters').click();
    await button('4 weeks').click();
    await button('Done').click();
    await expect(page.getByTestId('trend-previous')).toBeDisabled();
    await expect(page.getByTestId('trend-recent')).toContainText('18 of 36');
    const checkRecoveryHelp = async () => {
      await expect(page.getByText('Points won in the following 3 points', { exact: true })).toBeVisible();
      await button('How the following 3 points are calculated').click();
      await expect(page.getByText('Stefan won 5 of 9 points (55.6%).')).toBeVisible();
      await button('Close').click();
      await expect(page.getByText('How it’s calculated')).toHaveCount(0);
    };
    await button('Situations').click();
    await checkRecoveryHelp();
    await expect(page.getByText('6 occurrences across 6 of 12 matches')).toBeVisible();
    await expect(page.getByText('After a double fault · 0/6', { exact: true })).toBeVisible();
    await page.getByTestId('same-game').click();
    await expect(page.getByText('No matching points')).toBeVisible();
    await page.getByTestId('same-game').click();
    await page.getByTestId('situation-match-test-11').click();
    await expect(page.getByTestId('match-report-situations')).toHaveAttribute('aria-pressed', 'true');
    await checkRecoveryHelp();
    await expect(page.getByTestId('report-point-1')).toContainText(/double fault/i);
    await expect(page.getByTestId('report-point-4')).toBeVisible();
    await page.getByTestId('back-to-matches').click();
    await button('Pressure').click();
    await expect(button('How the following 3 points are calculated')).toHaveCount(0);
    await button('Choose situation').click();
    await page.getByTestId('situation-tieBreak').click();
    await expect(page.getByText('84 points across 12 of 12 matches')).toBeVisible();
    await button('Next ›').click();
    await page.getByTestId('situation-match-test-0').click();
    await expect(page.getByTestId('report-point-7')).toBeVisible();
    await page.getByTestId('back-to-matches').click();
    await expect(page.getByTestId('situation-match-test-0')).toBeVisible();
    await button('Momentum').click();
    await expect(page.getByTestId('momentum-loss3')).toContainText('0/6');
    await expect(page.getByText('6 of 12 matches')).toBeVisible();
    await button('Winning runs').click();
    await expect(page.getByTestId('momentum-win3')).toContainText('6/6');
    await page.getByTestId('momentum-win7').click();
    await expect(page.getByText('No next point was recorded.')).toBeVisible();
    await page.getByTestId('situation-match-test-0').click();
    await expect(page.getByTestId('report-point-7')).toBeVisible();
    await expect(page.getByTestId('momentum-win7')).toHaveAttribute('aria-pressed', 'true');
    await page.getByTestId('back-to-matches').click();
    await expect(page.getByTestId('momentum-win7')).toHaveAttribute('aria-pressed', 'true');
    await button('Games').click();
    await expect(page.getByText('No matching games for this selection.')).toBeVisible();
    await button('Set score').click();
    await expect(page.getByText('No matching points for this selection.')).toBeVisible();
    console.log('PASS Momentum streaks, missing follow-up, single tie-break exclusions and drill-down');
    await button('Situation filters').click();
    await button('Sam').click();
    await button('Done').click();
    await expect(page.getByText(/Situations will appear/)).toBeVisible();
    console.log('PASS Recovery and pressure comparisons, missing data, paging and match point drill-down');
    await button('Trends').click();
    await button('Trend filters').click();
    await button('Sam').click();
    await button('Done').click();
    await expect(page.getByText(/Trends will appear/)).toBeVisible();
    console.log('PASS Trend filters, chart paging, prior period, match report round trip and empty player');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
