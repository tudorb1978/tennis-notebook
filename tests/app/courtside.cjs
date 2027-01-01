const path = require('node:path');
const pw = process.env.PLAYWRIGHT_MODULE || 'playwright';
const { chromium } = require(pw);
const { expect } = require(pw + '/test');

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_EXECUTABLE, args: ['--no-sandbox'] });
  const page = await browser.newPage({ viewport: { width: 360, height: 740 }, hasTouch: true });
  const { button, points, idle } = require('./recordingFixture.cjs')(() => page);
  const id = name => page.getByTestId(name);
  const tap = async name => { await id(name).tap(); await idle(); };
  const capture = name => page.screenshot({ path: path.join(process.env.TEST_OUTPUT || '/tmp', 'court-' + name + '.png') });
  const player = 'Stefan Alexander';
  const opponent = 'Harry Montgomery';
  // A visible element can still be covered by the footer or clipped by
  // the scroll view. Inspect all four corners before any automatic scrolling.
  async function checkTargets(selector, expected) {
    const targets = page.locator(selector);
    await expect(targets).toHaveCount(expected);
    const clipped = await targets.evaluateAll(nodes => nodes.flatMap(node => {
      const { left, right, top, bottom, height, width } = node.getBoundingClientRect();
      const exposed = [left + 6, right - 6].every(x => [top + 6, bottom - 6].every(y => {
        const hit = document.elementFromPoint(x, y);
        return hit && node.contains(hit);
      }));
      return height >= 48 && width >= 48 && exposed ? [] : [node.dataset.testid];
    }));
    expect(clipped).toEqual([]);
  }
  try {
    await page.goto(process.env.APP_URL || 'http://localhost:8093');
    await tap('new-match');
    await tap('save-match');
    await expect(id('new-player-name')).toBeFocused();
    await id('new-player-name').fill(player);
    await tap('save-match');
    await expect(id('opponent-name')).toBeFocused();
    await expect(id('unknown-opponent')).toBeInViewport();
    await capture('validation');
    await tap('unknown-opponent');
    await expect(id('opponent-name')).toHaveValue('Opponent');
    await button('Date, event and conditions').tap();
    const date = page.getByRole('textbox', { name: 'Date (YYYY-MM-DD)' });
    await date.fill('2026-02-30');
    await button('Hide event and conditions').tap();
    await tap('save-match');
    await expect(date).toBeFocused();
    await date.fill('2026-02-28');
    await tap('recording-depth-detailed');
    await tap('save-match');
    await expect(button('Start saved match')).toBeInViewport({ ratio: 1 });
    await capture('saved');
    await button('Edit saved match details').tap();
    await id('edit-opponent-name').fill(opponent);
    await button('Save match details').tap();
    await expect(button(player + ' vs ' + opponent + ', Not started')).toBeVisible();
    await button('Start saved match').tap();
    await tap('first-server-0');
    await tap('start-match');
    await points('0', '0');
    console.log('PASS Missing names receive focus. A temporary opponent can be renamed and the saved match started directly');

    await button('Pause').tap();
    await expect(id('undo')).toHaveText('Undo pause');
    await button('Resume recording').tap();
    await expect(id('undo')).toHaveText('Undo resume');
    await tap('toggle-point-server');
    await expect(id('undo')).toHaveText('Undo switch');
    await tap('undo');
    await tap('first-in');
    await expect(button('Skip return')).toBeVisible();
    await expect(id('return-winner-unknown')).toHaveText('Stroke unknown');
    await capture('return');
    await checkTargets('[data-testid^="missed-"],[data-testid^="return-winner-"],[data-testid^="return-in-"],[data-testid="skip-service-detail"]', 16);
    await tap('return-in-forehand');
    await tap('point-winner-0');
    const normal = await id('shot-1-forced-error-backhand').boundingBox();
    await tap('shot-0-winner-backhand');
    await points('15', '0');
    await expect(id('undo')).toHaveText('Undo point');
    await button('Point details').tap();
    await tap('rally-11-15');
    await tap('save-point-extras');
    await expect(id('previous-note-preview')).toHaveCount(0);
    await button('Add notes').tap();
    const field = page.getByPlaceholder('What stood out?');
    await expect(field).toBeFocused();
    const note = 'Kept moving.\nChanged direction after the long cross-court exchange. Looked much more relaxed.';
    await field.fill(note);
    await tap('save-point-notes');
    const preview = id('previous-note-preview');
    await expect(preview).toHaveText(note.replace('\n', ' '));
    await expect(preview).toHaveCSS('text-overflow', 'ellipsis');
    expect((await preview.boundingBox()).height).toBeLessThanOrEqual(20);
    await capture('point-note-preview');
    await button('Point details').tap();
    await expect(id('rally-11-15')).toHaveAttribute('aria-pressed', 'true');
    await tap('rally-16-20');
    await tap('save-point-extras');
    await button('Edit notes').tap();
    await expect(field).toHaveValue(note);
    await tap('save-point-notes');
    await expect(id('undo')).toHaveText('Undo details');
    await button('Edit notes').tap();
    await field.fill('');
    await tap('save-point-notes');
    await expect(preview).toHaveCount(0);
    await expect(id('undo')).toHaveText('Undo notes');
    await tap('undo');
    await expect(preview).toBeVisible();
    await expect(id('undo')).toHaveText('Undo details');
    await tap('undo');
    await tap('undo');
    await expect(preview).toHaveCount(0);
    await tap('undo');
    await points('15', '0');
    await expect(id('undo')).toHaveText('Undo point');
    console.log('PASS Undo identifies the current action and removing a point note keeps the point');

    await button('Adjust score').tap();
    await page.getByRole('textbox', { name: opponent + ' games' }).fill('3');
    await button(player + ' points · 40').tap();
    await button(opponent + ' points · 40').tap();
    await tap('apply-correction');
    await expect(id('undo')).toHaveText('Undo score');
    await tap('confirm-server-0');
    await expect(id('point-stakes-1')).toHaveAccessibleName(opponent + ' · Match point · Break point');
    await tap('first-in');
    await tap('return-in-backhand');
    await tap('point-winner-0');
    const target = id('shot-1-forced-error-backhand');
    await expect(target).toBeVisible();
    expect((await target.boundingBox()).y).toEqual(normal.y);
    for (const [width, height] of [[360, 740], [360, 800], [390, 844], [412, 915]]) {
      await page.setViewportSize({ width, height });
      await capture(String(height));
      await checkTargets('[data-testid^="shot-"],[data-testid^="more-shots-"],[data-testid="skip-last-shot"]', 10);
      await expect(id('match-clock')).toBeInViewport();
      await expect(id('point-stakes-1')).toBeInViewport();
    }
    console.log('PASS Filtered shot buttons and the skip action fit at phone sizes under pressure with long names');

    // A short screen needs scrolling. Keep every action wide enough to tap and
    // distinguish the repeated stroke buttons without relying on their colours.
    await page.setViewportSize({ width: 320, height: 640 });
    const shots = page.locator('[data-testid^="shot-"],[data-testid^="more-shots-"],[data-testid="skip-last-shot"]');
    await expect(shots).toHaveCount(10);
    await expect.poll(() => shots.evaluateAll(nodes => nodes.map(node => {
      const { left, right, width, height } = node.getBoundingClientRect();
      if (left < 0 || right > window.innerWidth || width < 48 || height < 48) return node.dataset.testid;
      return null;
    }).filter(Boolean))).toEqual([]);
    const names = await shots.evaluateAll(nodes => nodes.map(node => {
      return node.getAttribute('aria-label');
    }));
    expect(names.every(Boolean)).toBe(true);
    expect(new Set(names).size).toBe(10);
    await expect(target).toHaveAccessibleName(opponent + ' Forced error Backhand');
    await tap('shot-1-forced-error-backhand');
    await points('0', '0');
    console.log('PASS A small screen keeps all shot choices distinct and allows a lower row to score a point');
  } catch (error) {
    await capture('failure');
    throw error;
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
