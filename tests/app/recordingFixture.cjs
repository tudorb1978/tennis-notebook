const fs = require('node:fs');
const { expect } = require((process.env.PLAYWRIGHT_MODULE || 'playwright') + '/test');

// The restore journey swaps browser contexts to simulate a fresh installation.
module.exports = function recordingFixture(getPage) {
  const button=name=>getPage().getByRole('button',{name,exact:true});
  const idle=async()=>{await expect(getPage().getByText('Saving…',{exact:true})).toHaveCount(0);};
  const points=async(a,b)=>{
    await expect(getPage().locator('[data-testid^="score-0-"]').last()).toHaveText(a);
    await expect(getPage().locator('[data-testid^="score-1-"]').last()).toHaveText(b);
  };
  const noPointSaved=()=>expect(getPage().getByTestId('point-saved-confirmation')).toHaveCount(0,{timeout:1000});
  const choose=async(label,value)=>{await getPage().getByText(label,{exact:true}).locator('..').getByRole('button',{name:value,exact:true}).click();};
  const pickWinner=side=>getPage().getByTestId(`point-winner-${side}`).click();
  const serviceQuestion=async(step)=>{
    for(const name of ['first-serve','second-serve','return-result','return-stroke']){
      const question=getPage().getByTestId(`service-step-${name}`);
      if(name===step)await expect(question).toBeVisible();else await expect(question).toHaveCount(0);
    }
    const stage=step==='point-ending'?'Last shot, step 3 of 3':step==='return-result'?'Return, step 2 of 3':'Serve, step 1 of 3';
    const progress=getPage().getByTestId('point-progress');
    await expect(progress).toBeVisible();
    await expect(progress.getByTestId('current-stage')).toHaveAttribute('aria-label',stage+', current');
    const completed=step==='point-ending'?2:step==='return-result'?1:0;
    await expect(progress.getByRole('button')).toHaveCount(completed);
    await expect(getPage().getByText('Back',{exact:true})).toHaveCount(step==='second-serve'?1:0);
    if(completed)await expect(getPage().getByTestId('undo')).toHaveCount(0);
    await expect(getPage().getByTestId('service-choices')).toHaveCount(step==='point-ending'?0:1);
    await expect(getPage().getByTestId('skip-service-detail')).toHaveCount(step==='point-ending'?0:1);
    for(const side of [0,1]){
      const option=getPage().getByTestId(`point-winner-${side}`);
      if(step==='point-ending')await expect(option).toBeVisible();else await expect(option).toHaveCount(0);
    }
    await expect(getPage().locator('[data-testid^="missed-"]')).toHaveCount(step==='return-result'?9:0);
    await expect(getPage().locator('[data-testid^="return-winner-"]')).toHaveCount(step==='return-result'?3:0);
    await expect(getPage().locator('[data-testid^="return-in-"]')).toHaveCount(step==='return-result'?3:0);
    if(step!=='point-ending'){
      await expect(getPage().locator('[data-testid^="ending-section-"]')).toHaveCount(0);
    }
  };
  const openStart=async(opponent)=>{
    await getPage().getByRole('button',{name:`Alex vs ${opponent}, Not started`,exact:true}).click();
    await button('Start match').click();
    await expect(getPage().getByRole('heading',{name:'Who serves first?',exact:true})).toBeVisible();
    await expect(getPage().getByTestId('start-match')).toBeDisabled();
  };
  const confirmServer=async(name,reason)=>{
    const check=getPage().getByTestId('confirm-server');
    await expect(check).toContainText(reason);
    await expect(getPage().getByTestId('point-number')).toHaveCount(0);
    await expect(getPage().getByTestId('toggle-point-server')).toHaveCount(0);
    await expect(check).toContainText('You can use Switch server on the scoreboard at any time.');
    const confirm=button(`Yes, ${name} is serving`);
    const switched=button(`They’ve switched serves. ${name} is serving`);
    await confirm.or(switched).click();
    await expect(check).toHaveCount(0);await idle();
  };
  const correction=async(games,score,nextServer='Jamie',expectedServer)=>{
    await button('Adjust score').click();
    if(expectedServer)await expect(getPage().getByText(new RegExp('^'+expectedServer+' serving'))).toHaveCount(1);
    await expect(getPage().getByText('Next server',{exact:true})).toHaveCount(0);
    for(let i=0;i<2;i++)await getPage().getByRole('textbox',{name:`${i?'Jamie':'Alex'} games`,exact:true}).fill(String(games[i]));
    if(games[0]===3&&games[1]===3){
      for(let i=0;i<2;i++)await getPage().getByRole('textbox',{name:`${i?'Jamie':'Alex'} points`,exact:true}).fill(String(score[i]));
    }else{
      const labels=getPage().getByText('Points',{exact:true});
      // Scope to the two correction cards, excluding the scoreboard column heading.
      for(let i=0;i<2;i++)await labels.nth(i+1).locator('..').getByRole('button',{name:['0','15','30','40','Ad'][score[i]],exact:true}).click();
    }
    await button('Apply adjustment').click();await expect(button('Apply adjustment')).toHaveCount(0);await idle();await noPointSaved();
    await confirmServer(nextServer,'Score adjustment');
  };
  const settingsBackup=async()=>{
    const pending=getPage().waitForEvent('download');
    await button('Back up all records').click();
    return JSON.parse(fs.readFileSync(await (await pending).path(),'utf8'));
  };
  return { button, idle, points, noPointSaved, choose, pickWinner, serviceQuestion, openStart, correction, confirmServer, settingsBackup };
};
