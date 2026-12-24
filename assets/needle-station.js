/* Needle’s Eye. Three approaches to one rigid station, in the same
   position/RGB triangle format as the onboard pressure recorder. */
(() => {
  "use strict";

  const { sin, cos, PI } = Math;
  const bronze = [.67,.41,.22], copper = [.86,.53,.26], edge = [.96,.77,.49];
  const teal = [.16,.32,.32], enamel = [.25,.44,.43], slate = [.15,.20,.21];
  const shadow = [.076,.10,.113], black = [.033,.045,.055], clay = [.75,.23,.13];
  const ivory = [.79,.74,.61], lamp = [1,.84,.50];
  const tint = (color,k) => color.map(x => Math.min(1,x*k));

  // Origin on the iris axis. The window lies on the port side of the dock
  // and the broken antenna folds down over the roof of that same gallery.
  function approach(id,expanded) {
    let cx,cy,size,yaw,bank;
    switch (id) {
      case "iris": [cx,cy,size,yaw,bank] = [0,0,1.13,-.46,.12]; break;
      case "ledger": [cx,cy,size,yaw,bank] = [-2.48,-.13,2.64,.39,-.08]; break;
      case "broadcast": [cx,cy,size,yaw,bank] = [-.83,1.69,1.55,-.29,.08]; break;
      default: return null;
    }
    const pitch = expanded ? .27 : .18;
    const scale = size*(expanded ? .63 : 1);
    const anchor = expanded ? [1.42,5.20,-9.5] : [id==="iris" ? 1.31 : .89,2.93,-9.3];
    const cyaw=cos(yaw), syaw=sin(yaw), cp=cos(pitch), sp=sin(pitch), cb=cos(bank), sb=sin(bank);
    return ([x,y,z]) => {
      const u = (x-cx)*cyaw+z*syaw, w = z*cyaw-(x-cx)*syaw;
      const v = (y-cy)*cp-w*sp, depth = (y-cy)*sp+w*cp;
      return [anchor[0]+scale*(u*cb-v*sb),anchor[1]+scale*(v*cb+u*sb),anchor[2]+scale*depth];
    };
  }

  function model(place,vertices) {
    function tri(a,b,c,color) {
      vertices.push(...place(a),...color,...place(b),...color,...place(c),...color);
    }
    function quad(a,b,c,d,color) {
      tri(a,b,c,color); tri(a,c,d,color);
    }
    // A raised rail with two square ends. Each face has its own baked light.
    function rail(a,b,w,depth,color) {
      const dx = b[0]-a[0], dy = b[1]-a[1], h = w/(2*Math.hypot(dx,dy));
      const p = ([x,y,z],side,front) => [x-dy*side*h,y+dx*side*h,z+front*depth/2];
      const f = [p(a,-1,1),p(b,-1,1),p(b,1,1),p(a,1,1)];
      const r = [p(a,-1,-1),p(b,-1,-1),p(b,1,-1),p(a,1,-1)];
      quad(...f,color); quad(...r,tint(color,.48));
      for (let i=0; i<4; i++) {
        const j = (i+1)%4;
        const light = .72+.46*((f[i][0]-f[j][0])+.35*(f[i][1]-f[j][1]))/
          Math.hypot(f[i][0]-f[j][0],f[i][1]-f[j][1]);
        quad(f[i],r[i],r[j],f[j],tint(color,light));
      }
    }
    function box(x,y,z,w,h,d,color) {
      rail([x-w/2,y,z],[x+w/2,y,z],h,d,color);
    }
    function disk(x,y,z,r,color,n=10) {
      const p = i => [x+r*cos(i*2*PI/n),y+r*sin(i*2*PI/n),z];
      for (let i=0; i<n; i++) tri([x,y,z],p(i),p(i+1),color);
    }
    return { tri,quad,rail,box,disk };
  }

  function dock({quad,rail,box,disk}) {
    const p = (a,r,z) => [r*cos(a),r*sin(a),z];
    const n = 24, step = PI*2/n;
    // Alternating pressure plates, a chamfered lip, a deep dark throat,
    // and a second smaller ring visible down the bore.
    for (let i=0; i<n; i++) {
      const a = step*i, b = a+step, mid = a+step/2;
      const sun = .80+.25*cos(mid-2);
      function band(r0,z0,r1,z1,color) {
        quad(p(a,r0,z0),p(b,r0,z0),p(b,r1,z1),p(a,r1,z1),tint(color,sun));
      }
      band(1.51,-1.15,1.63,-.52,slate);
      band(1.63,-.52,1.63,.21,i%3 ? teal : enamel);
      band(1.63,.21,1.52,.37,i%4===0 ? clay : ivory);
      band(1.52,.37,1.41,.37,i%3===0 ? bronze : teal);
      band(1.41,.37,1.37,.41,edge);
      band(1.37,.41,1.18,.41,i%2 ? copper : bronze);
      band(1.18,.41,1.13,.32,shadow);
      band(1.13,.32,1.10,-1.16,slate);
      band(1.10,-1.16,1.01,-1.16,bronze);
      band(1.01,-1.16,.92,-1.24,black);
      band(.92,-1.24,.92,-1.79,teal);
      band(.92,-1.79,.88,-1.82,ivory);
      if (i%3===0) {
        rail(p(a,1.22,.43),p(a,1.56,.43),.13,.12,slate);
        rail(p(a,1.28,.50),p(a,1.46,.50),.062,.032,i===9 ? clay : lamp);
      } else {
        rail(p(a,1.21,.42),p(a,1.35,.42),.029,.025,shadow);
        disk(...p(mid,1.47,.394),.035,shadow,6);
      }
    }
    // Eight overlapping iris leaves. One drive shoe has torn out, leaving
    // a red leaf skewed across the opening with its actuator exposed.
    for (let i=0;i<8;i++) {
      const a = i*PI/4, b = a+PI/4, jam = i===2;
      const r = jam ? .24 : .80, z = jam ? .29 : .12;
      const first = p(a+.27,r+.06,z), last = p(b+.26,r,z);
      const plate = jam ? clay : tint(enamel,.74+.09*(i%3));
      quad(p(a,1.16,.11),p(b,1.16,.11),last,first,plate);
      rail(first,last,.041,.035,jam ? edge : slate);
      rail(p(a+.01,1.12,.14),first,.037,.031,shadow);
      if (jam) {
        rail(p(b-.02,1.18,.23),p(b-.03,.58,.34),.148,.090,shadow);
        rail(p(b-.02,1.10,.30),p(b-.03,.67,.39),.082,.06,bronze);
        rail(p(b-.24,.59,.36),p(b-.06,.36,.35),.064,.04,ivory);
        disk(...p(b-.03,.62,.44),.087,lamp);
      }
    }
    // A short counterweight and insulated collector bank balance the bay.
    box(2.06,-.31,-.45,1.49,.32,.45,teal);
    box(2.79,-.31,-.45,.16,.45,.57,clay);
    for (const side of [-1,1]) {
      box(2.29,-.31+side*.47,-.61,.94,.71,.14,bronze);
      for (let i=0; i<4; i++) {
        box(2.29,-.31+side*(.223+.163*i),-.51,.87,.127,.084,i===1 ? enamel : slate);
      }
      rail([1.57,-.31,-.30],[2.22,-.31+side*.77,-.43],.047,.06,copper);
    }
  }

  function serviceBay({tri,quad,rail,box,disk}) {
    const cx=-2.48,cy=-.13;
    const wall = (x,y,z,w,h,d,color) => box(cx+x,cy+y,z,w,h,d,color);
    const pt = (x,y,z) => [cx+x,cy+y,z];
    // Chamfered corners and a thick gasket around a smoked window.
    const rim = [[-.86,.72],[.86,.72],[1.04,.54],[1.04,-.54],[.86,-.72],[-.86,-.72],[-1.04,-.54],[-1.04,.54]];
    wall(.07,0,-.71,2.33,1.21,1.05,teal);
    wall(-1.08,0,-.63,.33,.86,.75,slate);
    wall(-1.23,0,-.63,.14,.70,.60,bronze);
    for (let i=0;i<rim.length;i++) {
      const v = rim[i], w = rim[(i+1)%rim.length];
      const point = ([x,y],s,z) => pt(x*s,y*s,z);
      const band = (s,z,t,u,color) => quad(point(v,s,z),point(w,s,z),point(w,t,u),point(v,t,u),color);
      band(1,-.72,1,.02,i===0 ? enamel : teal);
      band(1,.02,.94,.12,i%2 ? copper : ivory);
      band(.94,.12,.80,.12,i%2 ? bronze : teal);
      band(.80,.12,.77,.08,edge);
      band(.77,.08,.72,.02,shadow);
      band(.72,.02,.72,-.16,slate);
      tri(point(v,.72,-.16),point(w,.72,-.16),pt(0,0,-.16),black);
      disk(...point(v,.865,.129),.041,shadow,8);
      disk(...point(v,.865,.14),.021,bronze,6);
    }
    for (const side of [-1,1]) {
      wall(side*.90,0,.135,.12,.63,.038,slate);
      for (let i=0;i<4;i++) wall(side*.90,.19-i*.12,.167,.079,.055,.045,i===0 ? lamp : bronze);
      wall(side*.39,.61,.14,.33,.038,.056,bronze);
      wall(side*.64,-.59,.143,.20,.059,.045,clay);
      for (const [x,len] of [[.11,.09],[.16,.034],[.65,.08]]) {
        tri(pt(side*x,.588,.129),pt(side*(x+len),.632,.129),pt(side*(x+len),.603,.129),bronze);
      }
      for (let i=0;i<4;i++) wall(side*(.073+i*.11),-.61,.14,.077,.046,.025,shadow);
    }

    // A waxed chart wraps around two brass rollers. The most recent nib
    // mark at the right is still dark. Echo the trace in the cockpit.
    for (const side of [-1,1]) {
      wall(0,side*.355,-.079,1.36,.17,.12,bronze);
      wall(0,side*.39,-.01,1.31,.036,.03,edge);
      wall(side*.628,0,-.10,.068,.84,.10,slate);
      for (const row of [-1,1]) disk(...pt(side*.628,row*.355,.038),.047,copper);
    }
    const paper = [.92,.815,.636];
    wall(0,0,-.009,1.08,.693,.036,paper);
    for (const side of [-1,1]) {
      wall(0,side*.371,-.029,1.08,.057,.031,tint(paper,side>0 ? 1.07 : .74));
      for (let j=0; j<8;j++) disk(...pt(side*.505,.292-j*.083,.018),.012,bronze,6);
    }
    for (let i=-2;i<=2;i++) wall(0,i*.11,.014,.936,.007,.005,tint(paper,.86));
    const trace = i => pt(-.458+i*.035,.036*sin(i*.78)+.022*cos(i*2.8)+
        .116*Math.max(0,1-Math.abs(i/26-.70)*9)+(i===25 ? .18 : 0),.035);
    for (let i=0;i<26;i++) rail(trace(i),trace(i+1),.019,.016,i<23 ? slate : clay);
    const [tipX,tipY] = trace(26);
    disk(tipX,tipY,.05,.032,clay);
    // Slanted glints end short of the chart to keep the reading clear.
    for (const x of [-.53,-.31]) rail(pt(x,.47,.088),pt(x-.18,.25,.088),.037,.017,[.61,.75,.70]);
    rail(pt(-.57,-.47,.088),pt(.23,-.47,.088),.02,.015,teal);
  }

  function mast({rail,box,disk},raised = false) {
    box(.56,1.31,-.46,.89,.50,.60,teal);
    box(.56,1.61,-.46,.95,.14,.68,bronze);
    box(.56,1.73,-.46,.52,.12,.45,ivory);
    const stem = (x,y) => [.56+x,1.73+y,-.46];
    for (const side of [-1,1]) {
      rail(stem(side*.21,0),stem(side*.13,.91),.061,.20,ivory);
      rail(stem(side*.44,-.15),stem(side*.18,.34),.046,.12,copper);
    }
    for (let i=0;i<4;i++) {
      const x = (.20-.019*i)*(i%2 ? 1 : -1);
      rail(stem(x,.22*i),stem(-x,.22*(i+1)),.035,.066,bronze);
    }
    box(.56,2.59,-.46,.50,.17,.41,clay);
    disk(.56,2.66,-.19,.18,shadow);
    disk(.56,2.66,-.18,.112,copper);
    disk(.56,2.66,-.17,.056,black);
    // The upper truss hangs from a snapped bearing. The two sheared ends
    // and the slack tether stay visible against open sky.
    const top = raised
      ? (u,v=0,z=-.43) => [.56+v+.10*u,2.67+.52*u,z-.84*u]
      : (u,v=0,z=-.43) => [.20-u,2.83-.52*u+v,z];
    rail(stem(.10,.88),stem(.21,1.17),.077,.15,clay);
    rail(stem(-.11,.84),stem(-.16,1.03),.057,.11,edge);
    for (const side of [-1,1]) rail(top(0,.14*side),top(2.52,.047*side),.051,.16,ivory);
    for (let i=0;i<9;i++) {
      const x = .28*i, dy = (.14-i*.01)*(i%2 ? -1 : 1);
      rail(top(x,dy),top(x+.28,-dy),.034,.10,copper);
    }
    rail(top(0,-.14),top(0,.14),.128,.18,clay);
    rail(top(2.52),top(3.14),.041,.09,copper);
    for (let i=0;i<4;i++) {
      const x = 1.56+i*.32, h = .54-i*.088;
      rail(top(x-.12,-h),top(x+.12,h),.039,.071,enamel);
      disk(...top(x+.12,h,-.37),.035,edge,6);
    }
    const wire = u => [.45-.93*u,2.63-.20*u-.38*sin(PI*u),-.26];
    for (let i=0;i<10;i++) rail(wire(i/10),wire((i+1)/10),.027,.032,copper);
    if (raised) {
      for (let i=0;i<6;i++) disk(...top(.18+.48*i,0,-.245),.06,[.41,.98,.73],8);
      disk(...top(3.14,0,-.36),.062,[.66,1,.83]);
    } else {
      rail(top(.10,.06,-.31),top(-.12,.16,-.31),.05,.05,edge);
      rail(top(.12,-.09,-.38),top(-.095,-.13,-.38),.05,.05,clay);
      disk(...top(3.14,0,-.36),.049,clay);
    }
  }

  // Pinpricks of lamplight on the dark side of the planet. At this range
  // a settlement reads as a small cluster with a single taller beacon.
  function shelters({quad},reply) {
    for (const [x,y] of [[-.577,.220],[-.525,.251],[-.455,.241],[-.407,.288],[-.335,.300],[-.301,.373]]) {
      for (let i=0;i<5;i++) {
        const beacon = i === 2;
        const u = x+.009*(i-2), v = y+.004*sin(2*i);
        const r = beacon ? .004 : .0023;
        const pt = (dx,dy) => [26*(u+dx),26*(v+dy),-26];
        const color = reply === "pilot" ? (beacon ? lamp : tint(copper,.14))
          : reply === "listener" ? (beacon ? [.52,1,.82] : [.29,.67,.60])
          : (beacon ? lamp : copper);
        quad(pt(-r,0),pt(r,0),pt(r*.72,r),pt(-r*.72,r),color);
      }
    }
  }

  function validate(out) {
    if (!out.length || out.length%18 || out.length>5000*18) throw Error("Invalid station mesh length.");
    for (let i=0;i<out.length;i+=6) {
      const x=out[i],y=out[i+1],z=out[i+2];
      if (!(Math.abs(x)<30 && Math.abs(y)<30 && z<-1 && z>=-30)) throw Error("Station vertex out of bounds.");
      for (let j=i+3;j<i+6;j++) if (!(out[j]>=0 && out[j]<=1)) throw Error("Invalid station color.");
      if (i%18) continue;
      const a=out[i+6]-x,b=out[i+7]-y,c=out[i+8]-z;
      const d=out[i+12]-x,e=out[i+13]-y,f=out[i+14]-z;
      if (Math.hypot(b*f-c*e,c*d-a*f,a*e-b*d)<1e-8) throw Error("Collapsed station triangle.");
    }
    return out;
  }

  function geometry(id,expanded = false,reply = null) {
    const place = approach(id,expanded);
    if (!place) return null;
    const vertices = [], station = model(place,vertices);
    dock(station);
    serviceBay(station);
    mast(station,id === "broadcast" && reply === "rigger");
    if (id === "broadcast") shelters(model(p=>p,vertices),reply);
    return validate(new Float32Array(vertices));
  }

  const station = Object.freeze({ geometry });
  if (typeof window !== "undefined") window.NeedleStation = station;
  if (typeof module !== "undefined" && module.exports) module.exports = station;
})();
