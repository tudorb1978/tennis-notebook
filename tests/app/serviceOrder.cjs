// Run against `npm run web -- --localhost --port 8093`.
// PLAYWRIGHT_MODULE and CHROME_EXECUTABLE can point to an existing local browser runtime.
const path=require('node:path');
const assert=require('node:assert/strict');
const pwName=process.env.PLAYWRIGHT_MODULE||'playwright';
const {chromium}=require(pwName);
const {expect}=require(pwName+'/test');
const base=process.env.APP_URL||'http://localhost:8093';
const output=process.env.TEST_OUTPUT||'/tmp';

(async()=>{
  const browser=await chromium.launch({headless:true,...(process.env.CHROME_EXECUTABLE?{executablePath:process.env.CHROME_EXECUTABLE}:{}),args:['--no-sandbox']});
  let context=await browser.newContext({viewport:{width:390,height:915},acceptDownloads:true});
  let page=await context.newPage();const errors=[];
  const wire=()=>{page.on('pageerror',e=>errors.push(e.message));page.on('console',message=>{if(message.type()==='error'&&/Unexpected text node|must be rendered within a <Text>/i.test(message.text()))errors.push(message.text());});};wire();
  const { button, points, pickWinner, serviceQuestion, openStart, correction, confirmServer, settingsBackup } = require('./recordingFixture.cjs')(() => page);
  try{
    await page.goto(base,{waitUntil:'domcontentloaded'});await button('Start recording your first match').click();
    await page.getByTestId('new-player-name').fill('Alex');await page.getByTestId('opponent-name').fill('Jamie');
    await page.getByTestId('fast4-match-tiebreak').click();await page.getByTestId('recording-depth-detailed').click();
    await page.getByTestId('save-match').click();await openStart('Jamie');
    await page.getByTestId('first-server-0').click();await page.getByTestId('start-match').click();await serviceQuestion('first-serve');
    const persistentToggle=page.getByTestId('toggle-point-server');
    const serviceStatus=async(name,switched=true)=>{
      const status=page.getByText(new RegExp(`^${name} serving(?: ·.*)?$`));
      await expect(status).toBeVisible();
      if(switched)await expect(status).toContainText('order switched');else await expect(status).not.toContainText('order switched');
      await expect(persistentToggle).toHaveAccessibleName(switched?'Switch server back to the original order':'Switch server for the rest of the match');
      await expect(persistentToggle).toHaveText('Switch server');
    };
    await serviceStatus('Alex',false);await persistentToggle.click();await serviceStatus('Jamie');
    for(const [index,score]of ['15','30','40','0'].entries()){
      await expect(page.getByTestId('first-in')).toHaveCSS('background-color','rgb(223, 235, 245)');
      if(index)await page.waitForTimeout(320); // Deliberate repeat, outside the double-tap guard.
      await page.getByTestId('first-ace').click();await points('0',score);
      if(index===1){
        await button('Pause').click();await expect(button('Resume recording')).toBeVisible();
        await page.reload({waitUntil:'domcontentloaded'});await expect(button('Resume recording')).toBeVisible();await points('0','30');
        await button('Resume recording').click();await serviceQuestion('first-serve');
      }
      await serviceStatus(index===3?'Alex':'Jamie');
    }
    await page.reload({waitUntil:'domcontentloaded'});await serviceStatus('Alex');
    await expect(page.getByTestId('first-in')).toHaveCSS('background-color','rgb(224, 242, 174)');
    await correction([0,0],[0,0],'Jamie','Alex');await serviceStatus('Jamie');
    await correction([0,0],[0,3],'Alex','Jamie');await serviceStatus('Alex',false);
    await expect(page.getByTestId('point-stakes-1')).toHaveAccessibleName('Jamie · Break point');
    await page.getByTestId('first-ace').click();await points('15','40');await serviceStatus('Alex',false);
    await page.getByTestId('tab-report').click();
    await expect(page.getByLabel('Jamie, Aces: 4',{exact:true})).toBeVisible();
    await expect(page.getByLabel('Alex, Aces: 1',{exact:true})).toBeVisible();
    await expect(page.getByLabel('Jamie, First serves in: 100% (4/4)',{exact:true})).toBeVisible();
    await expect(page.getByLabel('Alex, First serves in: 100% (1/1)',{exact:true})).toBeVisible();
    await expect(page.getByLabel('Jamie, Break points · Own chances: 0 won · 1 lost',{exact:true})).toBeVisible();
    await expect(page.getByLabel('Alex, Break points · Faced: 1 saved · 0 lost',{exact:true})).toBeVisible();
    await page.getByTestId('tab-record').click();
    await page.getByTestId('recording-mode').click();await button('Point winner').click();await button('Save settings').click();await serviceStatus('Alex',false);
    await correction([3,2],[0,3],'Jamie','Alex');
    await serviceStatus('Jamie',false);
    await pickWinner(1);
    await expect(page.getByTestId('confirm-server')).toContainText('Set 1 tie-break');
    await expect(page.getByRole('heading',{name:'Alex should serve next'})).toBeVisible();
    await expect(button('Yes, Alex is serving')).toBeVisible();
    await expect(button('They’ve switched serves. Jamie is serving')).toBeVisible();
    await button('Pause').click();
    await button('Resume recording').click();
    await confirmServer('Jamie','Set 1 tie-break');
    await serviceStatus('Jamie');
    await page.getByTestId('undo').click();
    await confirmServer('Jamie','Set 1 tie-break');
    const tieBreakServers=['Jamie','Alex','Alex','Jamie','Jamie','Alex','Alex'];
    for(const [index,name]of tieBreakServers.entries()){
      if(index)await page.waitForTimeout(320);
      await serviceStatus(name);await pickWinner(0);
      await points(index===6?'0':String(index+1),'0');
    }
    await expect(page.getByTestId('confirm-server')).toContainText('Start of set 2');
    await page.reload({waitUntil:'domcontentloaded'});
    await expect(page.getByTestId('confirm-server')).toBeVisible();
    await page.screenshot({path:path.join(output,'confirm-new-set.png')});
    await confirmServer('Jamie','Start of set 2');await serviceStatus('Jamie',false);
    await page.reload({waitUntil:'domcontentloaded'});await serviceStatus('Jamie',false);
    await correction([0,3],[0,3],'Alex','Jamie');await pickWinner(1);await points('0','0');
    await expect(page.getByText('MTB',{exact:true})).toBeVisible();
    await expect(page.getByRole('heading',{name:'Jamie should serve next'})).toBeVisible();
    await expect(button('Yes, Jamie is serving')).toBeVisible();
    await expect(button('They’ve switched serves. Alex is serving')).toBeVisible();
    await confirmServer('Alex','Match tie-break');await serviceStatus('Alex');
    await pickWinner(0);await points('1','0');await serviceStatus('Jamie');
    await page.reload({waitUntil:'domcontentloaded'});await points('1','0');await serviceStatus('Jamie');
    await persistentToggle.click();await serviceStatus('Alex',false);
    await pickWinner(1);await points('1','1');await serviceStatus('Alex',false);
    await page.getByTestId('back-to-matches').click();await button('Settings').click();const switchedBackup=await settingsBackup();
    const switchedMatch=switchedBackup.matches[0];assert.equal(Boolean(switchedMatch.serverOrderSwitched),false);
    const servicePoints=switchedMatch.events.filter(event=>event.type==='point');
    assert.deepEqual(servicePoints.map(event=>event.input.actualServer),[1,1,1,1,0,1,1,0,0,1,1,0,0,0,0,0]);
    console.log('PASS Service order persists across points, games, sets, tie-breaks, pause and reload; corrections, colours, pressure and serve statistics use the actual server until manually restored');
    const previewFile=async contents=>{
      const chooser=page.waitForEvent('filechooser');
      await button('Restore backup').click();
      await (await chooser).setFiles({name:'test.json',mimeType:'application/json',buffer:Buffer.from(contents)});
    };
    await button('Settings').click();
    await previewFile('{broken');
    await expect(page.getByText(/Incomplete or invalid JSON/)).toBeVisible();
    await previewFile(JSON.stringify({application:'tennis-notebook-recovery',issues:[]}));
    await expect(page.getByText(/recovery file for manual repair/)).toBeVisible();
    await previewFile(JSON.stringify({...switchedBackup,part:{number:2,total:3,excluded:1}}));
    await expect(page.getByText(/Part 2 of 3/)).toBeVisible();
    await expect(page.getByText(/Partial backup.*1 record could not be read/)).toBeVisible();
    await expect(button('Import new records')).toBeDisabled();
    await button('Cancel').click();
    console.log('PASS Restore distinguishes broken files, manual recovery files and partial numbered backups');
    assert.deepEqual(errors, []);
  }catch(error){console.error((await page.locator('body').innerText()).slice(-6000));await page.screenshot({path:path.join(output,'service-order-failure.png'),fullPage:true});throw error;}
  finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
