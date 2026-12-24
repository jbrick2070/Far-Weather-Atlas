/* The skiff's mechanical barograph. Local dimensions are millimetres above
   the foot. Only the pen, pilot light and moving ink need another upload. */
(() => {
  "use strict";

  const { PI, sin, cos } = Math;
  const enamel = [.135,.27,.285], seal = [.065,.082,.085], brass = [.73,.48,.24];
  const edge = [.90,.69,.41], ivory = [.88,.79,.62], ink = [.12,.095,.08];
  const shade = (color, light) => color.map(c => Math.min(1, c*light));

  function mesh(layout) {
    const { x = -1.07, y = -.42, z = -1.49 } = layout?.recorder || {};
    const vertices = [];
    const c = cos(.49), s = sin(.49);
    function vertex([u,v,w], color) {
      vertices.push(x+(u*c+w*s)/1000, y+(v-112)/1000, z+(w*c-u*s)/1000, ...color);
    }
    function tri(a,b,c,color) {
      vertex(a,color); vertex(b,color); vertex(c,color);
    }
    function quad(a,b,c,d,color) {
      tri(a,b,c,color); tri(a,c,d,color);
    }
    function face(x,y,z,r,color,count = 12,sweep = 2*PI) {
      const point = i => [x+r*cos(i*sweep/count),y+r*sin(i*sweep/count),z];
      for (let i=0; i<count; i++) tri([x,y,z],point(i),point(i+1),color);
    }
    return { tri, quad, face, finish: () => new Float32Array(vertices) };
  }

  // The chart and the pen follow the same cylinder around the take-up drum.
  const roll = (x,a,r = 68) => [x,85+r*cos(a),-31+r*sin(a)];
  const dial = (a,r,z) => [r*sin(a),165+r*cos(a),z];

  // Measured on the baked housing. The front of its paper is curved around
  // the drum and steeper at the upper lip. Dimensions follow mesh().
  const bakedDrum = [45.7,45.15,44.6,44.15,43.7,42.3,40.5,38.2,35.5,31.4,27.2,20.8,12.7];
  function bakedChart(x,angle) {
    const y = Math.min(160,Math.max(100,151-31*angle));
    const sample = (y-100)/5;
    const lower = Math.min(bakedDrum.length-2,Math.floor(sample));
    const z = bakedDrum[lower]+(bakedDrum[lower+1]-bakedDrum[lower])*(sample-lower);
    return [.88*x,y,z+2.5];
  }
  const bakedDial = (a,r) => [8+r*sin(a),202+r*cos(a),-41];

  function staticGeometry(layout,mountOnly = false) {
    const { tri,quad,face,finish } = mesh(layout);

    // Extrude a convex side profile along the roller axis. The sun strikes
    // the left shoulder and the opposite cheek catches cooler window light.
    function body(left,right,profile,color,polished = false) {
      const l = profile.map(p => [left,...p]), r = profile.map(p => [right,...p]);
      const center = profile.reduce(([y,z],[u,v]) => [y+u/profile.length,z+v/profile.length],[0,0]);
      for (let i=0; i<profile.length; i++) {
        const j = (i+1)%profile.length;
        const dy = profile[j][0]-profile[i][0], dz = profile[j][1]-profile[i][1];
        const key = (.87*dz-.5*dy)/Math.hypot(dy,dz);
        const glint = polished ? .42*Math.exp(-100*(key-.92)**2) : 0;
        quad(l[i],r[i],r[j],l[j],shade(color,.65+.54*key+glint));
        tri([left,...center],l[i],l[j],shade(color,.8));
        tri([right,...center],r[j],r[i],[color[0]*.57,color[1]*.66,color[2]*.76]);
      }
    }
    function box(x,w,y,h,z,d,color) {
      body(x-w/2,x+w/2,[[y,z],[y+h,z],[y+h,z+d],[y,z+d]],color);
    }
    function axle(x,w,y,z,r,color,steps=20,knurl=0) {
      const points = Array.from({length:steps},(_,i) => {
        const a = 2*PI*i/steps, radius = r-(i%2)*knurl;
        return [y+radius*cos(a),z+radius*sin(a)];
      });
      body(x-w/2,x+w/2,points,color,true);
    }
    function screw(x,y,z,r) {
      face(x,y,z,r+1.6,seal);
      face(x,y,z+1.5,r,brass);
      quad([x-r*.75,y+1,z+3],[x+r*.75,y-3,z+3],
           [x+r*.75,y-1,z+3],[x-r*.75,y+3,z+3],ink);
    }

    // Rubber foot, narrow pedestal and clamp on the skiff's left rail.
    box(0,89,-380,380,-61,94,seal);
    box(0,60,-347,324,33,8,shade(enamel,.65));
    box(0,128,-383,48,-84,142,enamel);
    box(0,134,-358,7,-88,151,shade(brass,.70));
    if (mountOnly) return finish();
    box(0,257,-12,14,-116,229,seal);
    body(-136,136,[[0,-129],[17,-129],[22,-122],[22,121],[17,129],[0,129]],seal);
    body(-133,133,[[16,-126],[39,-126],[48,-116],[48,115],[38,127],[16,127]],enamel);
    body(-129,129,[[42,-122],[135,-122],[153,-113],[153,-78],[49,30],[42,34]],shade(enamel,.84));
    for (const side of [-1,1]) {
      const x = side*118;
      body(x-14,x+14,[[27,-123],[135,-123],[151,-110],[151,-73],
        [102,54],[57,111],[32,117]],enamel);
      body(x-11,x+11,[[46,63],[61,63],[61,109],[53,119],[46,119]],shade(enamel,1.18));
      const scratch = shade(brass,.85);
      tri([x-10,62,108],[x-4,62,109],[x-9,58,115],scratch);
      tri([x-7,62,107],[x-6,62,93],[x-5,62,107],scratch);
      screw(x,31,128,5.5);
    }

    // Formed brass cheeks, a right-hand winding wheel and the grab rail.
    axle(0,251,85,-31,65,brass,32);
    for (const side of [-1,1]) {
      axle(89*side,21,85,-31,71,brass,28);
      axle(78*side,3,85,-31,71.5,edge,28);
      box(90*side,21,45,39,14,29,shade(brass,.84));
      screw(90*side,58,44,6);
    }
    axle(135,10,85,-31,52,seal);
    axle(143,18,85,-31,22,shade(brass,.7));
    axle(156,16,85,-31,34,brass,48,3.2);
    axle(165,3,85,-31,29,edge);
    axle(168,4,85,-31,24,shade(brass,.78));
    // Return bends leave an open gap under the grab rail.
    const handle = [[142,-68,0],[158,-68,0],[169,-63,.78],[174,-52,1.38],
      [149,44,1.86],[143,55,2.5],[133,60,PI],[95,60,PI]];
    function grip([y,z,a],i) {
      const angle = i*PI/4;
      return [-122+10*cos(angle),y-10*sin(angle)*sin(a),z+10*sin(angle)*cos(a)];
    }
    for (let j=1; j<handle.length; j++) {
      const a = handle[j-1], b = handle[j];
      for (let i=0; i<8; i++) {
        const tone = [.7,.68,.63,.79,.84,1.14,1.52,.95][i];
        quad(grip(a,i),grip(a,i+1),grip(b,i+1),grip(b,i),shade(brass,tone));
      }
    }

    // Paper curls over the drum and unspools into the recessed front lip.
    const end = 1.73;
    for (let i=0; i<20; i++) {
      const a = end*i/20, b = end*(i+1)/20;
      const color = shade(ivory,.88+.18*cos(a-.66)-.09*(i<2));
      quad(roll(-75,a),roll(75,a),roll(75,b),roll(-75,b),color);
      if (i%2 === 0) {
        quad(roll(-65,a,69.3),roll(65,a,69.3),roll(65,a+.017,69.3),roll(-65,a+.017,69.3),shade(color,.88));
        for (const x of [-70,70])
          quad(roll(x-1.9,a,70),roll(x+1.9,a,70),roll(x+1.9,a+.052,70),roll(x-1.9,a+.052,70),ink);
      }
    }
    quad(roll(-75,end),roll(75,end),[75,50,118],[-75,50,118],shade(ivory,1.04));
    quad([-75,50,118],[75,50,118],[75,41,126],[-75,41,126],shade(ivory,.84));
    box(0,183,21,23,121,9,seal);
    box(0,168,39,4,129,3,brass);
    for (const side of [-1,1]) screw(81*side,31,131,5);

    // Recessed porcelain scale with a raised half-round bezel.
    box(0,213,141,33,-98,57,seal);
    box(0,207,149,24,-50,12,enamel);
    for (let i=0; i<28; i++) {
      const a = PI*(i/28-.5), b = PI*((i+1)/28-.5);
      const glow = .76+.39*cos(a+.51);
      quad(dial(a,59,-87),dial(b,59,-87),dial(b,59,-35),dial(a,59,-35),shade(enamel,glow));
      quad(dial(a,59,-35),dial(b,59,-35),dial(b,56,-31),dial(a,56,-31),shade(brass,glow));
    }
    face(0,165,-31,56,seal,28,PI);
    face(0,165,-29,48,brass,28,PI);
    face(0,165,-27,45,ivory,28,PI);
    for (let i=-8; i<=8; i++) {
      const a = i*.175, r = i%4===0 ? 31 : 37, w = i%4===0 ? .033 : .021;
      quad(dial(a-w,r,-25),dial(a+w,r,-25),dial(a+w,44,-25),dial(a-w,44,-25),ink);
    }
    screw(-92,161,-36,6);
    face(91,161,-36,11,brass);
    face(91,161,-34,9,seal);
    screw(0,165,-18,8);
    return finish();
  }

  function dynamicGeometry(layout,signal = 0) {
    const { quad,face,finish } = mesh(layout);
    const value = typeof signal === "number" ? signal : signal?.progress;
    const t = Number.isFinite(value) ? Math.max(0,Math.min(1,value)) : 0;
    const hit = signal?.outcome === "hit", miss = signal?.outcome === "miss";
    const listener = signal?.skill === "listener";
    const baked = signal?.baked === true;
    const meter = baked ? bakedDial : dial;
    const chart = baked ? bakedChart : roll;
    const angle = -.58 + (miss ? -.48 : hit ? 1.36 : .76)*t + .30*sin(t*PI);
    const radius = baked ? 29 : 41;
    quad(meter(angle-1.57,3,-22),meter(angle+1.57,3,-22),
         meter(angle+.033,radius,-22),meter(angle-.033,radius,-22),ink);
    const light = hit ? [.47,.92,.74] : miss ? [.20,.15,.11] : [.99,.68,.29];
    if (baked) face(0,-72,43,8,light);
    else face(91,161,-32,7,light);

    // A recorded carrier leaves a second, fainter line. Pending checks use
    // the neutral trace so watching the meter cannot reveal an outcome.
    function trace(offset,color) {
      const half = baked ? .060 : .036;
      const mark = i => {
        const u = i/26;
        const rise = Math.max(0,1-Math.abs(u-.70)*9);
        const carrier = offset ? .10*sin(i*1.28)+.18*rise : .080*sin(i*.78);
        return .75 + .30*t + offset + carrier + .045*cos(i*2.8) - .32*rise;
      };
      for (let i=0; i<26; i++) {
        const x = -65+5*i, a = mark(i), b = mark(i+1);
        quad(chart(x,a-half,72),chart(x+5,b-half,72),chart(x+5,b+half,72),chart(x,a+half,72),color);
      }
    }
    trace(0,listener && miss ? shade(ivory,.73) : ink);
    if (listener && hit) trace(.33,[.12,.37,.32]);
    if (hit && signal.skill === "pilot") {
      // A pencilled bearing in the margin. Short strokes follow the paper
      // on either drum and stay fixed while the weather trace advances.
      const graphite = [.255,.222,.198];
      const tip = (x,a) => chart(x,a,72);
      const half = baked ? .063 : .035;
      for (let i=0;i<3;i++) {
        const x=-56+i*17, a=.61-i*.14;
        quad(tip(x,a-half),tip(x+17,a-.14-half),tip(x+17,a-.14+half),tip(x,a+half),graphite);
      }
      quad(tip(-26,.19-half),tip(-3,.19-half),tip(-4,.19+half),tip(-26,.19+half),graphite);
      quad(tip(-9,.19),tip(-3,.19),tip(-12,.48),tip(-17,.47),graphite);
    }
    return finish();
  }

  window.PressureRecorder = Object.freeze({
    staticGeometry, dynamicGeometry, mountGeometry:layout => staticGeometry(layout,true)
  });
})();
