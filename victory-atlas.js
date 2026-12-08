/* The flight log supplies the outbound route. Each receiving station relays it twice. */
(() => {
  "use strict";
  const duration = 7200;
  const crossing = 3600;
  const clamp = value => Math.max(0,Math.min(1,value));

  function create(log) {
    const lanes = {pilot:-14, rigger:14, listener:0};
    const route = [{x:20,y:129}];
    let signature = 17;
    for (const [i,entry] of log.entries()) {
      const lane = lanes[entry.skill] ?? 0;
      const y = 98 + 23*Math.sin(.9+i*1.03) + lane + (entry.success ? -4 : 9);
      route.push({x:42+i*27.5, y, passed:entry.success, sector:entry.sector});
      signature = (Math.imul(signature,31) + lane + (entry.success ? 7 : 1)) >>> 0;
    }
    const links = [];
    function random() {
      signature = (Math.imul(signature,1664525)+1013904223) >>> 0;
      return signature/4294967296;
    }
    function relay(from, low, high, depth, start) {
      if (depth === 4) return;
      const split = low+(high-low)*(.43+.14*random());
      for (const [a,b] of [[low,split],[split,high]]) {
        const to = {x:from.x+60-depth*8+12*(random()-.5), y:a+(b-a)*(.36+.28*random())};
        const end = start+480+85*random();
        links.push({from,to,depth,start,end});
        relay(to,a,b,depth+1,end+135+60*random());
      }
    }
    relay(route[route.length-1],16,171,0,crossing+180);
    return {route,links};
  }

  // Static paper marks are shared by the screen chart and the cockpit instrument.
  const stars = Array.from({length:92},(_,i) => ({
    x:((i*173+67)%479)+.6*Math.sin(i), y:(i*71+13*i*i+19)%196,
    radius:i%11 === 0 ? 1.05 : .57
  }));
  const contours = Array.from({length:10},(_,band) =>
    Array.from({length:49},(_,i) => {
      const x = i*10;
      return {x,y:158+band*4.4+16*Math.sin(x*.017+band*.055)+9*Math.sin(x*.031+band*.08)-.16*x};
    }));

  function draw(ctx,map,elapsed,x,y,width,height) {
    if (width <= 0 || height <= 0) return;
    const sx = width/480, sy = height/200, unit = Math.min(sx,sy);
    ctx.save();
    ctx.translate(x,y);
    ctx.beginPath(); ctx.rect(0,0,width,height); ctx.clip();
    const paper = ctx.createLinearGradient(0,0,width,height);
    paper.addColorStop(0,"#101e28"); paper.addColorStop(.58,"#172d35"); paper.addColorStop(1,"#0c1c26");
    ctx.fillStyle = paper; ctx.fillRect(0,0,width,height);
    function line(a,b,color,weight) {
      ctx.beginPath(); ctx.moveTo(a.x*sx,a.y*sy); ctx.lineTo(b.x*sx,b.y*sy);
      ctx.strokeStyle = color; ctx.lineWidth = weight*unit; ctx.stroke();
    }
    function dot(p,r,color,ring = false) {
      ctx.beginPath(); ctx.arc(p.x*sx,p.y*sy,r*unit,0,Math.PI*2);
      if (ring) { ctx.strokeStyle=color; ctx.lineWidth=1.15*unit; ctx.stroke(); }
      else { ctx.fillStyle=color; ctx.fill(); }
    }
    function missed(p,color) {
      const cx=p.x*sx, cy=p.y*sy, r=4.3*unit;
      ctx.beginPath(); ctx.moveTo(cx,cy-r); ctx.lineTo(cx+r,cy);
      ctx.lineTo(cx,cy+r); ctx.lineTo(cx-r,cy); ctx.closePath();
      ctx.fillStyle="#152931"; ctx.fill();
      ctx.strokeStyle=color; ctx.lineWidth=1.5*unit; ctx.stroke();
    }
    ctx.lineWidth = .8*unit;
    ctx.strokeStyle = "#34505a";
    ctx.beginPath();
    for (const points of contours) {
      ctx.moveTo(points[0].x*sx,points[0].y*sy);
      for (let i=1;i<points.length;i++) ctx.lineTo(points[i].x*sx,points[i].y*sy);
    }
    ctx.stroke();
    for (const star of stars) dot(star,star.radius,"#7b979b");
    for (let i=0;i<12;i++) {
      const x = (i+.5)*40;
      line({x,y:3},{x,y:i%3 ? 6 : 10},"#648087",.85);
    }
    const route = map.route, legs = route.length-1;
    const progress = clamp(elapsed/crossing)*legs;
    for (let i=1;i<=legs;i++) {
      const a=route[i-1], b=route[i], amount=clamp(progress-i+1);
      line(a,b,"#516266",1.0);
      if (amount > 0) {
        const head = {x:a.x+(b.x-a.x)*amount, y:a.y+(b.y-a.y)*amount};
        line(a,head,"#eda966",1.9);
        if (amount < 1) { dot(head,5,"#b775447f"); dot(head,2.5,"#fff1bf"); }
      }
      if (b.passed) dot(b,2.7,amount < 1 ? "#688084" : "#ffcf8b");
    }
    const origin = route[0];
    ctx.beginPath();
    ctx.moveTo((origin.x+5)*sx,origin.y*sy);
    ctx.lineTo((origin.x-4)*sx,(origin.y-3.8)*sy);
    ctx.lineTo((origin.x-2)*sx,(origin.y+3.8)*sy);
    ctx.closePath(); ctx.fillStyle="#ffe1a2"; ctx.fill();
    // Paint the hollow symbols over both legs at each junction.
    route.forEach((stop,i) => {
      if (stop.passed === false) missed(stop,i <= progress ? "#ffc78a" : "#799094");
    });

    for (const {from,to,depth,start,end} of map.links) {
      if (elapsed <= start) continue;
      const amount = clamp((elapsed-start)/(end-start));
      const head = {x:from.x+(to.x-from.x)*amount,y:from.y+(to.y-from.y)*amount};
      line(from,head,["#a2d8c8","#8ac1b6","#76a9a3","#689896"][depth],1.65-depth*.19);
      if (amount < 1) { dot(head,2.2,"#d4f2dc"); continue; }
      const echo = clamp((elapsed-end)/530);
      if (echo < 1) dot(to,3+echo*7,`rgba(176,231,208,${(1-echo)*.62})`,true);
      if (depth < 2) dot(to,6.8-depth,"#a1ddc527");
      dot(to,3.5-depth*.48,"#d5edcf");
    }
    const station = route[legs];
    dot(station,6.2,elapsed >= crossing ? "#ebc786" : "#778d8d",true);
    if (elapsed >= crossing) {
      const glow = ctx.createRadialGradient(station.x*sx,station.y*sy,0,station.x*sx,station.y*sy,18*unit);
      glow.addColorStop(0,"#ffc37c67"); glow.addColorStop(1,"#ffc37c00");
      dot(station,18,glow); dot(station,2.8,"#fff0bc");
    }
    ctx.fillStyle="#a9bcbc";
    ctx.textAlign="left"; ctx.textBaseline="top"; ctx.font=`${Math.max(9.5,12*unit)}px monospace`;
    ctx.fillText("Skiff",Math.max(3,(origin.x-9)*sx),(origin.y+9)*sy);
    ctx.textAlign="right";
    const captionY = Math.min(...route.map(p => p.y))-23;
    ctx.fillText("The Last Window",(station.x-4)*sx,captionY*sy);
    line({x:station.x,y:captionY+9},{x:station.x,y:station.y-10},"#81969980",.9);

    // A flight-log miss is a hollow diamond. A reply is a pale signal point.
    ctx.textAlign="left"; ctx.textBaseline="middle";
    const keyY=188;
    let keyX=18*sx;
    function key(label,mark) {
      mark({x:keyX/sx,y:keyY});
      keyX+=8*unit;
      ctx.fillStyle="#c1d0ca"; ctx.fillText(label,keyX,keyY*sy);
      keyX+=ctx.measureText(label).width+16*unit;
    }
    key("Passed",p => dot(p,2.8,"#ffcf8b"));
    if (route.some(p => p.passed === false)) key("Missed",p => missed(p,"#ffc78a"));
    key("Replies",p => dot(p,3.1,"#d5edcf"));
    ctx.restore();
  }
  window.VictoryAtlas = Object.freeze({create,draw,duration});
})();
