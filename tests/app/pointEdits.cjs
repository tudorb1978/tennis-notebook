const path = require('node:path');
const pw = process.env.PLAYWRIGHT_MODULE || 'playwright';
const { chromium } = require(pw);
const { expect } = require(pw + '/test');

(async () => {
  const browser = await chromium.launch({
    headless: true, executablePath: process.env.CHROME_EXECUTABLE, args: ['--no-sandbox'],
  });
  const page = await browser.newPage({ viewport: { width: 360, height: 800 } });
  const id = name => page.getByTestId(name);
  const button = name => page.getByRole('button', { name, exact: true });
  const tap = async target => {
    await target.click();
    await expect(page.getByText('Saving…', { exact: true })).toHaveCount(0);
  };
  const choice = (label, name) => page.getByText(label, { exact: true }).locator('..')
    .getByRole('button', { name, exact: true });
  const score = async (a, b) => {
    await expect(page.locator('[data-testid^="score-0-"]').last()).toHaveText(a);
    await expect(page.locator('[data-testid^="score-1-"]').last()).toHaveText(b);
  };
  const winnerOnly = async name => {
    await tap(button('Edit point'));
    await tap(choice('Recorded outcome', 'Point winner only'));
    await expect(choice('Awarded point to', name)).toHaveAttribute('aria-pressed', 'true');
    await tap(id('save-point-details'));
    await expect(id('save-point-details')).toHaveCount(0);
  };
  const capture = name => page.screenshot({ path: path.join(process.env.TEST_OUTPUT || '/tmp', name + '.png') });
  try {
    await page.goto(process.env.APP_URL || 'http://localhost:8093', { waitUntil: 'domcontentloaded' });
    await tap(id('new-match'));
    await id('new-player-name').fill('Alex');
    await id('opponent-name').fill('Jamie');
    await tap(id('fast4-match-tiebreak'));
    await tap(id('recording-depth-detailed'));
    await expect(page.getByRole('checkbox')).toHaveCount(3);
    await expect(id('extra-serveFaults')).not.toBeChecked();
    await tap(id('recording-depth-endings'));
    await expect(id('extra-serveFaults')).toHaveCount(0);
    await expect(page.getByRole('checkbox')).toHaveCount(2);
    await tap(id('recording-depth-score'));
    await expect(page.getByRole('checkbox')).toHaveCount(0);
    await tap(id('recording-depth-detailed'));
    await tap(id('save-match'));
    await tap(button('Alex vs Jamie, Not started'));
    await tap(button('Start match'));
    await tap(id('first-server-0'));
    await tap(id('start-match'));

    await tap(id('second-in'));
    await tap(id('return-winner-backhand'));
    await score('0', '15');
    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(page.getByText('Jamie · Return winner · Backhand', { exact: true })).toBeVisible();
    await tap(button('Edit point'));
    await expect(choice('Return result', 'Return winner')).toHaveAttribute('aria-pressed', 'true');
    await expect(choice('Return stroke', 'Backhand')).toHaveAttribute('aria-pressed', 'true');
    await tap(choice('Stroke', 'Forehand'));
    await expect(choice('Return stroke', 'Forehand')).toHaveAttribute('aria-pressed', 'true');
    await tap(id('save-point-details'));
    await expect(page.getByText('Jamie · Return winner · Forehand', { exact: true })).toBeVisible();
    await tap(id('undo'));
    await tap(id('undo'));
    await score('0', '0');
    await tap(id('toggle-point-server'));
    await tap(id('first-in'));
    await tap(id('return-winner-unknown'));
    await score('15', '0');
    await expect(page.getByText('Alex · Return winner · Not sure', { exact: true })).toBeVisible();
    await tap(id('undo'));
    await tap(id('undo'));
    await score('0', '0');
    console.log('PASS Return winners save for either receiver, survive reload and support edits and undo');

    await tap(id('recording-mode'));
    await tap(id('extra-serveFaults'));
    await tap(id('extra-errorDirection'));
    await tap(id('save-recording'));
    await capture('serve-fault-types');
    await expect(id('first-fault-lack-of-effort')).toHaveCount(0);
    await tap(id('first-fault-complete-miss'));
    await expect(id('second-fault-lack-of-effort')).toHaveCount(0);
    await tap(id('second-fault-complete-miss'));
    await score('0', '15');
    await tap(button('Edit notes'));
    await expect(id('error-lack-of-effort')).toHaveCount(0);
    await expect(id('error-complete-miss')).toHaveAttribute('aria-pressed', 'true');
    await tap(button('Cancel'));
    await tap(button('Edit point'));
    for (const attempt of ['First', 'Second']) {
      await expect(choice(attempt + ' serve fault type', 'Complete miss')).toHaveAttribute('aria-pressed', 'true');
      await expect(choice(attempt + ' serve fault type', 'Lack of effort')).toHaveCount(0);
    }
    await tap(button('Cancel'));
    await tap(id('undo'));
    await score('0', '0');
    await tap(id('first-fault-wide'));
    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(page.getByText('First serve fault · Wide')).toBeVisible();
    await tap(id('second-fault-net'));
    await score('0', '15');
    await expect(id('error-net')).toHaveCount(0);
    await tap(id('second-ace'));
    await score('15', '15');
    await tap(id('first-fault-long'));
    await tap(id('second-in'));
    await expect(id('reference-serve')).toContainText('First fault · Long');
    await tap(button('Edit serve'));
    await tap(id('first-ace'));
    await score('30', '15');
    await tap(id('toggle-point-server'));
    await expect(id('first-fault-wide')).toHaveCount(0);
    await tap(id('second-double-fault'));
    await score('40', '15');
    await tap(id('tab-report'));
    for (const label of ['First, Wide: 1', 'First, Unknown: 1', 'First, Long: 0', 'Second, Net: 1', 'Serve, Net: 1']) {
      await expect(page.getByLabel(label, { exact: true })).toBeVisible();
    }
    await page.getByText('Serve faults by type').scrollIntoViewIfNeeded();
    await capture('serve-fault-stats');
    console.log('PASS Serve fault directions survive reload, shortcuts, corrections and opponent service');
    await tap(id('tab-record'));
    for (let i = 0; i < 5; i++) await tap(id('undo'));
    await score('0', '0');
    await tap(id('recording-mode'));
    await tap(id('extra-serveFaults'));
    await tap(id('extra-errorDirection'));
    await tap(id('save-recording'));

    await tap(id('first-in'));
    await tap(id('return-in-backhand'));
    await tap(button('Edit return'));
    await expect(id('reference-serve')).toContainText('First serve in');
    await tap(id('return-in-forehand'));
    await expect(id('reference-return')).toContainText('Return in · Forehand');
    await tap(button('Edit serve'));
    await expect(id('first-in')).toBeVisible();
    await tap(id('second-in'));
    await expect(id('reference-serve')).toContainText('Fault · Second serve in');
    await expect(id('reference-return')).toHaveCount(0);
    await tap(id('skip-service-detail'));
    await expect(id('reference-return')).toContainText('Return unknown');
    await expect(id('point-number')).toHaveText('POINT 1');
    await score('0', '0');
    await tap(button('Edit serve'));
    console.log('PASS Progress shortcuts correct serve and return without scoring a point');

    await tap(id('skip-to-last-shot'));
    await expect(id('undo')).toHaveCount(0);
    await tap(button('Edit return'));
    await expect(id('return-in-forehand')).toBeVisible();
    await tap(id('reference-serve'));
    await tap(id('first-fault'));
    await tap(id('skip-to-last-shot'));
    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(id('reference-serve')).toContainText('Fault');
    await tap(id('reference-return'));
    await capture('return-options');
    await expect(id('skip-service-detail')).toBeInViewport({ ratio: 1 });
    await tap(id('return-in-backhand'));
    await tap(id('point-winner-1'));
    await expect(id('shot-1-winner-forehand')).toBeInViewport({ ratio: 1 });
    await tap(id('reference-return'));
    await expect(id('missed-unforced-error-forehand')).toHaveCSS('background-color', 'rgb(255, 217, 213)');
    await tap(id('missed-unforced-error-forehand'));
    await expect(page.getByText('Jamie · Unforced error · Forehand', { exact: true })).toBeVisible();
    await score('15', '0');
    await expect(id('point-number')).toHaveText('POINT 2');
    await tap(id('first-fault'));
    await expect(id('service-step-second-serve')).toBeVisible();
    for (const tab of ['history', 'report']) {
      await tap(id('tab-' + tab));
      await expect(id('undo')).toHaveCount(0);
    }
    await tap(id('tab-record'));
    await tap(id('service-back'));
    await expect(id('first-in')).toBeVisible();
    await score('15', '0');
    await tap(id('undo'));
    await score('0', '0');
    console.log('PASS Skipping, reloading and correcting a draft before saving a single point');

    await tap(id('first-fault'));
    await tap(id('second-in'));
    await tap(button('Edit serve'));
    await tap(id('second-double-fault'));
    await score('0', '15');
    await winnerOnly('Jamie');
    await score('0', '15');
    await tap(id('undo'));
    await tap(id('undo'));
    await score('0', '0');
    for (const step of ['first-in', 'missed-forced-error-backhand']) await tap(id(step));
    await score('15', '0');
    await winnerOnly('Alex');
    await score('15', '0');
    await tap(button('Edit point'));
    await expect(choice('Return result', 'Missed')).toHaveAttribute('aria-pressed', 'true');
    await tap(button('Cancel'));
    console.log('PASS Correcting a serve to a double fault and removing shot details keep the correct point winner');

    for (const step of ['skip-service-detail', 'skip-service-detail', 'point-winner-0', 'shot-0-winner-forehand']) await tap(id(step));
    await tap(button('Edit point'));
    await tap(choice('Awarded point to', 'Jamie'));
    await tap(choice('Ending', 'Forced error'));
    await expect(choice('Stroke', 'Serve')).toHaveCount(0);
    await tap(choice('Ending', 'Unforced error'));
    await tap(choice('Stroke', 'Serve'));
    await tap(id('save-point-details'));
    await score('15', '15');
    await expect(page.getByText('Alex · Double fault · Serve', { exact: true })).toBeVisible();
    await tap(id('undo'));
    await score('30', '0');
    console.log('PASS Edited serve errors use the same stroke options and double fault outcome as live entry');

    for (const step of ['first-in', 'return-in-forehand', 'recording-mode']) await tap(id(step));
    await tap(button('Point winner'));
    await expect(page.getByRole('checkbox')).toHaveCount(0);
    await tap(id('save-recording'));
    await tap(id('point-winner-1'));
    await score('30', '15');
    await tap(button('Edit point'));
    await expect(choice('First serve', 'In')).toHaveAttribute('aria-pressed', 'true');
    await expect(choice('Return result', 'In')).toHaveAttribute('aria-pressed', 'true');
    await expect(choice('Return stroke', 'Forehand')).toHaveAttribute('aria-pressed', 'true');
    await tap(button('Cancel'));
    await tap(id('undo'));
    await score('30', '0');
    console.log('PASS Changing modes keeps the recorded serve and successful return stroke');

    // Alex wins the first set 4–0. Jamie then wins the first point of set two.
    for (let i = 2; i < 16; i++) {
      if (i > 2) await page.waitForTimeout(320); // Separate deliberate taps from an accidental double tap.
      await tap(id('point-winner-0'));
    }
    await expect(id('confirm-server')).toContainText('Start of set 2');
    await tap(id('confirm-server-0'));
    await tap(id('point-winner-1'));
    await score('0', '15');
    await tap(id('tab-history'));
    await tap(button('Edit point').nth(1));
    await tap(choice('Awarded point to', 'Jamie'));
    await tap(id('save-point-details'));
    await expect(page.getByText(/Point 17 moves from game 1 of set 2 to game 4 of set 1/)).toBeVisible();
    await expect(page.getByText(/3–0 · Points 40–30/)).toBeVisible();
    await capture('score-change');
    await tap(button('Back to edit'));
    await expect(choice('Awarded point to', 'Jamie')).toHaveAttribute('aria-pressed', 'true');
    await tap(button('Cancel'));
    await expect(page.getByText('Point 17 · Set 2', { exact: true })).toBeVisible();
    await tap(button('Edit point').nth(1));
    await tap(choice('Awarded point to', 'Jamie'));
    await tap(id('save-point-details'));
    await tap(button('Confirm score change'));
    await expect(page.getByText('Point 17 · Set 1', { exact: true })).toBeVisible();
    await page.reload({ waitUntil: 'domcontentloaded' });
    await score('40', '30');
    await tap(id('undo'));
    await score('0', '15');
    console.log('PASS Set-boundary edits preview, cancel, confirm, persist and undo correctly');

    const customReason = page.getByRole('textbox', { name: 'Other reason (optional)' });
    const reasons = ['Different score on court', 'Dispute / referee decision', 'I made a mistake', 'Other'];
    for (const reason of reasons) {
      await tap(button('Adjust score'));
      await expect(button(reasons[0])).toHaveAttribute('aria-pressed', 'true');
      await expect(customReason).toHaveCount(0);
      await tap(button('Other'));
      await customReason.fill(reason === 'Other' ? '   ' : 'Unused explanation');
      if (reason !== 'Other') {
        await tap(button(reason));
        await expect(customReason).toHaveCount(0);
      }
      await tap(button('Apply adjustment'));
      await tap(id('confirm-server-0'));
    }
    await tap(button('Adjust score'));
    await tap(button('Other'));
    await customReason.fill('  Missed two points  ');
    await capture('adjustment-reasons');
    await tap(button('Apply adjustment'));
    await expect(button('Apply adjustment')).toHaveCount(0);
    await tap(id('confirm-server-0'));
    await page.reload({ waitUntil: 'domcontentloaded' });
    await tap(id('tab-history'));
    for (const reason of [...reasons, 'Missed two points']) {
      await expect(page.getByText('Score adjustment · ' + reason, { exact: true })).toBeVisible();
    }
    console.log('PASS Score adjustments save the selected reason or optional custom text in history');

    await tap(id('tab-record'));
    await tap(id('recording-mode'));
    await tap(button('Point winner & last shot'));
    await tap(id('extra-rallyLength'));
    await tap(id('extra-errorDirection'));
    await capture('recording-options');
    await tap(id('save-recording'));
    await tap(id('point-winner-1'));
    await tap(id('shot-0-unforced-error-forehand'));
    await expect(button('Save without details')).toBeVisible();
    await tap(id('error-complete-miss'));
    await expect(id('error-complete-miss')).toHaveAttribute('aria-pressed', 'true');
    await tap(id('error-lack-of-effort'));
    await expect(id('error-lack-of-effort')).toHaveAttribute('aria-pressed', 'true');
    await expect(id('error-complete-miss')).toHaveAttribute('aria-pressed', 'false');
    await tap(id('error-lack-of-effort'));
    await expect(page.locator('[data-testid^="skip-"][role="checkbox"]')).toHaveCount(2);
    expect((await id('error-wide').boundingBox()).y).toBeLessThan((await id('rally-under-5').boundingBox()).y);
    await tap(id('skip-errorDirection'));
    await capture('optional-details');
    await tap(id('rally-11-15'));
    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(id('skip-errorDirection')).toBeChecked();
    await expect(id('rally-11-15')).toHaveAttribute('aria-pressed', 'true');
    await score('0', '15');
    await tap(id('error-wide'));
    await score('0', '30');
    await tap(id('point-winner-0'));
    await tap(id('shot-1-unforced-error-forehand'));
    await expect(id('error-wide')).toHaveCount(0);
    await tap(id('rally-11-15'));
    await score('15', '30');
    await tap(id('point-winner-1'));
    await tap(id('shot-0-forced-error-backhand'));
    await expect(id('error-wide')).toHaveCount(0);
    await tap(button('Back'));
    await score('15', '30');
    await tap(button('Edit winner'));
    await tap(id('point-winner-0'));
    await tap(id('shot-0-winner-forehand'));
    await tap(button('Save without details'));
    await score('30', '30');
    await tap(id('tab-report'));
    await expect(page.getByLabel('Long (11–15), Win %: 50%', { exact: true })).toBeVisible();
    await expect(page.getByLabel('Forehand, Wide: 1', { exact: true })).toBeVisible();
    await page.getByText('Points by rally length', { exact: true }).scrollIntoViewIfNeeded();
    await capture('point-statistics');
    await tap(id('tab-record'));
    await tap(id('point-winner-1'));
    await tap(id('shot-0-unforced-error-forehand'));
    await expect(id('skip-rallyLength')).toBeVisible();
    await expect(id('error-wide')).toHaveCount(0);
    await tap(id('skip-rallyLength'));
    await tap(button('Save without details'));
    await score('30', '40');
    await page.reload({ waitUntil: 'domcontentloaded' });
    await tap(id('point-winner-0'));
    await tap(id('shot-0-winner-forehand'));
    await score('40', '40');
    await tap(id('recording-mode'));
    await expect(id('extra-errorDirection')).not.toBeChecked();
    await expect(id('extra-rallyLength')).not.toBeChecked();
    await tap(id('extra-errorDirection'));
    await tap(id('save-recording'));
    await tap(id('point-winner-1'));
    await tap(id('shot-0-unforced-error-forehand'));
    await expect(id('error-net')).toBeVisible();
    await expect(id('skip-rallyLength')).toHaveCount(0);
    await tap(id('skip-errorDirection'));
    await tap(button('Back'));
    await tap(id('recording-mode'));
    await expect(id('extra-errorDirection')).toBeChecked();
    await tap(id('extra-rallyLength'));
    await tap(id('save-recording'));
    await expect(id('selected-winner')).toContainText('Jamie');
    await tap(id('shot-0-unforced-error-forehand'));
    await expect(id('skip-errorDirection')).not.toBeChecked();
    await expect(id('skip-rallyLength')).not.toBeChecked();
    await tap(id('error-unknown'));
    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(id('error-unknown')).toHaveAttribute('aria-pressed', 'true');
    await tap(id('rally-under-5'));
    await expect(id('error-unknown')).toHaveCount(0);
    await tap(id('tab-report'));
    await expect(page.getByLabel('Forehand, Unknown: 2', { exact: true })).toBeVisible();
    await expect(page.getByLabel('Forehand, Total: 3', { exact: true })).toBeVisible();
    console.log('PASS Unknown and skipped error types contribute to the forehand total');
    console.log('PASS Match-only skips are independent, survive restarts, cancel on Back and reset via Recording');
    console.log('PASS Optional rally and own error details survive reload, support skipping and feed the match report');
  } catch (error) {
    console.error((await page.locator('body').innerText()).slice(-1000));
    throw error;
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
