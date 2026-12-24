/* The lower sill, recorder feed and window hardware. Millimetres from the
   lower edge of the console, with positive Z pointing towards the pilot. */
(() => {
  "use strict";

  function geometry(desk) {
    const out = [], sill = desk.y - desk.height / 2;
    const paint = [.142,.255,.263], rim = [.27,.39,.395], seal = [.043,.062,.071];
    const brass = [.69,.46,.244], steel = [.37,.43,.436], red = [.475,.142,.085];
    const shade = (color, light) => color.map(c => c * light);
    function vertex([x,y,z], color, light) {
      // Warm on the port side and cool on the starboard side of the casting.
      const key = Math.max(-1, Math.min(1, x / 1320));
      out.push(x/1000,sill+y/1000,desk.z+z/1000,
        Math.min(1,color[0]*light*(1-.21*key)),
        Math.min(1,color[1]*light*(1-.055*key)),
        Math.min(1,color[2]*light*(1+.17*key)));
    }
    function quad(a,b,c,d,color,near = 1,far = near) {
      vertex(a,color,near); vertex(b,color,near); vertex(c,color,far);
      vertex(a,color,near); vertex(c,color,far); vertex(d,color,far);
    }
    function cap(points,color) {
      for (let i=2; i<points.length; i++) {
        vertex(points[0],color,.82); vertex(points[i-1],color,1); vertex(points[i],color,1);
      }
    }

    // Fold a strip across the skiff. Each bend has its own glancing highlight,
    // allowing the lip, return, rubber joint and apron to share one profile.
    function fold(left,right,profile,endColor) {
      for (let i=1; i<profile.length; i++) {
        const [y,z] = profile[i-1], [v,w,color,from,to] = profile[i];
        quad([left,y,z],[right,y,z],[right,v,w],[left,v,w],color,from,to);
      }
      if (endColor) for (const x of [left,right])
        cap(profile.map(([y,z]) => [x,y,z]),endColor);
    }
    fold(-1480,1480,[
      [-155,-690],[-111,-224,paint,.69,.5],[-108,-20,seal,.85,1.2],
      [-89,5,paint,.9,1.44],[-87,29,rim,1.28,.83],[-87,324,paint,.47,1.17],
      [-91,340,rim,1.15,1.55],[-107,361,paint,1.55,1.08],[-126,369,paint,1,.61],
      [-135,369,seal],[-142,367,brass,1.15,.54],[-153,369,seal],
      [-158,367,rim,.74,.89],[-186,351,paint,.75,.68],[-393,311,paint,.67,.24]
    ]);

    // Chamfered inspection covers seat inside a dark compressed gasket.
    function cover(x,z,w,d,y,thickness,color,front = false) {
      function outline(inset,height) {
        const a=w/2-inset, b=d/2-inset, cut=Math.min(17,b*.45,a*.45);
        return [[-a+cut,-b],[a-cut,-b],[a,-b+cut],[a,b-cut],
          [a-cut,b],[-a+cut,b],[-a,b-cut],[-a,-b+cut]].map(([u,v]) =>
            front ? [x+u,z+v,height+v*.19] : [x+u,height,z+v]);
      }
      const base=outline(0,y), seam=outline(3,y+4), edge=outline(8,y+thickness);
      for (let i=0;i<8;i++) {
        const j=(i+1)%8;
        quad(base[i],base[j],seam[j],seam[i],seal,.4,1.55);
        quad(seam[i],seam[j],edge[j],edge[i],color,.55,[.6,.74,.86,1,1.06,1.44,1.38,1][i]);
      }
      cap(edge,color);
    }

    // Flanged hex heads with a dark recessed drive. Local XY can face either
    // upwards on the service panels or inwards on the windscreen clamps.
    function fastener(x,y,z,r,upright = false) {
      const point = (u,v,h) => upright ? [x+u,y+v,z+h] : [x+u,y+h,z+v];
      const hex = (i,size,h) => point(size*Math.cos(i*Math.PI/3),size*Math.sin(i*Math.PI/3),h);
      const top=[];
      for (let i=0;i<6;i++) {
        const a=hex(i,.72*r,5), b=hex(i+1,.72*r,5);
        quad(hex(i,r,0),hex(i+1,r,0),b,a,brass,.3,[.74,1.28,1.5,1,.82,.57][i]);
        top.push(a);
      }
      cap(top,brass);
      quad(point(-r*.49,-4,6),point(r*.49,0,6),point(r*.49,4,6),point(-r*.49,0,6),seal);
    }

    cover(-1100,176,460,263,-88,22,paint);
    cover(-595,178,496,258,-88,15,paint);
    cover(16,178,693,258,-88,16,rim);
    cover(16,178,624,202,-73,11,paint);
    cover(637,178,516,258,-88,17,paint);
    cover(1158,178,478,258,-88,18,paint);
    for (const [left,right,y] of [[-1283,-914,-65],[-805,-390,-72],[-314,346,-71],[420,855,-70],[970,1346,-69]])
      for (const x of [left,right]) fastener(x,y,256,14);

    // Flush inspection doors on the inclined apron, below the rolled lip.
    for (const [x,w] of [[-498,442],[0,518],[498,442]]) {
      cover(x,-267,w,136,334,18,shade(paint,.65),true);
      for (const sign of [-1,1]) fastener(x+sign*(w/2-40),-267,354,13,true);
      fold(x-w*.28,x+w*.28,[[-242,359],[-253,356,seal,.24,.73],[-260,355,steel,.75,.56]]);
    }

    // Recessed air return. The lips of the overlapping blades catch window
    // light along one edge while leaving a deep shadow inside each slot.
    function grille(x,z,w,count,y) {
      const l=x-w/2, r=x+w/2;
      fold(l-9,r+9,[[y,z-13],[y,z+count*31+8,seal,.28,.55]]);
      for (let i=0;i<count;i++) {
        const t=z+i*31;
        fold(l,r,[[y,t],[y+10,t+10,paint,.52,.92],[y+11,t+16,rim,1.09,1.32],[y,t+19,paint,.64,.34]]);
      }
    }
    grille(637,91,346,6,-69);
    grille(-595,88,345,3,-71);
    grille(1158,90,301,5,-68);

    // Service hatch with a recessed edge pull and two worn hinge leaves.
    fold(-83,115,[[-60,204],[-60,257,seal,.7,1.15],[-53,263,brass,.73,1.21],[-60,269,paint]]);
    for (const x of [-206,238]) {
      fold(x-46,x+46,[[-70,68],[-53,82,seal],[-50,91,brass,1.55,.91],[-56,113,brass,.75,.54],[-60,124,seal]],seal);
      fastener(x,-56,109,10);
    }

    // Sweep the recorder lead in plan and the handhold in elevation.
    function hose(path,r,color,upright = false) {
      const rings=path.map(([x,y,z],i) => {
        const a=path[Math.max(0,i-1)], b=path[Math.min(path.length-1,i+1)];
        const angle=Math.atan2(upright ? b[1]-a[1] : b[2]-a[2],b[0]-a[0]);
        return Array.from({length:8},(_,j) => {
          const phase=j*Math.PI/4, offset=r*Math.cos(phase);
          const u=offset*Math.sin(angle), v=offset*Math.cos(angle), w=r*Math.sin(phase);
          return upright ? [x-u,y+v,z+w] : [x-u,y+w,z+v];
        });
      });
      for (let i=1;i<rings.length;i++) for (let j=0;j<8;j++) {
        const k=(j+1)%8;
        quad(rings[i-1][j],rings[i][j],rings[i][k],rings[i-1][k],color,
          [.91,1.51,1.1,.69,.41,.25,.29,.52][j]);
      }
    }
    cover(-1070,154,189,179,-67,32,seal);
    hose([[-1055,-29,154],[-951,-29,154],[-904,-38,166],[-823,-44,222],
      [-765,-44,234],[-491,-44,234],[-455,-43,224],[-428,-38,192],[-428,-93,157]],18,red);
    for (const [x,y,z] of [[-971,-29,154],[-729,-44,234],[-523,-44,234]]) {
      hose([[x-17,y,z],[x+17,y,z]],24,seal);
      hose([[x-9,y,z],[x+9,y,z]],25,brass);
    }

    // From the sill up to the two windscreen posts. The inclined braces
    // remain behind the console plane and clear the recorder on the left.
    for (const side of [-1,1]) {
      const x=side*1245;
      fold(x-368,x+368,[[-115,-711],[106,-705,paint,.35,.82],[116,-690,rim,.95,1.46],
        [115,-655,seal,.6,1.3],[111,-618,paint,1.4,1.12],[-80,-114,paint,1,.49],[-113,-82,seal]]);
      for (const offset of [266,310]) {
        const rail=x+side*offset;
        fold(rail-14,rail+14,[[111,-612],[120,-590,rim,1.17,.93],[-50,-141,rim,.89,.49],[-82,-112,seal]]);
      }
      for (const y of [260,1110]) {
        const u=side*(1720-(sill*1000+y+920)*240/2270);
        fold(u-72,u+72,[[y-55,-775],[y-55,-724,seal],[y-40,-707,paint,.62,.88],
          [y+36,-707,paint,.91,1.15],[y+47,-724,rim,1.25,.73],[y+47,-768,seal]],shade(paint,.61));
        for (const dx of [-47,47]) fastener(u+dx,y,-705,15,true);
      }
    }
    // A handhold opposite the recorder, socketed into the starboard cheek.
    for (const x of [1240,1450])
      fold(x-49,x+49,[[55,-455],[73,-438,seal],[73,-350,rim,1.22,.85],[7,-334,paint,.9,.47]],paint);
    hose([[1240,55,-386],[1240,134,-386],[1247,151,-386],[1264,158,-386],
      [1426,158,-386],[1443,151,-386],[1450,134,-386],[1450,55,-386]],17,brass,true);
    return new Float32Array(out);
  }

  window.CockpitFittings = { geometry };
})();
