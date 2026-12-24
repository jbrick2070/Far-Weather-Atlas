/* Right-hand flight instrument. The face and needle share one physical plane. */
(() => {
  "use strict";

  const pixels = { width:512, height:384 };
  const dial = { x:256, y:265, radius:178 };
  const width = .425, height = .335;
  const yaw = -.30, cosine = Math.cos(yaw), sine = Math.sin(yaw);
  const point = (x,y,z) => [1.205+x*cosine+z*sine,-.474+y,-1.68+z*cosine-x*sine];
  const pixel = (x,y,z) => point((x/pixels.width-.5)*width,(.5-y/pixels.height)*height,z);
  const angle = fraction => -Math.PI+.34+fraction*(Math.PI-.68);
  const needlePoint = (t,r) => [dial.x+r*Math.cos(angle(t)),dial.y+r*Math.sin(angle(t))];

  function body() {
    const values = [];
    const quad = (a,b,c,d,color) => [a,b,c,a,c,d].forEach(v => values.push(...point(...v),...color));
    const casing = [[-.222,-.155],[-.195,-.185],[.195,-.185],[.222,-.155],[.222,.155],[.195,.185],[-.195,.185],[-.222,.155]];
    const brass = [.54,.39,.22], petrol = [.11,.21,.22], black = [.033,.065,.069];
    const size = (xy,factor,z) => [xy[0]*factor,xy[1]*factor,z];
    quad([-.211,-.175,-.009],[.211,-.175,-.009],[.211,.175,-.009],[-.211,.175,-.009],black);
    for (let i=0;i<casing.length;i++) {
      const a = casing[i], b = casing[(i+1)%casing.length];
      const glow = .76+.20*Math.cos((i-3)*Math.PI/4);
      quad(size(a,1.06,-.089),size(b,1.06,-.089),size(b,1.06,-.023),size(a,1.06,-.023),petrol.map(c => c*glow));
      quad(size(a,1.06,-.023),size(b,1.06,-.023),size(b,1,.005),size(a,1,.005),brass.map(c => c*glow));
      quad(size(a,1,.005),size(b,1,.005),size(b,.94,.001),size(a,.94,.001),black);
    }
    for (const x of [-.12,.12]) {
      const a = x-.029, b = x+.029;
      quad([a,-.363,.008],[b,-.363,.008],[b,-.15,-.027],[a,-.15,-.027],petrol);
      quad([a,-.363,.008],[b,-.363,.008],[b,-.363,-.14],[a,-.363,-.14],black);
    }
    return new Float32Array(values);
  }

  function surface() {
    const corners = [[0,0],[1,0],[1,1],[0,1]];
    return [0,1,2,0,2,3].flatMap(i => {
      const [u,v] = corners[i];
      return [...pixel(u*pixels.width,v*pixels.height,.003),u,v];
    });
  }

  function paint(ctx, roll) {
    ctx.fillStyle = "#142225";
    ctx.fillRect(0,0,pixels.width,pixels.height);
    ctx.fillStyle = "#0b1416";
    ctx.fillRect(11,11,490,362);
    ctx.textAlign = "center";
    ctx.fillStyle = "#eaca91";
    ctx.font = "650 31px sans-serif";
    ctx.fillText("ROLL GAUGE",256,54);
    for (const [start,end,color] of [[0,.5,"#8f6147"],[.5,1,"#69a69b"]]) {
      ctx.beginPath();
      ctx.strokeStyle = color;
      ctx.lineWidth = 12;
      ctx.arc(dial.x,dial.y,dial.radius,angle(start),angle(end));
      ctx.stroke();
    }
    for (let i=0;i<=12;i++) {
      const t = i/12;
      ctx.beginPath();
      ctx.strokeStyle = i === 6 ? "#ffe3a1" : "#d1ddcd";
      ctx.lineWidth = i === 6 ? 7 : i%3 === 0 ? 5 : 3;
      ctx.moveTo(...needlePoint(t,dial.radius-6));
      ctx.lineTo(...needlePoint(t,dial.radius-(i%3 === 0 ? 37 : 24)));
      ctx.stroke();
    }
    ctx.fillStyle = "#ffdb9c";
    ctx.font = "650 23px sans-serif";
    ctx.fillText("TARGET",256,143);
    ctx.font = "650 31px monospace";
    ctx.fillText("0",71,238);
    ctx.fillText("2×",442,238);
    ctx.fillStyle = "#202d2c";
    ctx.fillRect(66,302,380,55);
    ctx.fillStyle = roll?.success === true ? "#b5e5ca" : "#f5e8c9";
    ctx.font = "650 38px monospace";
    ctx.fillText(roll ? `${roll.total} / ${roll.target}` : "READY",256,342);
  }

  function needle(fraction) {
    const tip = needlePoint(fraction,dial.radius-15);
    const t = angle(fraction), x = Math.cos(t+Math.PI/2), y = Math.sin(t+Math.PI/2);
    const left = [dial.x+x*8,dial.y+y*8], right = [dial.x-x*8,dial.y-y*8];
    const tail = needlePoint(fraction,-28);
    const out = [];
    const face = (vertices,color,z) => vertices.forEach(([px,py]) => out.push(...pixel(px,py,z),...color));
    face([tip,left,right],[1,.44,.22],.012);
    face([tail,right,left],[.82,.30,.14],.012);
    for (let i=0;i<14;i++) {
      const ring = j => [dial.x+14*Math.cos(j*Math.PI/7),dial.y+14*Math.sin(j*Math.PI/7)];
      face([[dial.x,dial.y],ring(i),ring(i+1)],[.86,.69,.42],.014);
    }
    return new Float32Array(out);
  }

  window.RollGauge = Object.freeze({pixels,body,surface,paint,needle});
})();
