/* Spindle Field, the Listening Bowls and the Open Workshop, as triangles of
   position and RGB. The headset and tools/art draw from this one script. */
(() => {
  "use strict";

  const add = (a,b) => a.map((n,i) => n + b[i]);
  const sub = (a,b) => a.map((n,i) => n - b[i]);
  const scale = (a,s) => a.map(n => n * s);
  const normalize = a => scale(a, 1 / Math.hypot(...a));
  const cross = (a,b) => [a[1]*b[2]-a[2]*b[1], a[2]*b[0]-a[0]*b[2], a[0]*b[1]-a[1]*b[0]];
  const faces = [[0,1,3,2],[4,6,7,5],[0,4,5,1],[2,3,7,6],[1,5,7,3],[0,2,6,4]];
  const quad = [0,1,2,0,2,3];

  function beamGeometry(triangles) {
    return function beam(a,b,w,h,color) {
      const forward = normalize(sub(b,a));
      const perp = normalize(cross(forward, Math.abs(forward[1]) > .95 ? [1,0,0] : [0,1,0]));
      const up = cross(perp,forward);
      const corners = [];
      for (const end of [a,b]) for (const side of [-1,1]) for (const face of [-1,1])
        corners.push(add(add(end,scale(perp,w*side/2)),scale(up,h*face/2)));
      faces.forEach((indices,i) => {
        const shade = scale(color,[.75,.72,.84,1.13,1.0,.65][i]);
        for (const j of quad) triangles.push(...corners[indices[j]],...shade);
      });
    };
  }

  function spindleGeometry() {
    const triangles = [], beam = beamGeometry(triangles);
    const copper = [.70,.43,.23], steel = [.24,.37,.39], sleeve = [.34,.27,.24];
    const lanes = [
      { a:[-9,4.1,-12], b:[7,2.9,-8], sag:.15, color:copper, width:.046 },
      { a:[-8,4.8,-16], b:[8,4.7,-13], sag:.09, color:[.49,.39,.29], width:.048 },
      { a:[-4,3.3,-9], b:[5,1.95,-7.2], sag:2.03, color:steel, width:.054 },
      { a:[-6,2.6,-12], b:[9,2.7,-10], sag:2.7, color:[.25,.30,.35], width:.052 },
      { a:[-8,4.35,-18], b:[9,3.8,-16], sag:.15, color:[.40,.36,.31], width:.040 }
    ];
    for (const {a,b,sag,color,width:diameter} of lanes) {
      const point = t => add(add(a,scale(sub(b,a),t)),[0,-4*sag*t*(1-t),0]);
      for (let i=0;i<32;i++)
        beam(point(i/32),point((i+1)/32),diameter,diameter,color);
      for (const t of [.29,.74])
        beam(point(t-.013),point(t+.013),diameter*2.35,diameter*2.35,sleeve);
    }
    beam([2.72,2.92,-8.25],[2.80,3.6,-8.43],.17,.16,sleeve);
    beam([2.75,3.6,-8.45],[2.89,3.61,-8.5],.075,.075,[.80,.48,.24]);
    beam([-3.83,4.14,-11],[-3.94,4.56,-11.36],.125,.15,sleeve);
    return triangles;
  }

  function bowlsGeometry() {
    const triangles = [], beam = beamGeometry(triangles);
    const metal = [.42,.58,.57], shadow = [.17,.29,.32], active = [.96,.65,.30];
    const dishLayout = [
      { center:[1.82,3.02,-7.4], r:1.06, yaw:-.22, lit:true },
      { center:[-1.53,3.4,-9.6], r:.78, yaw:.56 },
      { center:[4.51,4.28,-10.6], r:.92, yaw:-.63 },
      { center:[.42,5.50,-14.5], r:.82, yaw:.42 },
      { center:[-4.41,5.58,-16.5], r:.85, yaw:.85 }
    ];
    for (const {center,r,yaw,lit} of dishLayout) {
      const cosYaw = Math.cos(yaw), sinYaw = Math.sin(yaw);
      const local = (x,y,z) => add(center,[r*(x*cosYaw+z*sinYaw),r*(y+.08*x),r*(z*cosYaw-x*sinYaw)]);
      const ring = (t,radius,z) => local(Math.cos(t)*radius,Math.sin(t)*radius*.88,z);
      const base = local(0,0,-.10), feed = local(-.048,.034,.63);
      const segments = 22;
      for (let i=0;i<segments;i++) {
        const a = i*2*Math.PI/segments, b = (i+1)*2*Math.PI/segments;
        const innerA = ring(a,.56,.025), innerB = ring(b,.56,.025);
        const outerA = ring(a,1,.27), outerB = ring(b,1,.27);
        const tint = scale(metal,.67+.20*Math.cos(a+.63)+(i%2 ? .045 : 0));
        const face = (points,color) => points.forEach(p => triangles.push(...p,...color));
        face([base,innerA,innerB],scale(tint,.71));
        face([innerA,outerA,outerB,innerA,outerB,innerB],tint);
        beam(outerA,outerB,.040*r,.041*r,scale(metal,i%3 === 0 ? 1.12 : .82));
        if (i%7 === 0) beam(outerA,feed,.023*r,.025*r,shadow);
      }
      beam(feed,local(-.04,.048,.74),.088*r,.094*r,lit ? active : shadow);
      beam(local(0,-.15,-.22),local(0,-1.10,-.45),.12*r,.12*r,shadow);
      beam(local(-.46,-1.06,-.47),local(.59,-1.06,-.47),.145*r,.14*r,metal);
    }
    return triangles;
  }

  function workshopGeometry() {
    const triangles = [], beam = beamGeometry(triangles);
    const shell = [.43,.48,.45], rib = [.26,.34,.34], edge = [.66,.54,.38], glass = [.29,.55,.60];
    const point = (x,y,z) => [2.24+x,2.96+y-.13*x,-8.1+z+.24*x];
    const bar = (a,b,w,h,color) => beam(point(...a),point(...b),w,h,color);
    const plate = (a,b,c,d,color) => [a,b,c,a,c,d].forEach(p => triangles.push(...point(...p),...color));
    plate([-2.26,-.74,-.57],[1.74,-.72,-.62],[1.83,-.72,.69],[-2.19,-.74,.61],rib);
    plate([-2.24,.68,-.61],[-.58,.79,-.66],[-.81,.70,.48],[-2.24,.60,.54],shell);
    plate([.78,.67,-.66],[1.81,.56,-.64],[1.95,.55,.52],[.97,.75,.41],scale(shell,.88));
    plate([-2.26,-.73,-.58],[-2.24,.68,-.61],[-2.24,.60,.54],[-2.19,-.74,.61],shell);
    plate([1.74,-.72,-.62],[1.81,.56,-.64],[1.95,.55,.52],[1.83,-.72,.69],shell);
    plate([-2.24,.68,-.61],[-.34,.73,-.68],[-.25,-.76,-.62],[-2.26,-.73,-.58],scale(rib,.82));
    plate([.48,.68,-.68],[1.81,.56,-.64],[1.74,-.72,-.62],[.31,-.70,-.59],scale(shell,.80));
    for (const x of [-2.13,-1.50,-.81,1.03,1.75]) {
      bar([x,-.71,.64],[x,.66,.52],.106,.13,rib);
      bar([x,.66,.52],[x,.73,-.56],.109,.10,edge);
    }
    for (const [a,b] of [[-2.30,-.39],[.22,1.95]]) {
      bar([a,-.77,.62],[b,-.76,.66],.24,.14,edge);
      bar([a,-.83,.56],[b,-.82,.58],.08,.06,rib);
    }
    bar([-.81,.70,.50],[-.48,.53,.71],.080,.105,edge);
    bar([-.48,.53,.71],[-.35,.66,.69],.075,.105,rib);
    bar([.97,.75,.41],[.73,.49,.61],.089,.108,edge);
    bar([.73,.49,.61],[.60,.57,.78],.068,.106,rib);
    bar([-1.93,-.46,-.12],[-.73,-.46,-.17],.74,.104,edge);
    bar([-1.82,-.45,.21],[-1.78,-.73,.21],.077,.075,rib);
    bar([-.86,-.45,.21],[-.82,-.73,.21],.077,.075,rib);
    bar([-1.92,.52,.16],[-.81,.56,.20],.124,.103,[.93,.73,.49]);
    bar([1.18,-.22,-.28],[1.55,-.22,-.28],.51,.45,rib);
    bar([1.13,-.13,-.04],[1.53,-.13,-.04],.08,.09,glass);
    // Cold glass rim and brass heads mark the floating jar in the open bay.
    const jar = [.06,-.023,.65], radius = .153;
    for (let i=0;i<12;i++) {
      const a = i*Math.PI/6, b = (i+1)*Math.PI/6;
      const p = [jar[0]+radius*Math.cos(a),jar[1]+radius*Math.sin(a),jar[2]];
      const q = [jar[0]+radius*Math.cos(b),jar[1]+radius*Math.sin(b),jar[2]];
      bar(p,q,.037,.039,i > 6 ? glass : [.44,.65,.67]);
    }
    for (const [x,y,z] of [[-.041,.02,.68],[.115,-.077,.68],[.035,.060,.69],[.13,.020,.66]])
      bar([x-.019,y-.016,z],[x+.018,y+.015,z+.008],.020,.019,[.87,.66,.36]);
    return triangles;
  }

  const models = { threads: spindleGeometry, bowls: bowlsGeometry, tender: workshopGeometry };

  // A new list each time. The headset raises its copy for the taller console.
  function model(id) { return models[id](); }

  const geometry = Object.freeze({ add, sub, scale, normalize, cross, faces, quad, beamGeometry, model });
  if (typeof window !== "undefined") window.EncounterGeometry = geometry;
  if (typeof module !== "undefined" && module.exports) module.exports = geometry;
})();
