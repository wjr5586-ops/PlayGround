(() => {
  'use strict';
  const canvas = document.getElementById('game');
  const ctx = canvas.getContext('2d');
  const mini = document.getElementById('miniMap');
  const mctx = mini.getContext('2d');
  const ui = {
    timer: document.getElementById('timer'), noiseFill: document.getElementById('noiseFill'), noiseLabel: document.getElementById('noiseLabel'),
    collect: document.getElementById('collectRow'), keeper: document.getElementById('keeperStatus'), location: document.getElementById('location'),
    hint: document.getElementById('interactionHint'), toast: document.getElementById('toast'), start: document.getElementById('startScreen'), end: document.getElementById('endScreen'),
    endTitle: document.getElementById('endTitle'), endText: document.getElementById('endText'), endEyebrow: document.getElementById('endEyebrow'), objective: document.getElementById('objectiveText')
  };
  const COLS = 35, ROWS = 25, TILE = 32;
  let grid, desks, lockers, exitDoor, relics, player, keeper, camera, running = false, won = false, hidden = false;
  let elapsed = 0, noise = 0, sprinting = false, lastToast = 0, lastPath = 0, path = [], keeperMode = 'wander', audioOn = true, audioCtx, footTimer = 0, animation = 0;
  const keys = new Set(), touchKeys = new Set();
  const relicData = [
    {name:'Cassette tape', icon:'▰', x:5.5,y:5.2,color:'#d4925b'}, {name:'Pocket robot',icon:'◈',x:28.2,y:5.2,color:'#85a2a3'},
    {name:'Floppy disk',icon:'▣',x:7.5,y:18.4,color:'#a0a879'}, {name:'Paper crown',icon:'♕',x:27.5,y:18.5,color:'#c58b72'},
    {name:'Toy rocket',icon:'▲',x:11.2,y:7.4,color:'#9e8caf'}, {name:'Old photograph',icon:'▧',x:23.6,y:17.2,color:'#d1bd83'}
  ];
  const furniture = [
    [4,4],[7,4],[10,4],[4,7],[8,7],[11,7],[24,4],[27,4],[30,4],[24,7],[28,7],[31,7],
    [4,17],[7,17],[10,17],[4,20],[8,20],[11,20],[24,17],[27,17],[30,17],[24,20],[29,20],[31,20]
  ];
  function makeMap(){
    grid = Array.from({length:ROWS},()=>Array(COLS).fill(1));
    const room=(x1,y1,x2,y2)=>{for(let y=y1;y<=y2;y++)for(let x=x1;x<=x2;x++)grid[y][x]=0;};
    room(2,2,12,9); room(22,2,32,9); room(2,15,12,22); room(22,15,32,22);
    room(14,2,20,22); room(2,10,32,14);
    // Doors puncture the inner walls between classrooms and the long corridors.
    [[13,5],[13,7],[21,5],[21,7],[13,17],[13,20],[21,17],[21,20],[5,9],[9,9],[26,9],[30,9],[5,15],[9,15],[26,15],[30,15]].forEach(([x,y])=>grid[y][x]=0);
    for(let x=16;x<=18;x++) grid[23][x]=0;
    grid[22][17]=0;
    desks=furniture.map(([x,y])=>({x:x+.5,y:y+.5}));
    lockers=[{x:15.5,y:6.5},{x:19.5,y:7.5},{x:15.5,y:17.5},{x:19.5,y:19.5},{x:3.5,y:12.5},{x:31.5,y:12.5}];
    exitDoor={x:17.5,y:23};
  }
  function reset(){
    makeMap(); relics=relicData.map(r=>({...r,found:false}));
    player={x:17.5,y:12.5,faceX:0,faceY:1,speed:3.25};
    keeper={x:18.5,y:3.5,tx:18.5,ty:3.5,stun:0};
    camera={x:0,y:0}; elapsed=0; noise=0; running=false;won=false;hidden=false;lastPath=0;path=[];keeperMode='wander';
    ui.collect.innerHTML=relics.map(()=>'<span class="collect-slot">✳</span>').join('');
    ui.timer.textContent='00:00';ui.noiseFill.style.width='7%';ui.noiseLabel.textContent='QUIET';
    ui.keeper.textContent='Somewhere in the stacks';ui.objective.textContent='Recover the 6 lost things, then make it to the front doors.';
    ui.end.classList.remove('show');ui.start.classList.add('show');ui.hint.style.display='none';
    drawMinimap();
  }
  function resize(){
    const box=canvas.getBoundingClientRect();const dpr=Math.min(window.devicePixelRatio||1,2);
    canvas.width=Math.max(1,Math.floor(box.width*dpr));canvas.height=Math.max(1,Math.floor(box.height*dpr));
    ctx.setTransform(dpr,0,0,dpr,0,0);drawMinimap();
  }
  function tileBlocked(tx,ty){
    const x=Math.floor(tx),y=Math.floor(ty);
    if(x<0||y<0||x>=COLS||y>=ROWS||grid[y][x]===1)return true;
    return desks.some(d=>Math.abs(d.x-tx)<.35&&Math.abs(d.y-ty)<.34);
  }
  function canMove(x,y,r=.22){return !tileBlocked(x-r,y-r)&&!tileBlocked(x+r,y-r)&&!tileBlocked(x-r,y+r)&&!tileBlocked(x+r,y+r);}
  function keyDown(e){
    const key=e.key.toLowerCase();if(['arrowup','arrowdown','arrowleft','arrowright',' ','shift'].includes(key))e.preventDefault();
    if(key==='e'&&!e.repeat){interact();return;} if(key==='m'&&!e.repeat){toggleMap();return;}
    keys.add(key);
  }
  function keyUp(e){keys.delete(e.key.toLowerCase());}
  function interact(){
    if(!running)return;
    if(hidden){hidden=false;toast('You step out of the locker.');return;}
    const nearLocker=lockers.find(l=>Math.hypot(player.x-l.x,player.y-l.y)<.95);
    if(nearLocker){hidden=true;noise=Math.max(0,noise-25);toast('The locker door closes with a soft click.');return;}
    if(Math.hypot(player.x-exitDoor.x,player.y-exitDoor.y)<1.15){
      if(relics.every(r=>r.found)) finish(true);else toast(`The front doors are stuck. ${relics.filter(r=>!r.found).length} keepsakes still missing.`);
    }
  }
  function toggleMap(){document.getElementById('mapPanel').classList.toggle('open');drawMinimap();}
  function toast(text){ui.toast.textContent=text;ui.toast.classList.add('show');lastToast=2.2;}
  function startGame(){if(!audioCtx&&audioOn){try{audioCtx=new (window.AudioContext||window.webkitAudioContext)();}catch(_){}}ui.start.classList.remove('show');running=true;toast('The archive is yours. Be quiet.');}
  function playTone(freq,duration=.1,wave='sine',volume=.03){if(!audioOn||!audioCtx)return;const o=audioCtx.createOscillator(),g=audioCtx.createGain();o.type=wave;o.frequency.value=freq;g.gain.setValueAtTime(volume,audioCtx.currentTime);g.gain.exponentialRampToValueAtTime(.001,audioCtx.currentTime+duration);o.connect(g);g.connect(audioCtx.destination);o.start();o.stop(audioCtx.currentTime+duration);}
  function finish(success){running=false;won=success;hidden=false;ui.endEyebrow.textContent=success?'THE SCHOOL LETS OUT':'THE ARCHIVE IS CLOSED';ui.endTitle.innerHTML=success?'WELL<br><em>REMEMBERED.</em>':'CAUGHT<br><em>IN THE PAST.</em>';ui.endText.textContent=success?`You found every keepsake and made it home in ${formatTime(elapsed)}. Some things really are worth keeping.`:'The Keeper gently escorts you out. Maybe next time, take the quieter halls.';ui.end.classList.add('show');playTone(success?660:180,.4,'triangle',.04);}
  function formatTime(s){const n=Math.floor(s);return `${String(Math.floor(n/60)).padStart(2,'0')}:${String(n%60).padStart(2,'0')}`;}
  function hasKey(...list){return list.some(k=>keys.has(k)||touchKeys.has(k));}
  function update(dt){
    animation+=dt;
    if(!running)return;
    elapsed+=dt;if(lastToast>0){lastToast-=dt;if(lastToast<=0)ui.toast.classList.remove('show');}
    const dx=(hasKey('d','arrowright')?1:0)-(hasKey('a','arrowleft')?1:0),dy=(hasKey('s','arrowdown')?1:0)-(hasKey('w','arrowup')?1:0);
    sprinting=hasKey('shift','sprint');let vx=dx,vy=dy;const len=Math.hypot(vx,vy)||1;vx/=len;vy/=len;
    const moving=dx!==0||dy!==0, speed=player.speed*(sprinting?1.66:1);
    if(!hidden&&moving){player.faceX=vx;player.faceY=vy;const nx=player.x+vx*speed*dt,ny=player.y+vy*speed*dt;if(canMove(nx,player.y))player.x=nx;if(canMove(player.x,ny))player.y=ny;
      if(sprinting){noise=Math.min(100,noise+dt*34);footTimer-=dt;if(footTimer<=0){playTone(85,.04,'triangle',.012);footTimer=.34;}}else noise=Math.max(0,noise-dt*13);
    }else noise=Math.max(0,noise-dt*20);
    const nearestLocker=lockers.some(l=>Math.hypot(player.x-l.x,player.y-l.y)<.95);
    const atExit=Math.hypot(player.x-exitDoor.x,player.y-exitDoor.y)<1.15;
    ui.hint.style.display=!hidden&&(nearestLocker||atExit)?'block':'none';ui.hint.textContent=nearestLocker?'E  HIDE IN LOCKER':atExit?'E  OPEN FRONT DOORS':'';
    relics.forEach((r,i)=>{if(!r.found&&Math.hypot(player.x-r.x,player.y-r.y)<.55){r.found=true;ui.collect.children[i].textContent=r.icon;ui.collect.children[i].classList.add('found');playTone(520+i*70,.18,'sine',.04);toast(`${r.name} — tucked away, safe and sound.`);if(relics.every(a=>a.found)){ui.objective.textContent='All 6 memories recovered. Find the front doors!';toast('That’s all of them. Make for the front doors!');}}});
    if(elapsed-lastPath>.32){lastPath=elapsed;updateKeeperMode();}
    moveKeeper(dt);
    if(!hidden&&Math.hypot(player.x-keeper.x,player.y-keeper.y)<.54)finish(false);
    ui.timer.textContent=formatTime(elapsed);ui.noiseFill.style.width=`${Math.max(7,noise)}%`;ui.noiseLabel.textContent=noise>65?'LOUD':noise>25?'AUDIBLE':'QUIET';
    const roomName=player.y<10?'NORTH WING':player.y>15?'SOUTH WING':player.x<13?'WEST HALL':player.x>21?'EAST HALL':'MAIN HALL';ui.location.textContent=roomName;
    if(elapsed-lastPath<.1){drawMinimap();}
  }
  function updateKeeperMode(){
    const dist=Math.hypot(player.x-keeper.x,player.y-keeper.y);
    if(hidden){keeperMode='search';ui.keeper.textContent='Listening by the lockers';}
    else if(dist<5.5||noise>35||relics.filter(r=>r.found).length>=3){keeperMode='hunt';ui.keeper.textContent=dist<4?'Close — don’t look back':'He heard something';}
    else{keeperMode='wander';ui.keeper.textContent='Somewhere in the stacks';}
    const target=keeperMode==='hunt'&&!hidden?{x:player.x,y:player.y}:keeperMode==='search'?{x:player.x+(Math.random()-.5)*5,y:player.y+(Math.random()-.5)*5}:randomPatrol();
    if(keeperMode==='wander'){
      if(!keeper.patrolTarget||Math.hypot(keeper.x-keeper.patrolTarget.x,keeper.y-keeper.patrolTarget.y)<.8)keeper.patrolTarget=target;
    }else keeper.patrolTarget=target;
    const goal=keeper.patrolTarget;path=findPath(Math.floor(keeper.x),Math.floor(keeper.y),Math.floor(goal.x),Math.floor(goal.y));
  }
  function randomPatrol(){const spots=[{x:17.5,y:4.5},{x:17.5,y:12.5},{x:17.5,y:20.5},{x:7.5,y:12.5},{x:27.5,y:12.5}];return spots[Math.floor(Math.random()*spots.length)];}
  function findPath(sx,sy,gx,gy){
    if(gx<1||gy<1||gx>=COLS-1||gy>=ROWS-1||grid[gy][gx]===1) return [];
    const start=sy*COLS+sx,goal=gy*COLS+gx,q=[start],prev=new Int32Array(COLS*ROWS);prev.fill(-1);prev[start]=start;
    for(let i=0;i<q.length;i++){const n=q[i];if(n===goal)break;const x=n%COLS,y=Math.floor(n/COLS);for(const [ax,ay] of [[1,0],[-1,0],[0,1],[0,-1]]){const nx=x+ax,ny=y+ay,ni=ny*COLS+nx;if(nx<1||ny<1||nx>=COLS-1||ny>=ROWS-1||grid[ny][nx]===1||prev[ni]!==-1)continue;prev[ni]=n;q.push(ni);}}
    if(prev[goal]===-1)return [];const out=[];let n=goal;while(n!==start){out.push({x:n%COLS+.5,y:Math.floor(n/COLS)+.5});n=prev[n];}return out.reverse();
  }
  function moveKeeper(dt){
    if(keeper.stun>0){keeper.stun-=dt;return;}
    if(!path.length)return;const target=path[0],dx=target.x-keeper.x,dy=target.y-keeper.y,d=Math.hypot(dx,dy);if(d<.1){path.shift();return;}
    const speed=keeperMode==='hunt'?2.15:1.05;const step=Math.min(d,speed*dt);keeper.x+=dx/d*step;keeper.y+=dy/d*step;
  }
  function draw(){
    const box=canvas.getBoundingClientRect(),w=box.width,h=box.height;if(!w||!h)return;
    ctx.clearRect(0,0,w,h);const worldW=COLS*TILE,worldH=ROWS*TILE;
    const scale=Math.min(w/Math.min(worldW,24*TILE),h/Math.min(worldH,17*TILE));
    const viewW=w/scale,viewH=h/scale;
    camera.x=Math.max(0,Math.min(worldW-viewW,player.x*TILE-viewW/2));camera.y=Math.max(0,Math.min(worldH-viewH,player.y*TILE-viewH/2));
    if(viewW>worldW)camera.x=(worldW-viewW)/2;if(viewH>worldH)camera.y=(worldH-viewH)/2;
    ctx.save();ctx.scale(scale,scale);ctx.translate(-camera.x,-camera.y);
    const x0=Math.max(0,Math.floor(camera.x/TILE)),x1=Math.min(COLS,Math.ceil((camera.x+viewW)/TILE));const y0=Math.max(0,Math.floor(camera.y/TILE)),y1=Math.min(ROWS,Math.ceil((camera.y+viewH)/TILE));
    for(let y=y0;y<y1;y++)for(let x=x0;x<x1;x++)drawTile(x,y);
    desks.forEach(d=>drawDesk(d.x*TILE,d.y*TILE));lockers.forEach(l=>drawLocker(l.x*TILE,l.y*TILE));drawExit();
    relics.forEach(r=>{if(!r.found)drawRelic(r);});drawKeeper();drawPlayer();
    // Dust motes and soft scanlines give the school its old tape feeling.
    ctx.globalAlpha=.12;for(let i=0;i<40;i++){const x=((i*193+animation*13)%worldW),y=((i*107+animation*7)%worldH);ctx.fillStyle='#efe5ba';ctx.fillRect(x,y,1.3,1.3);}ctx.globalAlpha=1;
    ctx.restore();
    // Soft spotlight follows the child; the Keeper carries a rusty lantern.
    const sx=(player.x*TILE-camera.x)*scale,sy=(player.y*TILE-camera.y)*scale;const glow=ctx.createRadialGradient(sx,sy,7,sx,sy,Math.min(w,h)*.42);glow.addColorStop(0,'#00000000');glow.addColorStop(.55,'#07100918');glow.addColorStop(1,'#080e0ac9');ctx.fillStyle=glow;ctx.fillRect(0,0,w,h);
    if(hidden){ctx.fillStyle='#e7e8d544';ctx.fillRect(0,0,w,h);}
  }
  function drawTile(x,y){
    const px=x*TILE,py=y*TILE;
    if(grid[y][x]){ctx.fillStyle='#323b30';ctx.fillRect(px,py,TILE,TILE);ctx.fillStyle='#414b3c';ctx.fillRect(px+1,py+1,TILE-2,3);ctx.fillStyle='#262e27';ctx.fillRect(px+2,py+TILE-3,TILE-4,2);ctx.strokeStyle='#4b5544';ctx.lineWidth=1;ctx.beginPath();ctx.moveTo(px,py);ctx.lineTo(px+TILE,py);ctx.stroke();
    }else{
      const room=(x<13&& (y<10||y>14))||(x>21&&(y<10||y>14));
      const alt=(x+y)%2===0;ctx.fillStyle=room?(alt?'#817a61':'#786f58'):(alt?'#77785f':'#6d7159');ctx.fillRect(px,py,TILE,TILE);
      if(room){ctx.strokeStyle='#8c856c';ctx.lineWidth=.6;ctx.strokeRect(px+1,py+1,TILE-2,TILE-2);}else{ctx.fillStyle='#82836a';ctx.fillRect(px+1,py+1,TILE-2,1);ctx.fillStyle='#656a54';ctx.fillRect(px+1,py+TILE-2,TILE-2,1);}
      if((x*13+y*7)%19===0){ctx.fillStyle='#b9a87527';ctx.fillRect(px+8,py+8,2,2);}
    }
  }
  function drawDesk(x,y){ctx.save();ctx.translate(x,y);ctx.fillStyle='#171d17';ctx.fillRect(-10,-8,22,21);ctx.fillStyle='#976f4d';ctx.fillRect(-12,-12,24,17);ctx.fillStyle='#b0885c';ctx.fillRect(-11,-11,22,3);ctx.fillStyle='#6d4d37';ctx.fillRect(-10,5,3,7);ctx.fillRect(7,5,3,7);ctx.fillStyle='#d2c49b';ctx.fillRect(-7,-8,8,7);ctx.fillStyle='#a5a890';ctx.fillRect(4,-8,5,8);ctx.restore();}
  function drawLocker(x,y){ctx.save();ctx.translate(x,y);ctx.fillStyle='#272e28';ctx.fillRect(-11,-14,22,29);ctx.fillStyle='#75816d';ctx.fillRect(-10,-15,20,27);ctx.fillStyle='#909981';ctx.fillRect(-9,-14,8,24);ctx.fillStyle='#53624f';ctx.fillRect(0,-14,9,24);ctx.strokeStyle='#424d40';ctx.lineWidth=1;ctx.beginPath();ctx.moveTo(0,-14);ctx.lineTo(0,10);ctx.stroke();ctx.fillStyle='#c5b987';ctx.fillRect(6,-3,2,3);ctx.fillStyle='#bac1a2';ctx.fillRect(-7,-11,3,1);ctx.fillRect(3,-11,3,1);ctx.restore();}
  function drawExit(){const x=exitDoor.x*TILE,y=exitDoor.y*TILE;ctx.fillStyle='#20281f';ctx.fillRect(x-19,y-7,38,25);ctx.fillStyle='#7d7159';ctx.fillRect(x-16,y-6,32,20);ctx.fillStyle='#b3a17b';ctx.fillRect(x-12,y-4,10,16);ctx.fillRect(x+2,y-4,10,16);ctx.fillStyle='#dfce9b';ctx.fillRect(x-1,y-2,2,4);ctx.fillStyle='#d5d0ae';ctx.font='7px monospace';ctx.textAlign='center';ctx.fillText('EXIT',x,y+23);}
  function drawRelic(r){const x=r.x*TILE,y=r.y*TILE,bob=Math.sin(animation*3+r.x)*2.1;ctx.save();ctx.translate(x,y+bob);ctx.shadowColor=r.color;ctx.shadowBlur=14;ctx.fillStyle='#e1d8ae';ctx.beginPath();ctx.arc(0,0,11,0,Math.PI*2);ctx.fill();ctx.shadowBlur=0;ctx.fillStyle=r.color;ctx.beginPath();ctx.arc(0,0,8,0,Math.PI*2);ctx.fill();ctx.fillStyle='#f0e8c8';ctx.font='bold 12px sans-serif';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText(r.icon,0,1);ctx.restore();}
  function drawKeeper(){const x=keeper.x*TILE,y=keeper.y*TILE;ctx.save();ctx.translate(x,y);const pulse=Math.sin(animation*5)*1.5;ctx.fillStyle='#11181177';ctx.beginPath();ctx.ellipse(0,8,12,5,0,0,Math.PI*2);ctx.fill();ctx.fillStyle='#c47b59';ctx.beginPath();ctx.arc(0,0,10+pulse*.12,0,Math.PI*2);ctx.fill();ctx.fillStyle='#735243';ctx.beginPath();ctx.arc(-1,-3,8,Math.PI,Math.PI*2);ctx.fill();ctx.fillStyle='#f0dfc0';ctx.fillRect(-5,-1,3,3);ctx.fillRect(3,-1,3,3);ctx.fillStyle='#25291f';ctx.fillRect(-4,0,2,2);ctx.fillRect(4,0,2,2);ctx.fillStyle='#7b4938';ctx.fillRect(-2,4,5,2);ctx.fillStyle='#414e3e';ctx.fillRect(-9,9,18,8);ctx.fillStyle='#b8935d';ctx.fillRect(7,8,4,8);ctx.restore();}
  function drawPlayer(){const x=player.x*TILE,y=player.y*TILE;ctx.save();ctx.translate(x,y);const walk=running?Math.sin(animation*13)*1.5:0;ctx.fillStyle='#11181177';ctx.beginPath();ctx.ellipse(0,8,10,4,0,0,Math.PI*2);ctx.fill();if(hidden){ctx.globalAlpha=.4;}ctx.fillStyle='#24342b';ctx.fillRect(-7,-1,14,14);ctx.fillStyle='#66846b';ctx.fillRect(-7,-1,14,7);ctx.fillStyle='#dbb889';ctx.beginPath();ctx.arc(0,-7,7,0,Math.PI*2);ctx.fill();ctx.fillStyle='#4c4737';ctx.fillRect(-6,-12,12,5);ctx.fillStyle='#ead5ae';ctx.fillRect(-4,-7,2,2);ctx.fillRect(3,-7,2,2);ctx.fillStyle='#705d45';ctx.fillRect(-5,12+walk,4,4);ctx.fillRect(2,12-walk,4,4);ctx.restore();}
  function drawMinimap(){if(!mctx||!grid)return;mini.width=210;mini.height=135;mctx.fillStyle='#20291f';mctx.fillRect(0,0,mini.width,mini.height);const sx=mini.width/COLS,sy=mini.height/ROWS;for(let y=0;y<ROWS;y++)for(let x=0;x<COLS;x++){mctx.fillStyle=grid[y][x]?'#3e493b':'#9a9677';mctx.fillRect(x*sx,y*sy,sx+.3,sy+.3);}if(relics)relics.forEach(r=>{if(!r.found){mctx.fillStyle='#cadb8b';mctx.fillRect(r.x*sx-1,r.y*sy-1,3,3);}});if(keeper){mctx.fillStyle='#cb7959';mctx.beginPath();mctx.arc(keeper.x*sx,keeper.y*sy,2.4,0,Math.PI*2);mctx.fill();}if(player){mctx.fillStyle='#f1d59d';mctx.beginPath();mctx.arc(player.x*sx,player.y*sy,2.5,0,Math.PI*2);mctx.fill();}}
  let previous=performance.now();
  function frame(now){const dt=Math.min(.04,(now-previous)/1000);previous=now;update(dt);draw();requestAnimationFrame(frame);}
  document.getElementById('startButton').addEventListener('click',startGame);
  document.getElementById('againButton').addEventListener('click',()=>{reset();startGame();});
  document.getElementById('mapButton').addEventListener('click',toggleMap);
  document.querySelector('.map-title span').addEventListener('click',toggleMap);
  document.getElementById('soundToggle').addEventListener('click',e=>{audioOn=!audioOn;e.currentTarget.innerHTML=audioOn?'♫ <span>SOUND ON</span>':'♫ <span>SOUND OFF</span>';if(audioOn&&!audioCtx)try{audioCtx=new (window.AudioContext||window.webkitAudioContext)();}catch(_){}});
  window.addEventListener('keydown',keyDown);window.addEventListener('keyup',keyUp);window.addEventListener('blur',()=>{keys.clear();touchKeys.clear();});
  document.querySelectorAll('[data-dir]').forEach(button=>{const dir=button.dataset.dir;const k={up:'w',down:'s',left:'a',right:'d'}[dir];button.addEventListener('pointerdown',e=>{e.preventDefault();button.setPointerCapture(e.pointerId);touchKeys.add(k);});['pointerup','pointercancel','lostpointercapture'].forEach(ev=>button.addEventListener(ev,()=>touchKeys.delete(k)));});
  const sprintButton=document.getElementById('sprintTouch');sprintButton.addEventListener('pointerdown',e=>{e.preventDefault();sprintButton.setPointerCapture(e.pointerId);touchKeys.add('sprint');});['pointerup','pointercancel','lostpointercapture'].forEach(ev=>sprintButton.addEventListener(ev,()=>touchKeys.delete('sprint')));
  document.getElementById('interactTouch').addEventListener('click',interact);
  window.addEventListener('resize',resize);
  reset();resize();requestAnimationFrame(frame);
})();
