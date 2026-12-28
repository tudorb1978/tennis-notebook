const assert = require('node:assert/strict');
const pw = process.env.PLAYWRIGHT_MODULE || 'playwright';
const { chromium } = require(pw);
const { expect } = require(pw + '/test');
const { emptyDraft } = require('../../src/storage/model.ts');
const { presets } = require('../../src/domain/presets.ts');

function season() {
  const createdAt = '2026-11-04T10:00:00.000Z';
  const players = [{ id: 'a', name: 'Alex', createdAt }, { id: 'b', name: 'Sam', createdAt }];
  const matches = Array.from({ length: 250 }, (_, i) => {
    const player = players[i % 2];
    return {
      id: 'game-' + i, schemaVersion: 1, revision: 1, createdAt: new Date(Date.parse(createdAt) - 1000 * i).toISOString(), updatedAt: createdAt, date: '2026-11-04',
      group: 'Practice', venue: '', round: '', surface: '', conditions: '', mode: 'score',
      players: [{ id: player.id, name: player.name }, { id: null, name: 'Opponent ' + i }],
      format: presets['fast4-single'], firstServer: 0, draft: emptyDraft(),
      events: [{ type: 'point', id: 'p', input: { type: 'winner-only', winner: 0 } },
        ...(i === 248 ? [{ type: 'lifecycle', id: 'pause', action: { type: 'suspend' } }] : [])],
    };
  });
  return { application: 'tennis-tracker', schemaVersion: 1, exportedAt: createdAt, players, matches };
}

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_EXECUTABLE, args: ['--no-sandbox'] });
  try {
    const page = await browser.newPage({ viewport: { width: 360, height: 800 } });
    const { button, points } = require('./recordingFixture.cjs')(() => page);
    await page.goto(process.env.APP_URL || 'http://localhost:8093');
    await button('Settings').click();
    const pick = page.waitForEvent('filechooser');
    await button('Restore backup').click();
    await (await pick).setFiles({ name: 'season.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(season())) });
    await button('Import new records').click();
    const list = page.getByTestId('library-list');
    const cards = list.locator('[data-testid^="match-card-"]');
    await expect(cards.first()).toBeVisible();
    assert.ok(await cards.count() < 100, 'The entire season should not mount at once');
    await button('Event performance').click();
    await expect(page.getByTestId('performance-pdf-export')).toHaveCount(0);
    await expect(page.getByText('Choose a player to see their full event report.')).toBeVisible();
    await button('Alex').click();
    await expect(page.getByTestId('player-report-results')).toContainText('Alex');
    await button('Sam').click();
    await expect(page.getByTestId('player-report-results')).toContainText('Sam');
    await button('Alex').click();
    await button('Show match results').click();
    const paused = page.getByTestId('event-result-game-248');
    await expect(paused).toContainText('Paused');
    await paused.scrollIntoViewIfNeeded();
    await paused.click();
    await expect(page.getByRole('heading', { name: 'Match report' })).toBeVisible();
    await expect(page.getByText('Match paused', { exact: true })).toBeVisible();
    await button('Event stats').click();
    await expect(paused).toBeInViewport();
    await expect(paused).toContainText('Paused');
    console.log('PASS Shared events switch player directly and return to the paused result without resuming');
    await page.getByTestId('back-to-matches').click();
    await page.getByTestId('library-search').click();
    const search = page.getByRole('textbox', { name: 'Search matches' });
    await search.fill('opponent 249');
    await expect(cards).toHaveCount(1);
    await expect(search).toBeFocused();
    await button('Event performance').click();
    await expect(page.getByTestId('player-report-results')).toContainText('Sam');
    await expect(page.getByText('125 matches · 125 recorded points')).toBeVisible();
    await expect(page.getByLabel('Sam, Aces: not recorded', { exact: true })).toBeVisible();
    const eventPDF = page.waitForEvent('download');
    await button('PDF report').click();
    await button('Download PDF').click();
    assert.equal((await eventPDF).suggestedFilename(), 'Sam-Practice-event-report.pdf');
    await page.getByTestId('back-to-matches').click();
    await expect(search).toHaveValue('opponent 249');
    await expect(cards).toHaveCount(1);
    console.log('PASS Shared events ask for a player and a single search result opens that player’s whole event');
    await button('Alex').click();
    await expect(cards).toHaveCount(0);
    await expect(page.getByText('No matches found. Try another search.')).toBeVisible();
    await button('Sam').click();
    await expect(cards).toHaveCount(1);
    await button('Close search').click();
    await expect(cards.nth(1)).toBeVisible();
    await expect(cards.first()).toContainText('Sam vs');
    await page.mouse.move(150, 620);
    await expect.poll(async () => {
      await page.mouse.wheel(0, 1700);
      return page.getByTestId('match-card-game-249').count();
    }, { timeout: 12000, intervals: [100] }).toBe(1);
    await page.getByTestId('match-card-game-249').click();
    await points('15', '0');
    await page.getByTestId('point-winner-0').click();
    await points('30', '0');
    await page.getByTestId('back-to-matches').click();
    await expect(button('Sam')).toHaveAttribute('aria-pressed', 'true');
    await expect(cards.first()).toContainText('Sam vs');
    await expect(button('Open recent match, Sam vs Opponent 249')).toBeInViewport({ ratio: 1 });
    console.log('PASS A filtered 250-match event opens its last row and preserves the filter after recording');
    await page.getByTestId('library-search').click();
    await search.fill('opponent 249');
    await page.getByTestId('new-match').click();
    await button('Alex').click();
    await page.getByTestId('opponent-name').fill('Casey');
    await page.getByTestId('save-match').click();
    await expect(button('Alex')).toHaveAttribute('aria-pressed', 'true');
    await expect(search).toHaveCount(0);
    await expect(button('Alex vs Casey, Not started')).toBeVisible();
    await expect(button('Start saved match')).toBeInViewport({ ratio: 1 });
    console.log('PASS Creating a match for another player removes incompatible filters');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
