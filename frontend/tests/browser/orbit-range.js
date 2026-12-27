// Run on an isolated Vite origin. API mocked; real Phaser and Web Audio clock.
async page => {
  const origin=new URL(page.url()).origin;
  const check=(value,message)=>{if(!value)throw new Error(message);};
  const errors=[];page.on('pageerror',error=>errors.push(error.message));
  await page.route(url=>url.pathname.startsWith('/api/'),route=>{
    const path=new URL(route.request().url()).pathname;
    let json={status:'ready',message:''};
    if(path.includes('model-connections'))json={deepseek: { name: 'DeepSeek', auth: 'api_key', configured:true,models:[{id:'deepseek-chat',name:'DeepSeek'}]},chatgpt: { name: 'ChatGPT', auth: 'oauth', configured:false,models:[]}};
    if(path.includes('sessions'))json=[];
    return route.fulfill({json});
  });
  await page.addInitScript(()=>{
    if(window.orbitContexts)return;
    window.orbitContexts=[];window.orbitSources=[];window.orbitBoundaries=[];
    const Native=window.AudioContext;
    window.AudioContext=class extends Native{
      constructor(...args){super(...args);window.orbitContexts.push(this);}
      createConstantSource(){
        const source=super.createConstantSource(),entry={};
        const start=source.start.bind(source),stop=source.stop.bind(source);
        source.start=at=>{entry.at=at;window.orbitBoundaries.push(entry);return start(at);};
        source.stop=at=>{entry.end=at;return stop(at);};return source;
      }
      createBufferSource(){
        const source=super.createBufferSource(),entry={stopped:false,ended:false};
        const start=source.start.bind(source),stop=source.stop.bind(source);
        source.start=(...args)=>{entry.time=args[0];window.orbitSources.push(entry);return start(...args);};
        source.stop=(...args)=>{entry.stopped=true;return stop(...args);};
        source.addEventListener('ended',()=>{entry.ended=true;});return source;
      }
    };
  });
  const settings=page.getByRole('button',{name:'练习设置',exact:true});
  const dialog=page.getByRole('dialog',{name:'练习设置',exact:true});
  const tempo=dialog.getByRole('spinbutton',{name:'速度',exact:true});
  const from=dialog.getByLabel('起始小节',{exact:true});
  const to=dialog.getByLabel('结束小节',{exact:true});
  const start=page.getByRole('button',{name:'开始游戏',exact:true});
  const ready=()=>page.waitForFunction(()=>document.querySelector('.orbit-start')?.disabled===false);
  // Use the displayed measure numbers throughout, including single-measure selections.
  const assertSettings=async(bpm,first,last)=>{
    await settings.click();
    check(await tempo.inputValue()===String(bpm),'BPM mismatch');
    check(await from.inputValue()===String(first-1),'start mismatch');
    check(await to.inputValue()===String(last),'end mismatch');
    await dialog.getByRole('button',{name:'取消',exact:true}).click();
    await dialog.waitFor({state:'hidden'});
  };
  const apply=async(bpm,first,last)=>{
    await settings.click();
    await tempo.fill(String(bpm));
    await from.selectOption(String(first-1));
    await to.selectOption(String(last));
    await dialog.getByRole('button',{name:'应用设置',exact:true}).click();
    await dialog.waitFor({state:'hidden'});
    await ready();
  };
  // Independent four-beat measures, including beats outside the two short runs.
  const q=[0],e=[0,.5],s=[0,.25,.5,.75],front=[0,.5,.75],back=[0,.25,.5];
  const dot=[0,.75],reverse=[0,.25],sync=[0,.25,.75],triplet=[0,1/3,2/3];
  const measures=[
    [q,q,q,q], [q,q,e,e], [e,e,e,e], [q,e,q,e],
    [e,e,s,s], [s,s,e,s], [front,front,back,back], [front,back,front,back],
    [dot,dot,reverse,reverse], [dot,reverse,dot,reverse],
    [sync,sync,dot,reverse], [sync,sync,e,sync],
    [triplet,triplet,triplet,triplet], [e,triplet,e,triplet],
    [triplet,e,triplet,e], [triplet,e,q,q],
  ];
  const targets=(first,last)=>measures.slice(first-1,last).flat()
    .flatMap((offsets,beat)=>offsets.map(offset=>beat+offset));
  const begin=async(button=start)=>{
    await page.evaluate(()=>{window.orbitSources=[];window.orbitBoundaries=[];});
    await button.click();
    await page.locator('.orbit-stage[data-phase="count-in"]').waitFor({timeout:30000});
    check(await settings.isDisabled(),'settings editable during play');
  };
  const play=async(bpm,targets)=>{
    await begin();
    await page.evaluate(async ({targets,bpm})=>{
      const first=window.orbitBoundaries.at(-1).at,beat=60/bpm,context=window.orbitContexts.at(-1);
      const stage=document.querySelector('.orbit-stage');
      const tap=()=>stage.dispatchEvent(new KeyboardEvent('keydown',{key:' ',code:'Space',bubbles:true}));
      for(const [index,offset] of targets.entries()){
        while(context.currentTime<first+offset*beat+.005){
          if(stage.dataset.phase==='failed')throw Error(`failed before hit ${index+1} at beat ${offset}`);
          // Sample the input clock during the otherwise idle count-in.
          if(context.currentTime<first)tap();
          await new Promise(resolve=>requestAnimationFrame(resolve));
        }
        tap();
      }
    },{targets,bpm});
  };
  await page.setViewportSize({width:1440,height:1000});await page.goto(origin+'/game/comprehensive');await ready();
  check(await page.getByLabel('完成 0 / 150',{exact:true}).isVisible(),'initial full target count');
  await settings.click();
  await tempo.fill('120');
  await from.selectOption('6');
  await to.selectOption('5');
  check(await from.inputValue()==='4','end before start did not normalize');
  await dialog.evaluate(async el=>{await Promise.all(el.getAnimations().map(animation=>animation.finished.catch(()=>{})));});
  await page.screenshot({path:'output/playwright/game-settings-normalized.png'});
  await page.keyboard.press('Escape');await dialog.waitFor({state:'hidden'});
  await assertSettings(84,1,16);
  check(await settings.evaluate(el=>document.activeElement===el&&getComputedStyle(el).outlineStyle==='none'),'mouse dialog close focus');
  await apply(120,10,11);
  check(await page.getByLabel('完成 0 / 18',{exact:true}).isVisible(),'range target count');
  await page.getByRole('link',{name:'关卡列表',exact:true}).click();
  await page.getByRole('button',{name:/基础节奏/}).click();await page.getByRole('link',{name:'开始综合挑战',exact:true}).click();await ready();
  await assertSettings(120,10,11);
  for(const width of [390,1440]){
    await page.setViewportSize({width,height:1000});await settings.click();
    await dialog.evaluate(async el=>{await Promise.all(el.getAnimations().map(animation=>animation.finished.catch(()=>{})));});
    check(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'settings horizontal overflow');
    await page.screenshot({path:`output/playwright/game-settings-${width}.png`});
    await page.getByRole('button',{name:'取消',exact:true}).click();await dialog.waitFor({state:'hidden'});
    await page.screenshot({path:`output/playwright/game-range-${width}.png`});
  }
  // Read an actual rendered map tile before the selected start, away from both balls.
  // This catches a renderer that still draws only the selected movement segment.
  const mapShot=await page.locator('.orbit-canvas canvas').screenshot();
  const previousTileVisible=await page.evaluate(async ({png,expected})=>{
    const {createLevelTrack}=await import('/src/game/core/GameLevel.ts');
    const {selectOrbitRange}=await import('/src/game/core/OrbitTrack.ts');
    const {createOrbitMapCamera}=await import('/src/game/rendering/OrbitMapCamera.ts');
    const {comprehensive}=await import('/src/game-content/levels/comprehensive/index.ts');
    const full=createLevelTrack(comprehensive);
    if(full.targets.length!==expected.length)throw Error(`expected ${expected.length} targets, got ${full.targets.length}`);
    const mismatch=expected.findIndex((beat,index)=>Math.abs(full.targets[index]-beat)>1e-8);
    if(mismatch!==-1)throw Error(`target ${mismatch+1} expected beat ${expected[mismatch]}, got ${full.targets[mismatch]}`);
    const part=selectOrbitRange(full,{startMeasure:9,endMeasure:11}),point=full.points[part.anchorOffset-2];
    const host=document.querySelector('.orbit-canvas'),camera=createOrbitMapCamera(part)(-1000,1000,host.clientWidth,host.clientHeight);
    const x=camera.x+point.x*camera.spacing,y=camera.y+point.y*camera.spacing;
    const bitmap=await createImageBitmap(await (await fetch('data:image/png;base64,'+png)).blob());
    const canvas=new OffscreenCanvas(bitmap.width,bitmap.height),context=canvas.getContext('2d');context.drawImage(bitmap,0,0);
    const sample=(dx,dy)=>context.getImageData(Math.round((x+dx)*bitmap.width/host.clientWidth),Math.round((y+dy)*bitmap.height/host.clientHeight),1,1).data;
    const pixel=sample(0,0);
    const visible=pixel[3]>250&&[[24,24],[24,-24],[-24,24],[-24,-24]].some(([dx,dy])=>{
      const background=sample(dx,dy);
      return pixel.slice(0,3).some((value,index)=>Math.abs(value-background[index])>5);
    });
    bitmap.close();
    return visible;
  },{png:mapShot.toString('base64'),expected:targets(1,16)});
  check(previousTileVisible,'map before selected start was removed');
  await play(120,targets(10,11));
  await page.locator('[data-phase="completed"]').waitFor();
  check(await page.getByRole('heading',{name:'完成',exact:true}).isVisible(),'partial counted as full challenge');
  check(await page.getByLabel('完成 18 / 18',{exact:true}).isVisible(),'partial did not complete');
  check(await page.evaluate(()=>{const b=window.orbitBoundaries.at(-1);return Math.abs(b.end-b.at-4)<1e-8;}),'range music boundary is not eight beats at 120 BPM');
  check(await page.evaluate(()=>window.orbitSources.every(s=>s.stopped||s.ended)),'completed range left audio');
  await begin(page.getByRole('button',{name:'再来一次',exact:true}));
  await page.locator('[data-phase="failed"]').waitFor({timeout:10000});
  check(await page.getByRole('heading',{name:'错过了这一拍',exact:true}).isVisible(),'failure result missing');
  check(await page.evaluate(()=>window.orbitSources.every(s=>s.stopped||s.ended)),'failed range left audio');
  await apply(120,10,10);
  check(await page.getByLabel('完成 0 / 8',{exact:true}).isVisible(),'single measure target count');
  await assertSettings(120,10,10);
  await play(120,targets(10,10));
  await page.locator('[data-phase="completed"]').waitFor();
  check(await page.getByLabel('完成 8 / 8',{exact:true}).isVisible(),'single measure did not complete');
  await apply(120,1,16);
  check(await page.getByLabel('完成 0 / 150',{exact:true}).isVisible(),'return full target count');
  await assertSettings(120,1,16);
  // Leave the first hit of measure 14 unanswered. Keep the sixteenths at 125 ms
  // so a slow frame cannot easily consume half the interval between two hits.
  await play(120,targets(1,13));
  await page.locator('[data-phase="failed"]').waitFor();
  check(await page.getByLabel('完成 123 / 150',{exact:true}).isVisible(),'miss occurred before measure 14');
  check(await page.getByRole('heading',{name:'错过了这一拍',exact:true}).isVisible(),'late-stage failure result');
  await apply(240,14,14);
  check(await page.getByLabel('完成 0 / 10',{exact:true}).isVisible(),'mixed triplet measure target count');
  await assertSettings(240,14,14);
  await begin();
  await page.screenshot({path:'output/playwright/game-range-count-in.png'});
  await page.keyboard.press('Escape');await start.waitFor();
  check(await page.evaluate(()=>window.orbitSources.every(s=>s.stopped||s.ended)),'Escape left range audio');
  await page.getByRole('link',{name:'关卡列表',exact:true}).click();
  await page.waitForFunction(()=>window.orbitContexts.every(c=>c.state==='closed'));
  check(errors.length===0,errors.join('\n'));
  return 'Range settings/cancel/focus, responsive modal, per-level range restoration, 18 and 8 hit partial completion, full reset, late-stage range selection, count-in, Escape and audio cleanup passed';
}
