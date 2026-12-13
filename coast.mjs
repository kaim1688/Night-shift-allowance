// All paths use the two source paintings' pixel coordinates, independent of device scale.
const wide = {
  w:1672, h:941,
  scarf:[1320,286,346,291],
  hem:`M1320 493 C1350 483 1368 454 1392 437 Q1409 422 1430 421
    C1470 420 1514 357 1567 342 C1609 329 1630 355 1655 341
    Q1647 359 1621 358 C1583 361 1581 398 1603 437
    C1616 467 1605 478 1580 474 C1547 470 1530 469 1507 492
    C1481 522 1458 541 1414 544 Q1375 546 1350 524 Q1332 514 1320 516Z`,
  // Equal time samples from the near track, around the lamp, then out to the headland.
  // x, rail height, apparent vehicle height. The last samples are behind the trees.
  rail:[[254,950,134],[457,850,110],[640,748,93],[791,665,78],[910,604,65],
    [1001,554,52],[1051,513,44],[1031,479,37],[974,461,31],[912,451,25],
    [854,445,20],[808,441,16],[775,439,12],[750,438,8]],
  foreground:`M0 633 Q152 710 330 785 L413 749 449 788 494 788 555 820
    617 813 686 829 772 812 900 812 900 941 0 941Z
    M956 676 Q957 580 983 538 Q992 517 1009 515 L1010 503 Q1029 487 1044 505
    L1045 514 Q1076 518 1081 546 L1106 712 994 721Z
    M685 423 L737 428 754 418 780 428 Q794 428 798 443 L782 476 685 476Z`
};
const tall = {
  w:841, h:1870,
  scarf:[594,365,223,205],
  hem:`M594 500 C618 494 626 473 649 464 Q658 460 674 458
    C708 449 729 400 776 403 Q797 410 809 405 Q804 417 785 418
    C763 425 767 448 777 468 Q791 497 764 494
    C721 484 712 507 686 528 Q655 552 624 531 Q610 520 594 520Z`,
  rail:[[4,807,108],[109,724,93],[207,655,77],[295,605,62],[365,559,49],
    [408,534,40],[415,510,34],[392,489,29],[361,477,24],[324,470,19],
    [287,465,16],[251,461,13],[222,459,10],[198,458,7]],
  foreground:`M0 570 L40 638 80 646 104 638 109 662 138 646 127 677 159 696 145 753
    265 785 267 840 0 840Z
    M367 617 Q364 559 383 530 L395 522 396 513 Q411 501 426 514
    L427 522 443 529 461 607 460 688 375 688Z
    M147 455 L188 452 206 451 Q218 451 224 465 L211 478 147 478Z`
};
const clamp = x => Math.max(0,Math.min(1,x));

function surface(w,h) {
  const canvas=document.createElement('canvas');
  canvas.width=w;
  canvas.height=h;
  return canvas.getContext('2d');
}

// The silk is attached at the collar. Cache the embroidered fabric and reconstruct
// just the slivers of wood revealed at its edges, never the whole painting.
function silk(image,art) {
  const [x,y,w,h]=art.scarf;
  const fabric=surface(w,h);
  fabric.translate(-x,-y);
  fabric.clip(new Path2D(art.hem));
  fabric.drawImage(image,0,0);
  const behind=surface(w,h);
  behind.save();
  behind.translate(-x,-y);
  const hem=new Path2D(art.hem);
  behind.lineWidth=art===tall?6:8;
  behind.lineJoin='round';
  behind.fill(hem);
  behind.stroke(hem);
  behind.restore();
  const mask=behind.getImageData(0,0,w,h).data;
  behind.drawImage(image,x,y,w,h,0,0,w,h);
  const src=behind.getImageData(0,0,w,h).data;
  const patch=behind.createImageData(w,h);
  for (let col=0;col<w;col++) {
    const pixel=row=>4*(row*w+col);
    const fade=clamp((col/w-.06)/.16);
    let row=0;
    while (row<h) {
      if (!mask[pixel(row)+3]) {row++;continue;}
      const top=row;
      while (row<h && mask[pixel(row)+3]) row++;
      // Extend nearby vertical grain behind each fold, including the fork at the tip.
      for (let r=top;r<row;r++) {
        const blend=clamp(((r-top)/(row-top)-.22)/.56);
        const to=pixel(r), upper=pixel(top-2), lower=pixel(row+1);
        for(let c=0;c<3;c++) patch.data[to+c]=src[upper+c]*(1-blend)+src[lower+c]*blend;
        patch.data[to+3]=mask[to+3]*fade;
      }
    }
  }
  behind.putImageData(patch,0,0);
  return {fabric:fabric.canvas,behind:behind.canvas};
}

export function hangScarf(parent,image,portrait) {
  const art=portrait?tall:wide;
  const [x,y,w,h]=art.scarf;
  const {fabric,behind}=silk(image,art);
  const ctx=surface(w,h);
  ctx.canvas.style.cssText=`position:absolute;left:${100*x/art.w}%;top:${100*y/art.h}%;width:${100*w/art.w}%;height:${100*h/art.h}%`;
  parent.querySelector('canvas')?.remove();
  parent.append(ctx.canvas);
  // A travelling wind wave with a fixed root. Each rib rolls in depth around
  // its centreline. Its projected width and reflected light change together.
  return (time,gust)=>{
    const wind=.8+.17*Math.sin(time*1.39)+.28*gust;
    const shade=ctx.createLinearGradient(0,0,w,0);
    ctx.clearRect(0,0,w,h);
    let previous=0;
    for (let col=0;col<w;col+=3) {
      const step=Math.min(3,w-col);
      const u=(col+step)/w;
      const phase=2.95*time-7.6*u+.35*Math.sin(time*1.22);
      const reach=clamp((u-.065)/.935);
      const force=reach*reach*(1.7-.7*reach)*wind;
      const lift=force*h*(.102*Math.sin(phase)+.035*Math.sin(1.69*phase+.52*time));
      const roll=force*(.54*Math.cos(phase-.48)+.2*Math.sin(phase*1.67));
      const scale=Math.cos(roll);
      const pivot=h*(.77-.51*u);
      ctx.setTransform(1,(lift-previous)/step,0,scale,col,previous+pivot*(1-scale));
      ctx.drawImage(fabric,col,0,step,h,0,0,step,h);
      previous=lift;
      if (col%12===0) {
        shade.addColorStop(col/w,roll>0 ? `rgba(255,201,112,${roll*.28})` : `rgba(52,0,19,${-roll*.38})`);
      }
    }
    ctx.resetTransform();
    ctx.globalCompositeOperation='source-atop';
    ctx.fillStyle=shade;
    ctx.fillRect(0,0,w,h);
    ctx.globalCompositeOperation='destination-over';
    ctx.drawImage(behind,0,0);
    ctx.globalCompositeOperation='source-over';
  };
}

// Each coupler follows the same rounded line. Interpolating scale along the
// track makes the engine reach the far side before the last carriage.
function track(rail,t) {
  if(t<0) return rail[0].map((v,j)=>v+t*(rail[1][j]-v));
  if(t>=rail.length-1) return rail.at(-1);
  const i=Math.min(rail.length-2,Math.floor(Math.max(0,t)));
  const f=t-i;
  const a=rail[i], b=rail[i+1];
  const prev=rail[i-1]||a, next=rail[i+2]||b;
  return a.map((v,j)=>v + (b[j]-v)*f*f*(3-2*f)
    + .5*f*(1-f)*((1-f)*(b[j]-prev[j])+f*(a[j]-next[j])));
}

function tail(ctx,x,y,r,h,tilt,last) {
  ctx.save();
  ctx.transform(r/30,tilt/30,0,h/100,x,y);
  ctx.fillStyle='#321c19';
  ctx.fillRect(-26,-13,52,10);
  ctx.fillStyle='#76190e';
  ctx.strokeStyle='#d3913d';
  ctx.lineWidth=1.8;
  ctx.beginPath();
  ctx.rect(-27,-78,54,65);
  ctx.fill(); ctx.stroke();
  ctx.fillStyle='#392322';
  ctx.beginPath();
  ctx.moveTo(-31,-72);
  ctx.bezierCurveTo(-30,-91,30,-91,31,-72);
  ctx.closePath();
  ctx.fill(); ctx.stroke();
  ctx.fillStyle='#42180f';
  ctx.fillRect(-10,-65,20,49);
  ctx.strokeRect(-10,-65,20,49);
  ctx.fillStyle='#ffcb63';
  ctx.fillRect(-7,-61,14,22);
  ctx.fillRect(-23,-61,9,22);
  ctx.fillRect(14,-61,9,22);
  ctx.fillStyle='#fcdb80';
  ctx.fillRect(-27,-35,54,2);
  ctx.fillRect(-27,-18,54,2);
  if (last) {
    ctx.shadowBlur=6;
    ctx.shadowColor='#f20';
    for(const side of [-18,18]) {
      ctx.fillStyle='#f4230c';
      ctx.beginPath(); ctx.arc(side,-25,5,0,Math.PI*2); ctx.fill();
      ctx.fillStyle='#fff6c5';
      ctx.beginPath(); ctx.arc(side,-25,2.6,0,Math.PI*2); ctx.fill();
    }
  }
  ctx.restore();
}

function carriage(ctx,train,front,back,left,right,last) {
  const [fx,fy,fh]=front, [x,y,h]=back;
  const dx=fx-x, dy=fy-y;
  const facing=Math.abs(dy)/Math.max(.01,Math.hypot(dx,dy));
  const side=dx<0?-1:1;
  const width=.044+.46*facing;
  const tilt=.103*(1-facing);
  // Project a point along the car, across its roof and above the rail.
  function point(u,v,z) {
    const scale=h+(fh-h)*u;
    return [x+dx*u+side*width*scale*v,y+dy*u+(tilt*v-z)*scale];
  }
  const panel=(a,b,c,d,fill)=>{
    ctx.fillStyle=fill;
    ctx.beginPath();
    ctx.moveTo(...a); ctx.lineTo(...b); ctx.lineTo(...c); ctx.lineTo(...d);
    ctx.fill();
  };
  panel(point(0,-1,0),point(0,1,0),point(1,1,0),point(1,-1,0),'#29191085');
  const engine=left>.6;
  if (engine) {
    const boiler=ctx.createLinearGradient(...point(.51,-.44,.62),...point(.51,.73,.54));
    boiler.addColorStop(0,'#563524');
    boiler.addColorStop(.38,'#b37946');
    boiler.addColorStop(1,'#351819');
    panel(point(.32,-.42,.62),point(.81,-.42,.62),point(.9,.93,.41),point(.31,.93,.41),boiler);
    ctx.lineWidth=.018*h;
    ctx.strokeStyle='#f1ba60';
    for(const u of [.53,.68]) {
      ctx.beginPath();
      ctx.moveTo(...point(u,-.42,.62));
      ctx.quadraticCurveTo(...point(u,.23,.75),...point(u,1,.52));
      ctx.stroke();
    }
  }
  const end=engine ? .45:.99, top=engine ? .89:.77;
  const corner=point(0,-.93,top);
  const near=point(0,1,top);
  const along=point(end,-.93,top);
  // Align the bronze roof's reflected light across the direction of travel.
  const vx=along[0]-corner[0], vy=along[1]-corner[1];
  const k=((near[0]-corner[0])*vy-(near[1]-corner[1])*vx)/(vx*vx+vy*vy || 1);
  const roof=ctx.createLinearGradient(...corner,corner[0]+k*vy,corner[1]-k*vx);
  for (const [stop,colour] of [[0,'#a96225'],[.08,'#ffdd8d'],[.15,'#573126'],[.52,'#926047'],[.72,'#693a23'],[1,'#341918']]) roof.addColorStop(stop,colour);
  panel(corner,along,point(end,1,top-.13),point(0,1,top-.13),roof);
  ctx.lineWidth=h*.012;
  ctx.strokeStyle='#f5be6e';
  for(const u of (engine?[.13,.33]:[.2,.5,.8])){
    ctx.beginPath();
    ctx.moveTo(...point(u,-.93,top));
    ctx.quadraticCurveTo(...point(u,0,top+.13),...point(u,1,top-.015));
    ctx.stroke();
  }
  // Project the illustrated side as one face to keep the wheels and windows continuous.
  const [bx,by]=point(0,1,.65);
  const [ex,ey]=point(1,1,.65);
  const height=(h+fh)*.5;
  if (Math.abs(ex-bx)>.4) {
    ctx.save();
    ctx.transform(ex-bx,ey-by,0,height,bx,by);
    ctx.imageSmoothingQuality='medium';
    ctx.drawImage(train,left*train.naturalWidth,0,(right-left)*train.naturalWidth,train.naturalHeight,0,-.35,1,1);
    ctx.restore();
  }
  tail(ctx,x,y,width*h,h,side*tilt*h,last);
}

// Restore the foreground silhouette in front of the rails. The rear lamps
// actually pass behind the headland before the ride is retired.
export function drawCoast(ctx,train,map,portrait,p) {
  const art=portrait?tall:wide;
  const lead=15.3*p-.4;
  const cars=[[.602,1,1.00],[.302,.602,.79],[0,.302,.79]];
  art.mask ??= new Path2D(`M0 0H${art.w}V${art.h}H0Z ${art.foreground}`);
  ctx.save();
  ctx.translate(map.x,map.y);
  ctx.scale(map.w/art.w,map.h/art.h);
  ctx.clip(art.mask,'evenodd');
  let t=lead;
  for(const [left,right,span] of cars) {
    if(t>0 && t-span<12.35) {
      const front=track(art.rail,t);
      const back=track(art.rail,t-span);
      ctx.save();
      // Each carriage softens in the sea haze only after crossing the bridge.
      ctx.globalAlpha=clamp((12.35-t+span)/1.25);
      carriage(ctx,train,front,back,left,right,left===0);
      ctx.restore();
    }
    t-=span;
  }
  ctx.restore();
}
