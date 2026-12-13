import {hangScarf, drawCoast} from './coast.mjs?v=2.0.0-mobile';
const $ = id => document.getElementById(id);
const root = document.documentElement;
const stage = $('cat-station');
const canvas = $('breeze');
const pen = canvas.getContext('2d');
const dialog = $('preferences');
const souvenir = $('souvenir');
const portrait = matchMedia('(max-aspect-ratio:13/20)');
const reduced = matchMedia('(prefers-reduced-motion:reduce)');
const load = key => { try { return localStorage.getItem(key); } catch { return null; } };
const save = (key, value) => { try { localStorage.setItem(key,value); } catch {} };
const qualityOptions = {
  lite: [0, 0, 0, '省電模式保留站景和文字回應，停用持續動畫。'],
  balanced: [30, 1400000, 23, '少量花瓣與星光，適合一般電腦與手機。'],
  epic: [60, 3200000, 52, '更密的花雨、星光與列車光軌，耗電量較高。']
};
const pref = load('calico-quality');
let quality = Object.hasOwn(qualityOptions,pref) ? pref : 'balanced';
let paused = load('calico-motion') === 'off';
let night = load('theme') === 'dark';
let visible = true, inStation = true, running = false, greetingTimer;
let frame = 0, last = 0, time = 0, width, height, map;
let ride, wish, nextRide = 2;
const train = new Image();
const motes = Array.from({length:52}, () => ({
  x:Math.random(), y:Math.random(), phase:Math.random()*Math.PI*2,
  size:2+Math.random()*5, speed:.022+Math.random()*.055
}));

function label(element, text) {
  element.title = text;
  element.setAttribute('aria-label',text);
}

// A native image owns the scenery. Decorative canvas work never replaces it.
let currentArt;
const retryArt=$('retry-art');
function prepareScarf() {
  if (!running || currentArt.scarf !== undefined) return;
  try {
    currentArt.scarf=hangScarf(currentArt.layer,currentArt.image,portrait.matches);
  } catch {
    // A restricted or exhausted canvas must not break the file picker.
    currentArt.scarf=null;
  }
}

function loadPainting(retry=false) {
  clearTimeout(currentArt?.timer);
  const name=night?'stars':'sunset';
  const layer=stage.querySelector('.'+name);
  const art=currentArt={layer};
  retryArt.hidden=true;
  const show=image=>{
    if (currentArt!==art || art.image) return;
    clearTimeout(art.timer);
    art.image=image;
    layer.replaceChildren(image);
    stage.dataset.scene=name;
    retryArt.hidden=true;
    sync();
  };
  const cached=layer.querySelector('img');
  if (cached?.naturalWidth) return show(cached);

  // Retain the previous theme until its replacement is ready. Never run eyes,
  // lights or trains by themselves. Keep the file chooser usable throughout.
  sync();
  const base='./assets/'+name+(portrait.matches?'-tall':'');
  const formats=portrait.matches ? ['jpeg','webp'] : ['webp','jpeg'];
  const suffix=retry?'?retry='+Date.now():'?v=mobile1';
  function request(index) {
    const image=new Image();
    image.alt='';
    image.fetchPriority='high';
    image.onload=()=>show(image);
    // A slow primary may still win while the backup is being fetched.
    const next=()=>{
      if (currentArt!==art || art.image) return;
      image.onerror=null;
      clearTimeout(art.timer);
      if (index===0) request(1);
      else retryArt.hidden=false;
    };
    image.onerror=next;
    art.timer=setTimeout(next,6500);
    image.src=base+'.'+formats[index]+suffix;
  }
  request(0);
}
retryArt.onclick=()=>loadPainting(true);
window.addEventListener('online',()=>{if (!retryArt.hidden) loadPainting(true);});

function setTheme() {
  root.dataset.theme = night ? 'dark' : 'light';
  $('chapter').textContent = night ? '星海歸燈' : '潮映落霞';
  for (const button of document.querySelectorAll('.theme')) {
    label(button, night ? '切換夕照' : '切換星夜');
    button.setAttribute('aria-pressed',String(night));
  }
  loadPainting();
}
for (const button of document.querySelectorAll('.theme')) {
  button.addEventListener('click', () => {
    stage.classList.add('crossfade');
    night = !night;
    setTheme();
    save('theme',root.dataset.theme);
  });
}
portrait.addEventListener('change', () => {
  for(const layer of stage.querySelectorAll('.painting')) layer.replaceChildren();
  delete stage.dataset.scene;
  setTheme();
  measure();
});
setTheme();

export function greet(action, text, duration=2500) {
  clearTimeout(greetingTimer);
  stage.classList.remove('patting','eating','confused');
  if (action) stage.classList.add(action);
  $('cat-greeting').textContent = text;
  if (text) greetingTimer = setTimeout(() => greet('',''),duration);
}
$('pet-head').onclick = () => greet('patting','呼嚕，今天也辛苦了。',2000);
$('pet-cat').onclick = $('bento').onclick = () => greet('eating','喵，夜點開動！你也記得休息。',3100);
$('station-sign').onclick = () => depart(false);
$('lighthouse').onclick = () => depart(true);
$('lantern').onclick = () => {
  greet('', '願每一班車都平安到站。');
  if (running) wish = time;
};

function depart(sky) {
  if (running) {
    ride = {start:time,sky};
    nextRide = time + 38;
  }
  greet('', sky ? '星河夢境號，往浮島出發！' : '海棠號，下一站是橘貓小站。');
}

function measure() {
  if (!running) return;
  const area = stage.getBoundingClientRect();
  const art = stage.querySelector('.scenery').getBoundingClientRect();
  width = area.width;
  height = area.height;
  if (!width || !height) return;
  const density = Math.min(devicePixelRatio, Math.sqrt(qualityOptions[quality][1] / (width*height)));
  canvas.width = Math.round(width*density);
  canvas.height = Math.round(height*density);
  pen.setTransform(canvas.width/width,0,0,canvas.height/height,0,0);
  map = {x:art.left-area.left,y:art.top-area.top,w:art.width,h:art.height};
}
new ResizeObserver(measure).observe(stage);
new ResizeObserver(measure).observe(stage.querySelector('.scenery'));

function sync() {
  const muted = paused || reduced.matches || quality==='lite';
  const motion = $('motion');
  label(motion, reduced.matches ? '系統已啟用減少動態效果' : muted ? '開啟動畫' : '暫停動畫');
  motion.disabled = reduced.matches;
  motion.setAttribute('aria-pressed',String(!muted));
  motion.querySelector('path').setAttribute('d',muted?'M8 5v14l11-7Z':'M8 5v14M16 5v14');
  $('quality-note').textContent = reduced.matches ? '系統已啟用減少動態效果，本站會維持靜態。' : qualityOptions[quality][3];
  document.querySelector('input[value="' + quality + '"]').checked = true;
  running = !!currentArt?.image && !!pen && !muted && visible && inStation && !document.hidden && !dialog.open && !souvenir.open;
  stage.classList.toggle('cat-awake',running);
  cancelAnimationFrame(frame);
  if (running) {
    if (!train.src) train.src='./assets/express.webp';
    prepareScarf();
    measure();
    last = 0;
    frame = requestAnimationFrame(paint);
  } else {
    canvas.width = canvas.height = 1;
    if (muted || !inStation) { ride = null; wish = undefined; }
  }
}
export function station(active) {
  inStation = active;
  if (!active) greet('','');
  sync();
}
new IntersectionObserver(([entry]) => {
  visible = entry.isIntersecting;
  sync();
}).observe(stage);
document.addEventListener('visibilitychange',sync);
reduced.addEventListener('change',sync);
$('motion').onclick = () => {
  if (quality==='lite') { quality='balanced'; paused=false; save('calico-quality',quality); }
  else paused = !paused;
  save('calico-motion',paused?'off':'on');
  sync();
};
$('settings').onclick = () => { dialog.showModal(); sync(); };
$('close-settings').onclick = () => dialog.close();
dialog.addEventListener('close',sync);
dialog.addEventListener('change',event => {
  quality = event.target.value;
  paused = false;
  save('calico-motion','on');
  save('calico-quality',quality);
  sync();
});

// A souvenir uses only the two local illustrations and the date, never imported data.
const keepsake = $('keepsake');
const photo = new Image();
const seal = new Image();
let issueDate;
$('journal').onclick = $('find-ticket').onclick = async () => {
  if (dialog.open) dialog.close();
  souvenir.showModal();
  sync();
  $('save-ticket').disabled = true;
  $('ticket-status').textContent = '正在蓋上站長的掌印…';
  try {
    if (!photo.src) {
      photo.src = './assets/reunion.webp';
      seal.src = './assets/seal.svg';
    }
    await Promise.all([photo.decode(), seal.decode()]);
    issueDate = new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Taipei'}).format(new Date());
    drawTicket(keepsake.getContext('2d'));
    keepsake.hidden = false;
    $('ticket-status').textContent = '';
    $('save-ticket').disabled = false;
  } catch {
    $('ticket-status').textContent = '紀念票未能載入，請稍後再試。';
  }
};
$('close-souvenir').onclick = () => souvenir.close();
souvenir.addEventListener('close',sync);
$('save-ticket').onclick = () => {
  keepsake.toBlob(blob => {
    if (!blob) {
      $('ticket-status').textContent = '無法儲存，請重試。';
      return;
    }
    const link = document.createElement('a');
    link.download = '三花貓小站_雙站紀念票_' + issueDate + '.png';
    link.href = URL.createObjectURL(blob);
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(()=>URL.revokeObjectURL(link.href),15000);
  });
};

function drawTicket(ctx) {
  ctx.fillStyle='#ffefd0';
  ctx.fillRect(0,0,1600,1040);
  ctx.drawImage(photo,32,32,1536,768);
  ctx.strokeStyle='#9e592c';
  ctx.lineWidth=3;
  ctx.strokeRect(16,16,1568,1008);
  ctx.lineWidth=1.5;
  ctx.strokeRect(24,24,1552,992);
  ctx.fillStyle='#94391f';
  ctx.font='bold 33px "Microsoft JhengHei",sans-serif';
  ctx.fillText('海 棠 號    /    海 線 紀 念 票',76,873);
  ctx.fillStyle='#391e18';
  ctx.font='bold 68px "Songti TC","PMingLiU",serif';
  ctx.fillText('三花貓小站',74,966);
  ctx.fillText('橘貓小站',681,966);
  ctx.lineWidth=4;
  ctx.beginPath();
  ctx.moveTo(464,941); ctx.lineTo(630,941); ctx.lineTo(602,924); ctx.stroke();
  ctx.save();
  ctx.setLineDash([10,10]);
  ctx.beginPath(); ctx.moveTo(1040,812); ctx.lineTo(1040,1012); ctx.stroke();
  ctx.restore();
  ctx.fillStyle='#654432';
  ctx.font='bold 33px "Microsoft JhengHei",sans-serif';
  ctx.fillText('乘 車 紀 念',1100,882);
  ctx.font='bold 42px Georgia,serif';
  ctx.fillText(issueDate.replaceAll('-','.'),1100,951);
  ctx.save();
  ctx.translate(1454,912); ctx.rotate(.15);
  ctx.drawImage(seal,-66,-66,132,132);
  ctx.restore();
}

function glow(x,y,radius,color) {
  const light = pen.createRadialGradient(x,y,0,x,y,radius);
  light.addColorStop(0,'#ffffdb');
  light.addColorStop(.2,color);
  light.addColorStop(1,'transparent');
  pen.fillStyle=light;
  pen.fillRect(x-radius,y-radius,radius*2,radius*2);
}

function breeze() {
  const total = qualityOptions[quality][2];
  for (let i=0; i<total; i++) {
    const {x,y,phase,size,speed}=motes[i];
    const t = phase+time*1.4;
    const px = ((x + time*speed*.32)%1)*width + Math.sin(t)*20;
    const py = ((y + time*speed*(night?-.32:1))%1+1)%1*height;
    // Keep the title and the file picker clear of bright foreground particles.
    if (width/height <= 1.2 ? py>height*.45 && py<height*.9 && px>width*.09 && px<width*.91
      : px<width*.4 && py>height*.24 && py<height*.79) continue;
    pen.save();
    if (night) {
      pen.globalAlpha=.5+Math.sin(t)*.42;
      glow(px,py,size*1.65, i%4 ? '#ffb638' : '#8ee6ff');
    } else {
      pen.translate(px,py);
      pen.rotate(t*.74);
      pen.scale(.72+Math.sin(t)*.3,1);
      pen.globalAlpha=.76;
      pen.fillStyle = i%3 ? '#f45943' : '#fff9e5';
      pen.strokeStyle='#ffe4b995';
      pen.beginPath();
      pen.ellipse(0,0,size*.62,size*1.32,0,0,Math.PI*2);
      pen.fill(); pen.stroke();
    }
    pen.restore();
  }
}

// The sky train follows its trail into the floating islands.
function starRoute(t) {
  const tall = portrait.matches;
  const x = -.08+t*(tall ? .43 : .60);
  const y = (tall ? .132 : .2) + Math.sin(t*5.55)*(tall ? .024 : .069);
  return [map.x+x*map.w,map.y+y*map.h];
}

function locomotive() {
  if (!ride || !train.naturalWidth) return;
  const {sky,start} = ride;
  const p = (time-start)/(sky ? 8 : 11);
  if (p>=1) { ride=null; return; }
  if (!sky) {
    drawCoast(pen,train,map,portrait.matches,p);
    return;
  }
  pen.save();
  pen.globalAlpha=Math.min(1,p*8,(1-p)*10);
  pen.beginPath();
  for(let i=0;i<=100;i++) pen.lineTo(...starRoute(i/100));
  pen.strokeStyle=night?'#ffdf93':'#fff3ce';
  pen.shadowColor='#ffb44d'; pen.shadowBlur=5;
  pen.lineWidth=1.4; pen.stroke();
  for(let i=0;i<42;i++) glow(...starRoute((i/42+p*.17)%1),3.5,'#ffcd68');
  pen.shadowBlur=0;
  const length = Math.min(width*.27,210)*(1-.96*p*p);
  const distance = starRoute(1)[0] - starRoute(0)[0];
  const front = 1-(1-p)**1.55;
  for (const [left,right] of [[0,.302],[.302,.602],[.602,1]]) {
    const t = front - (1-(left+right)/2)*length/distance;
    const [x,y] = starRoute(t);
    const [x2,y2] = starRoute(t+.002);
    const w = length*(right-left);
    const h = length*train.naturalHeight/train.naturalWidth;
    pen.save();
    pen.translate(x,y); pen.rotate(Math.atan2(y2-y,x2-x));
    pen.drawImage(train,left*train.naturalWidth,0,(right-left)*train.naturalWidth,train.naturalHeight,-w/2,-h,w+.5,h);
    if (right===1) glow(w/2,-h*.5,h*.47,'#ffce69');
    pen.restore();
  }
  pen.restore();
}

function lantern() {
  if (wish===undefined) return;
  const p=(time-wish)/5;
  if (p>1) { wish=undefined; return; }
  const tall = portrait.matches;
  const x=map.x+map.w*((tall ? .49 : .616)-p*(tall ? .32 : .18))+16*Math.sin(p*9);
  const y=map.y+map.h*(tall ? .33 : .68)*(1-p);
  pen.save();
  pen.globalAlpha=Math.min(1,p*10,(1-p)*5);
  pen.translate(x,y);
  pen.scale(1-p*.72,1-p*.72);
  glow(0,0,46,'#ff9541cc');
  pen.fillStyle='#ed6124';
  pen.strokeStyle='#ffe09e';
  pen.beginPath();
  pen.moveTo(-9,15); pen.lineTo(-14,-12); pen.quadraticCurveTo(0,-19,14,-12);
  pen.lineTo(9,15); pen.closePath(); pen.fill(); pen.stroke();
  glow(0,5,15,'#ffda60');
  pen.restore();
}
function paint(now) {
  frame=requestAnimationFrame(paint);
  if (!map || now-last<1000/qualityOptions[quality][0]-1) return;
  time += last ? Math.min(.08,(now-last)/1000) : 0;
  last=now;
  pen.clearRect(0,0,width,height);
  if (time>=nextRide) { ride={start:time,sky:false}; nextRide=time+38; }
  const gust = ride && !ride.sky ? Math.exp(-((time-ride.start-3.8)**2)/1.7) : 0;
  currentArt.scarf?.(time,gust);
  locomotive(); breeze(); lantern();
}
