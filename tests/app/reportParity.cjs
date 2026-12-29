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
      firstFaultDirection: i < 23 ? null : i === 23 ? 'wide' : 'long',
      rallyLength: i === 5 || i === 6 ? '5-10' : null,
      returnResult: i === 1 ? 'winner' : i === 8 ? 'error' : i === 24 || i === 25 ? 'in' : 'unknown',
      returnStroke: i === 1 ? 'forehand' : i === 24 || i === 25 ? 'backhand' : 'unknown',
      errorDirection: i === 23 ? 'net' : i === 5 ? 'unknown' : null,
      incidents: i === 10 ? [['great-effort'], ['frustration']] : [[], []],
      disputed: i === 11, callBy: i === 11 ? 'official' : null,
      notes: i === 2 ? 'Aim <deep> & wide' : '',
    };
    const input = i === 0 ? { type: 'ace', actor: 0 } : i === 23 ? { type: 'double-fault', actor: 0 }
      : i === 8 ? { type: 'ending', ending: 'forced-error', actor: 1, stroke: 'forehand' }
      : i === 5 || i === 7 ? { type: 'ending', ending: 'unforced-error', actor: 0, stroke: 'backhand' }
      : { type: 'ending', ending: 'winner', actor: i % 2, stroke: 'forehand' };
    return { id: 'point-' + i, type: 'point', input: { ...input, observations } };
  });
  // One period covers points 11 to 13. Its start shares the existing incident.
  events.splice(13, 0, { type: 'observation', id: 'end-tired', key: 'tired', side: 1, active: false });
  events.splice(10, 0, { type: 'observation', id: 'start-tired', key: 'tired', side: 1, active: true });
  events.splice(3, 0, {
    type: 'correction', id: 'adjust-score', reason: 'Dispute / referee decision',
    correction: { games: [1, 1], points: [1, 0], nextServer: 0 },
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

// Every game starts with two lost points. Only the second loss is tagged.
// Use a separate player to verify the selected period and avoid mixing reports.
function patternFixture() {
  const { players, matches: [base], ...metadata } = fixture();
  const player = { ...players[0], id: 'patterns', name: 'Robin' };
  const matches = Array.from({ length: 20 }, (_, index) => ({
    ...base, players: [player, base.players[1]], id: 'patterns-' + index, group: 'Winter cup',
    date: '2026-12-' + String(index + 1).padStart(2, '0'), format: presets['fast4-match-tiebreak'],
    events: Array.from({ length: 48 }, (_, i) => ({
      type: 'point', id: 'p' + i, input: {
        type: 'winner-only', winner: i % 6 < 2 ? 1 : 0,
        observations: { ...emptyDraft().observations, notes: 'Private note',
          incidents: [i % 6 === 1 ? [index < 10 ? 'reset' : 'calming'] : [], ['outburst']] },
      },
    })),
  }));
  return { ...metadata, players: [player], matches };
}

(async () => {
  const output = process.env.TEST_OUTPUT || 'output/report-parity';
  mkdirSync(output, { recursive: true });
  const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_EXECUTABLE, args: ['--no-sandbox'] });
  try {
    const page = await browser.newPage({ viewport: { width: 360, height: 800 } });
    page.setDefaultTimeout(12000);
    // Exercise the Web Share file path without opening a real destination.
    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'canShare', { value: data => data.files?.[0]?.type === 'application/pdf' });
      Object.defineProperty(navigator, 'share', { value: async ({ files: [file] }) => {
        window.sharedPDF = { name: file.name, header: await file.slice(0, 5).text() };
      } });
    });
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
    await expect(button('Alex points · Ad')).toBeVisible();
    await expect(button('Jamie points · Ad')).toBeVisible();
    await page.getByRole('textbox', { name: 'Alex games' }).fill('');
    await page.getByTestId('apply-correction').click();
    await expect(page.getByRole('alert')).toBeVisible();
    await expect(button('Retry saving')).toHaveCount(0);
    await button('Cancel').click();
    console.log('PASS Invalid score stays in the editor without a retry prompt');

    await page.getByTestId('toggle-point-server').click();
    await page.getByTestId('tab-report').click();
    await expect(page.getByLabel('Alex, Return winners: not recorded', { exact: true })).toBeVisible();
    await expect(page.getByLabel('Jamie, Return winners: 1', { exact: true })).toBeVisible();
    await expect(page.getByLabel('Alex, First serves in: 58% (23/40)', { exact: true })).toBeVisible();
    await expect(page.getByLabel('Jamie, First serves in: not recorded', { exact: true })).toBeVisible();
    await expect(page.getByLabel('Won, Own 1st serve: 52.2% (12/23)', { exact: true })).toBeVisible();
    await expect(page.getByLabel('Lost, Own 2nd serve: 52.9% (9/17)', { exact: true })).toBeVisible();
    await expect(page.getByTestId('shot-serve-0-winners')).toHaveText('1');
    await expect(page.getByTestId('shot-serve-0-unforcedErrors')).toHaveText('1');
    await expect(page.getByLabel('Normal (5–10), Win %: 50%', { exact: true })).toBeVisible();
    await expect(page.getByText('* Includes aces, double faults, missed returns and return winners.', { exact: true })).toBeVisible();
    for (const label of ['Serve & return (1–2)*, Won: 2', 'Serve & return (1–2)*, Lost: 2', 'Serve & return (1–2)*, Share: 10%', 'Short (3–4), Total: 0',
      'Normal (5–10), Total: 2', 'Normal (5–10), Share: 5%', 'Unknown rally length, Share: 85%',
      'Unknown rally length, Total: 34', 'Total, Total: 40', 'Backhand, Unknown: 2',
      'Backhand, Total: 2', 'Backhand, Share: 66.7%', 'Serve, Share: 33.3%', 'Total, Total: 3',
      '% by type, Long: 0%', '% by type, Wide: 0%', '% by type, Net: 33.3%', '% by type, Unknown: 66.7%']) {
      await expect(page.getByLabel(label, { exact: true })).toBeVisible();
    }
    await expect(page.getByLabel('Total, Share: 100%', { exact: true })).toHaveCount(2);
    await expect(page.getByLabel('Serve, Net: 1', { exact: true })).toBeVisible();
    await expect(page.getByLabel('First, Wide: 1', { exact: true })).toBeVisible();
    await expect(page.getByLabel('Second, Net: 1', { exact: true })).toBeVisible();
    const returns = page.getByTestId('return-stats');
    await expect(returns.getByLabel('Returns, Jamie, Points won: 2 (50%)')).toBeVisible();
    await expect(returns.getByLabel('Returns, Jamie, Rallies won: 1 (50%)')).toBeVisible();
    await button('Show returns by stroke').click();
    await expect(returns.getByLabel('Jamie returning, Backhand, Attempts: 2 (50%)')).toBeVisible();
    await expect(returns.getByLabel('Jamie returning, Unknown, Forced errors: 1 (100%)')).toBeVisible();
    await returns.getByText('Jamie returning', { exact: true }).evaluate(el => el.scrollIntoView({ block: 'start' }));
    await page.screenshot({ path: path.join(output, 'return-stats.png') });
    await page.setViewportSize({ width: 320, height: 710 });
    await expect(returns.getByLabel('Jamie returning, Backhand, Rallies won: 1 (50%)')).toBeVisible();
    await page.setViewportSize({ width: 360, height: 800 });
    await button('First serve').click();
    await expect(returns.getByLabel('Returns, Jamie, Attempts: 2')).toBeVisible();
    await expect(returns.getByLabel('Returns, Jamie, Rallies won: not recorded')).toBeVisible();
    await button('Second serve').click();
    await expect(returns.getByLabel('Jamie returning, Backhand, Attempts: 2 (100%)')).toBeVisible();
    await button('All serves').click();
    await button('Hide returns by stroke').click();
    await button('Open momentum chart').click();
    await expect(page.getByTestId('report-point-40')).toBeVisible();
    await page.getByTestId('chart-filter-notable').click();
    await expect(page.getByTestId('report-point-12')).toContainText('Call was disputed');
    await button('Previous point on chart').click();
    await expect(page.getByTestId('report-point-11')).toContainText('Great fighting spirit');
    await button('Previous point on chart').click();
    await expect(page.getByTestId('report-point-3')).toContainText('Aim <deep> & wide');
    await page.getByTestId('chart-filter-all').click();
    await button('Next point on chart').click();
    await expect(page.getByTestId('report-adjustment')).toContainText('Dispute / referee decision');
    await expect(page.getByTestId('report-point-4')).toContainText('1–1 15–0');
    await button('Close momentum chart').click();
    console.log('PASS Momentum chart includes notes, observations and score adjustments');
    await page.getByTestId('match-report-points').click();
    await page.getByTestId('report-points-notable').click();
    await expect(page.locator('[data-testid^="report-point-"]')).toHaveCount(3);
    await expect(page.getByTestId('report-point-11')).toContainText('Great fighting spirit');
    await expect(page.getByTestId('report-point-12')).toContainText('Call was disputed');
    await expect(page.getByTestId('report-point-6')).toHaveCount(0);
    await page.screenshot({ path: path.join(output, 'notable.png') });
    await page.getByTestId('match-report-sets').click();
    await expect(page.getByText('Set 1 stats', { exact: true })).toBeVisible();
    await page.screenshot({ path: path.join(output, 'set-stats.png') });
    await page.getByTestId('match-report-points').click();
    await expect(page.getByTestId('report-points-notable')).toHaveAttribute('aria-pressed', 'true');
    await page.getByTestId('report-points-all').click();
    await expect(page.getByTestId('report-point-6')).toContainText('Normal rally');
    console.log('PASS Only personal observations and written notes enter Notable. Measurements stay in All points');
    const change = page.getByTestId('report-server-change');
    await expect(change).toHaveCount(1);
    for (const label of ['Server change', 'Alex', 'Jamie', 'Manual switch', '1–1 · 40–40']) await expect(change).toContainText(label);
    await change.scrollIntoViewIfNeeded();
    await page.screenshot({ path: path.join(output, 'server-change.png') });
    const adjustment = page.getByTestId('report-adjustment');
    await expect(adjustment).toHaveCount(1);
    await expect(adjustment).toContainText('0–0 · 30–15');
    await expect(adjustment).toContainText('1–1 · 15–0');
    await expect(adjustment).toContainText('Dispute / referee decision');
    await expect(page.getByTestId('report-point-4')).toContainText('1–1 15–0');
    await adjustment.scrollIntoViewIfNeeded();
    await page.screenshot({ path: path.join(output, 'score-adjustment.png') });
    const observations = page.getByTestId('pdf-observations');
    const insights = page.getByTestId('pdf-insights');
    const momentum = page.getByTestId('pdf-momentum');
    async function withExtras() {
      await button('PDF report').click();
      await expect(observations).not.toBeChecked();
      await expect(insights).not.toBeChecked();
      await expect(momentum).toBeChecked();
      await observations.click();
      await insights.click();
    }
    await button('PDF report').click();
    await expect(observations).not.toBeChecked();
    await expect(page.getByRole('dialog').getByRole('checkbox')).toHaveText([
      /Include momentum chart/, /Include match insights/, /Include behaviour analysis/, /Include personal observations/,
    ]);
    await expect.poll(() => page.getByTestId('match-pdf-match-and-sets').locator('img')
      .evaluateAll(images => images.filter(image => image.complete && image.naturalWidth > 0).length)).toBe(2);
    await page.screenshot({ path: path.join(output, 'export.png') });
    const shared = await pdf('without-observations', button(/^Full combined report\./));
    assert.doesNotMatch(shared, /Match notes|Worked on consistency|Aim <deep>|Great fighting spirit|frustration|Call was disputed|player observations/);
    await button('PDF report').click();
    const analysis = page.getByTestId('pdf-behaviour-analysis');
    await expect(analysis).not.toBeChecked();
    await analysis.click();
    const analysisOnly = await pdf('only-analysis', button(/^Match stats summary\./));
    assert.match(analysisOnly, /Behaviour analysis · Alex.*Great fighting spirit/);
    assert.doesNotMatch(analysisOnly, /Worked on consistency|Aim <deep>|Looks tired|Call was disputed|Behaviour insights/);
    const privateBehaviour = /Behaviour analysis|Behaviour insights|Behaviour timeline|Ongoing behaviour|Individual incidents|Looks tired|Great fighting spirit/;
    assert.doesNotMatch(shared, privateBehaviour);
    assert.match(shared, /Normal rally/);
    assert.match(shared, /Dispute \/ referee decision/);
    assert.doesNotMatch(shared, /Match insights/);
    assert.match(shared, /Match momentum.*Set 1 momentum.*Point description/);
    assert.match(shared, /amber line marks a score adjustment/);
    await button('PDF report').click();
    await momentum.click();
    await insights.click();
    const highlights = await pdf('only-insights', button(/^Full combined report\./));
    assert.match(highlights, /Match insights Recorded highlights/);
    assert.doesNotMatch(highlights, /Match momentum|Set 1 momentum/);
    assert.doesNotMatch(highlights, /Match notes|Worked on consistency|Aim <deep>|Great fighting spirit|frustration|Call was disputed/);
    await withExtras();
    await momentum.click();
    const noChart = await pdf('observations-without-charts', button(/^Match stats summary\./));
    assert.doesNotMatch(noChart, /Behaviour timeline|Match momentum/);
    assert.match(noChart, /Ongoing behaviour · Match.*Looks tired 0 0 1 3/);
    await withExtras();
    const summary = await pdf('summary', button(/^Match stats summary\./));
    await withExtras();
    const sets = await pdf('match-and-sets', button(/^Match & set stats summaries\./));
    await withExtras();
    const detailed = await pdf('points', button(/^Point by point\./));
    await withExtras();
    const combined = await pdf('combined', button(/^Full combined report\./));
    for (const text of [summary, sets, detailed, combined]) {
      assert.equal(text.match(/Match insights/g)?.length, 1);
      for (const heading of ['Match stats', 'Set 1 stats', 'Point description', 'Unforced errors by type']) {
        assert.ok(text.indexOf('Match insights') > text.lastIndexOf(heading));
      }
      assert.equal(text.match(/Worked on consistency\./g)?.length, 1);
      assert.match(text, /Match notes Worked on consistency\. Match momentum.*(Match stats|Point by point)/);
      assert.equal(text.match(/Match momentum/g)?.length, 1);
      assert.equal(text.match(/Behaviour timeline/g)?.length, text === combined ? 2 : 1);
      assert.match(text, /Dots mark points with incidents. Bands show ongoing observations/);
      assert.equal((text.match(/Set 1 momentum/g) ?? []).length, text === combined ? 1 : 0);
    }
    console.log('PASS All four match PDFs keep opted-in notes first and insights last, with independent controls');
    for (const text of [summary, sets, combined]) {
      assert.match(text, /Match stats /);
      assert.match(text, /Individual incidents · Match 2 incidents recorded.*Great fighting spirit 1 0 Frustration 0 1/);
      assert.match(text, /Ongoing behaviour · Match 1 period recorded.*Looks tired 0 0 1 3/);
      assert.match(text, /Aces 1 Not recorded Double faults 1 Not recorded Return winners Not recorded 1 First serves in/);
    }
    for (const text of [summary, sets]) {
      assert.doesNotMatch(text, /Point description|Point by point|Aim <deep> & wide/);
    }
    assert.doesNotMatch(summary, /Set 1 stats|Individual incidents · Set|Ongoing behaviour · Set/);
    assert.doesNotMatch(detailed, /Individual incidents|Ongoing behaviour/);
    assert.match(detailed, /Jamie · Looks tired \(points 11-13\)/);
    console.log('PASS Behaviour tables and timelines respect privacy, chart choices and report scope');
    assert.doesNotMatch(detailed, /Match stats |returning by stroke/);
    for (const text of [summary, sets, combined]) {
      assert.match(text, /Jamie returning by stroke/);
      assert.match(text, /All · Backhand 2 \(50%\) 2 \(100%\) 0 0 0 0 0 1 \(50%\) 2 1 \(50%\)/);
    }
    for (const text of [sets, combined]) assert.match(text, /Jamie returning by stroke · Set 1/);
    assert.doesNotMatch(detailed, /Set \d+ stats|Match tie-break stats|shot breakdown|Points by rally length|Unforced errors by type/i);
    assert.match(detailed, /Point description · Set 1/);
    assert.match(detailed, /Aim <deep> & wide/);
    for (const text of [sets, combined]) {
      assert.equal(text.match(/Set 1 stats/g)?.length, 1);
      assert.match(text, /Set 1 stats · .*?In progress/);
      assert.match(text, /Set 1 shot breakdown/);
      assert.match(text, /Individual incidents · Set 1/);
      assert.match(text, /Ongoing behaviour · Set 1.*Looks tired 0 0 1 3/);
      assert.match(text, /Serve faults by type · Set 1/);
      assert.match(text, /Points by rally length · Set 1/);
      assert.match(text, /Unforced errors by type · Set 1/);
      assert.doesNotMatch(text, /Set 2 stats/);
    }
    console.log('PASS Multi-set exports include only played sets, even during the first set');
    for (const text of [detailed, combined]) {
      assert.match(text, /Great fighting spirit/);
      assert.match(text, /Call was disputed/);
      assert.match(text, /Service order changed once/);
      assert.equal(text.match(/Server change/g)?.length, 1);
      assert.match(text, /Server change · Alex → Jamie · 1-1 · 40-40 Reason · Manual switch/);
      assert.equal(text.match(/Score adjustment/g)?.length, 1);
      assert.match(text, /3 0-0 15-15 W .*Score adjustment · Before 0-0 · 30-15 → After 1-1 · 15-0 Reason · Dispute \/ referee decision 4 1-1 15-0 L/);
    }
    console.log('PASS Adjustments appear between the same points on screen and in both detailed PDFs');
    assert.equal(combined.match(/58% *\(23\/40\)/g)?.length, 2);
    assert.equal(combined.match(/Serve 1 1 0 0 0 0/g)?.length, 2);
    assert.equal(combined.match(/Total 19 3 0 17 0 1/g)?.length, 2);
    assert.match(combined, /Aim <deep> & wide/);
    assert.equal(sets.match(/Points by rally length/g)?.length, 2);
    await page.getByTestId('back-to-matches').click();
    await button('Event performance').click();
    await expect(page.getByLabel('Alex, First serves in: 58% (23/40)', { exact: true })).toBeVisible();
    await expect(page.getByLabel('Opponents, Return winners: 1', { exact: true })).toBeVisible();
    await expect(page.getByLabel('Opponents, Forehand, Winners: 17', { exact: true })).toBeVisible();
    await expect(page.getByLabel('Serve & return (1–2)*, Total: 4', { exact: true })).toBeVisible();
    await page.screenshot({ path: path.join(output, 'event-overview.png') });
    await button('Show match results').click();
    await expect(page.getByText('vs Jamie', { exact: true })).toBeVisible();
    await button('Show report filters').click();
    await button('Custom period').click();
    const from = page.getByRole('textbox', { name: 'From (YYYY-MM-DD)' });
    await from.fill('2026-11-01');
    await page.getByRole('textbox', { name: 'To (YYYY-MM-DD)' }).fill('2026-11-30');
    await button('Hide report filters').click();
    await page.getByTestId('event-result-rate').click();
    await expect(page.getByRole('heading', { name: 'Match report' })).toBeVisible();
    await button('Event stats').click();
    await expect(page.getByTestId('event-result-rate')).toBeVisible();
    await page.screenshot({ path: path.join(output, 'event-return.png') });
    await button('Show report filters').click();
    await expect(from).toHaveValue('2026-11-01');
    await expect(button('Custom period')).toHaveAttribute('aria-pressed', 'true');
    await button('Hide report filters').click();
    console.log('PASS Opening a result goes directly to Report and returns to the same event, custom dates and expanded results');
    await button('PDF report').click();
    await button('Share PDF').click();
    await expect.poll(() => page.evaluate(() => window.sharedPDF)).toEqual({ name: 'Alex-Practice-event-report.pdf', header: '%PDF-' });
    await button('PDF report').click();
    const eventReport = await pdf('event', button('Download PDF'));
    assert.doesNotMatch(eventReport, /Great fighting spirit|frustration|Disputed calls/);
    await button('PDF report').click();
    await expect(insights).toHaveCount(0);
    await expect(momentum).toHaveCount(0);
    await expect(observations).not.toBeChecked();
    await observations.click();
    const eventWithNotes = await pdf('event-with-observations', button('Download PDF'));
    assert.match(eventWithNotes, /Great fighting spirit/);
    assert.match(eventWithNotes, /Disputed calls/);
    assert.doesNotMatch(eventWithNotes, /Worked on consistency|Aim <deep>/);
    console.log('PASS Optional personal observations apply per file and event PDFs never include written notes');
    assert.match(eventReport, /EVENT REPORT/);
    assert.match(eventReport, /Match results .*Jamie .*In progress 40/);
    assert.match(eventReport, /Opponents returning by stroke/);
    assert.match(eventReport, /Event totals Metric Alex Opponents Points won 20 20 Aces 1 Not recorded Double faults 1 Not recorded Return winners Not recorded 1/);
    assert.match(eventReport, /Total 19 3 0 17 0 1/);
    assert.doesNotMatch(eventReport, /Worked on consistency|Aim <deep>/);
    assert.match(eventReport, /58% *\(23\/40\)/);
    assert.equal(combined.match(/Points by serve/g)?.length, 2);
    assert.doesNotMatch(detailed, /Points by serve/);
    for (const text of [summary, sets, combined, eventReport]) {
      assert.match(text, /Own 1st serve 52\.2% \(12\/23\) 47\.8% \(11\/23\)/);
      assert.match(text, /Own 2nd serve 47\.1% \(8\/17\) 52\.9% \(9\/17\)/);
      assert.match(text, /First 16 1 0 0 17 First % 94.1% 5.9% 0% 0% Second 0 0 1 0 1/);
      assert.match(text, /Normal \(5-10\) 1 1 50% 2 5%/);
      assert.match(text, /Serve & return \(1-2\)\* 2 2 50% 4 10% Short \(3-4\) 0 0/);
      assert.match(text, /Total 20 20 50% 40 100% \* Includes aces, double faults, missed returns and return winners\./);
      assert.match(text, /Unknown rally length 17 17 50% 34 85% Total 20 20 50% 40 100%/);
      assert.match(text, /Backhand 0 0 0 2 2 66\.7% Serve 0 0 1 0 1 33\.3% Total 0 0 1 2 3 100% % by type 0% 0% 33\.3% 66\.7%/);
    }
    assert.equal(combined.match(/Points by rally length/g)?.length, 2);
    assert.match(detailed, /First serve fault \(wide\)/);
    assert.match(detailed, /Second serve fault \(in the net\)/);
    assert.doesNotMatch(detailed, /Serve faults by type/);
    assert.match(detailed, /Unforced error · Unknown/);
    console.log('PASS Rally outcomes and error locations are included in match, set and event reports');
    console.log('PASS Match, set and event PDFs agree with on-screen statistics for 23/40');
    await page.reload();
    await button('Settings').click();
    const patternPick = page.waitForEvent('filechooser');
    await button('Restore backup').click();
    await (await patternPick).setFiles({ name: 'patterns.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(patternFixture())) });
    await button('Import new records').click();
    await button('Robin').click();
    await button('Player performance').click();
    await button('Behaviour').click();
    const id = key => page.getByTestId(key);
    await expect(id('behaviour-insight-losses-calming')).toContainText('100% (80/80)');
    await id('patterns-previous').click();
    await expect(id('behaviour-insight-losses-reset')).toContainText('0% (0/80)');
    await page.screenshot({ path: path.join(output, 'behaviour-insights.png') });
    await id('behaviour-insight-losses-reset').click();
    await expect(id('comparison-recorded')).toContainText('80/80');
    await button('Close behaviour patterns').click();
    const findings = id('pdf-behaviour-insights');
    await id('behaviour-pdf-export').click();
    await expect(findings).not.toBeChecked();
    await findings.click();
    const insightsOnly = await pdf('behaviour-insights', button('Download PDF'));
    assert.match(insightsOnly, /Previous completed matches.*Behaviour insights · Robin.*Positive reset.*80\/80/);
    const excluded = /Angry outburst|Private note|Worked on consistency|Uses calming technique/;
    assert.doesNotMatch(insightsOnly, excluded);
    assert.doesNotMatch(insightsOnly, /Behaviour analysis|With tag/);
    await id('behaviour-pdf-export').click();
    await expect(findings).not.toBeChecked();
    const plain = await pdf('behaviour-private', button('Download PDF'));
    assert.doesNotMatch(plain, /Behaviour analysis|Behaviour insights|Positive reset|Angry outburst/);
    await id('behaviour-pdf-export').click();
    await analysis.click();
    await findings.click();
    const both = await pdf('behaviour-both', button('Download PDF'));
    assert.match(both, /Behaviour analysis · Robin.*Behaviour insights.*With tag.*Without tag.*Positive reset.*80\/80/);
    assert.doesNotMatch(both, excluded);
    await id('behaviour-insight-losses-reset').click();
    await id('pattern-match-patterns-9').click();
    await button('Close incident analysis').click();
    await expect(id('behaviour-insight-losses-reset')).toContainText('100% (8/8)');
    await button('PDF report').click();
    await expect(findings).not.toBeChecked();
    await expect(analysis).not.toBeChecked();
    await findings.click();
    const matchInsight = await pdf('behaviour-match', button(/^Match stats summary\./));
    assert.match(matchInsight, /Behaviour insights · Robin.*Positive reset.*100% \(8\/8\)/);
    assert.doesNotMatch(matchInsight, excluded);
    console.log('PASS Selected behaviour window, insight drill-down and independent PDF privacy controls');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
