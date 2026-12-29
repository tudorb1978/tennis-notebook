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
  // Both time windows include tagged wins. Keep untagged matches in the library
  // so they count towards coverage without inflating either comparison.
  for (const i of [0, 2, 10]) {
    const { events } = matches[i];
    events[0].input.observations.incidents = [['reset'], ['outburst']];
    events.splice(3, 0, { type: 'observation', key: 'tired', side: 0, active: false, id: 'stop' });
    events.unshift({ type: 'observation', key: 'tired', side: 0, active: true, id: 'start' });
  }
  players.push({ id: 'tara', name: 'Tara', createdAt });
  for (let i = 0; i < 10; i++) {
    matches.push({
      ...matches[i], id: 'insights-' + i, players: [players[2], matches[i].players[1]],
      format: presets['fast4-single'],
      events: Array.from({ length: 16 }, (_, j) => ({
        type: 'point', id: 's' + j, input: { type: 'winner-only', winner: 0,
          observations: { ...emptyDraft().observations, firstServe: i < 5 && j % 2 ? 'fault' : 'in' } },
      })),
    });
  }
  const situations = require('../fixtures/situationLibrary.ts').situationLibrary();
  for (const match of situations.matches) match.eventId = 'riley-autumn';
  players.push(...situations.players);
  matches.push(...situations.matches);
  const extra = require('../fixtures/shotLibrary.ts').shotLibrary();
  players.push(...extra.players);
  matches.push(...extra.matches);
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
    await button('Behaviour').click();
    const id = key => page.getByTestId(key);
    await expect(id('patterns-recent')).toContainText('2 of 10');
    await expect(id('pattern-incident-outburst')).toHaveCount(0);
    await expect(id('pattern-incident-reset')).toContainText('2/2');
    await id('pattern-incident-reset').click();
    await expect(id('comparison-recorded')).toContainText('6/6');
    await id('pattern-detail-previous').click();
    await expect(id('comparison-recorded')).toContainText('3/3');
    await id('pattern-match-test-0').click();
    await expect(id('incident-response')).toContainText('Positive reset');
    await button('Close incident analysis').click();
    await id('back-to-matches').click();
    await expect(id('pattern-detail-previous')).toHaveAttribute('aria-pressed', 'true');
    await button('Close behaviour patterns').click();
    await id('patterns-recent').click();
    await id('pattern-period-tired').click();
    await expect(id('period-metric-won')).toContainText('6/6');
    await id('pattern-match-test-10').click();
    await expect(id('period-performance')).toContainText('Looks tired');
    await expect(id('period-metric-won')).toContainText('3/3');
    await button('Close period analysis').click();
    await id('back-to-matches').click();
    await button('Close behaviour patterns').click();
    await button('Behaviour filters').click();
    await button('Sam').click();
    await expect(page.getByText(/Complete a match to see/)).toBeVisible();
    await button('Alex').click();
    await button('All matches').click();
    await button('Done').click();
    await expect(id('patterns-recent')).toContainText('3 of 12');
    await expect(id('patterns-previous')).toHaveCount(0);
    console.log('PASS Player behaviour coverage, results, prior periods, player changes and drill-down to the matching observation');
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
    await button('Insights').click();
    await expect(page.getByText('More matches needed')).toBeVisible();
    await button('Insight filters').click();
    await button('Tara').click();
    await button('5 matches').click();
    await button('Done').click();
    await page.getByTestId('insight-firstIn').click();
    await expect(page.getByText('Previous · 20/40')).toBeVisible();
    await button('Previous').click();
    await page.getByTestId('insight-match-insights-0').click();
    await expect(page.getByTestId('match-report-overview')).toHaveAttribute('aria-pressed', 'true');
    await page.getByTestId('back-to-matches').click();
    await expect(page.getByTestId('insight-match-insights-0')).toBeVisible();
    await button('Close').click();
    await button('How insights work').click();
    await expect(page.getByText(/Each rate needs at least/)).toBeVisible();
    console.log('PASS Insights handle sparse data, period comparisons and returning to the selected evidence');
    await button('Insight filters').click();
    await button('Zoe (demo)').click();
    await button('10 matches').click();
    await button('Rally length').click();
    await button('Done').click();
    await page.getByTestId('insight-rally-gap').click();
    const latest = page.getByTestId('insight-match-zoe-9');
    await expect(latest).toContainText('3–4 shots · 4/12');
    await expect(latest).toContainText('11+ shots · 9/12');
    await latest.click();
    await page.getByTestId('back-to-matches').click();
    await expect(latest).toBeVisible();
    await button('Close').click();
    await expect(page.getByTestId('insight-direction-backhand-net')).toHaveCount(0);
    await button('Insight filters').click();
    await button('Shots & errors').click();
    await button('Done').click();
    await page.getByTestId('insight-direction-backhand-net').click();
    await expect(latest).toContainText('6/8');
    console.log('PASS Rally comparison, topic selection, report round trip and stroke-specific directions');
    await button('Close').click();
    for (const [topic, id, text] of [
      ['Pressure', 'pressure-breakChance', 'Break chances · 1/12'],
      ['Recovery', 'recovery-unforced', 'Unforced error · 6/6'],
      ['Momentum', 'momentum-runs', 'After 3 losses · 4/6'],
    ]) {
      await button('Insight filters').click();
      if (topic === 'Pressure') await button('Riley (demo)').click();
      await button(topic).click();
      await button('Done').click();
      await page.getByTestId('insight-' + id).click();
      const row = page.getByTestId('insight-match-riley-9');
      await expect(row).toContainText(text);
      await expect(page.getByText(/ask the coach/i)).toHaveCount(0);
      await row.click();
      await page.getByTestId('back-to-matches').click();
      await expect(row).toBeVisible();
      await button('Close').click();
    }
    console.log('PASS Factual pressure, recovery and momentum comparisons with match evidence');
    await page.getByTestId('back-to-matches').click();
    await button('Riley (demo)').click();
    await button('Event performance').first().click();
    await page.getByTestId('event-insights-toggle').click();
    await page.getByTestId('event-insight-pressure-breakChance').click();
    await button('Next ›').click();
    const earliest = page.getByTestId('insight-match-riley-0');
    await earliest.click();
    await page.getByTestId('match-comparison').click();
    for (const title of ['Unforced errors battle', 'Shotmaking quality battle', 'Forehand battle']) {
      await expect(page.getByText(title, { exact: true })).toBeVisible();
    }
    await expect(page.getByText('First serve battle', { exact: true })).toHaveCount(0);
    await expect(page.getByText(/A break, set or match point counts once/)).toBeVisible();
    await button('Close').click();
    await page.getByTestId('match-insights-toggle').click();
    await page.getByTestId('match-insight-pressure-breakChance').click();
    await page.getByTestId('insight-show-situation').click();
    await expect(page.getByTestId('match-report-situations')).toHaveAttribute('aria-pressed', 'true');
    await page.getByTestId('back-to-matches').click();
    await expect(earliest).toBeVisible();
    console.log('PASS Event evidence opens a match, its player comparison and situations, then restores the page');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
