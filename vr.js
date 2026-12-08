/* Seated flight deck. The campaign adapter supplies the same choices used on screen. */
(() => {
  "use strict";

  const width = 1536;
  const height = 1024;
  const desk = { width: 2.10, height: 1.40, y: -0.12, z: -1.65 };
  const atlasPlate = { x:48, y:462, w:1440, h:386 };
  const ink = { field: "#10171a", card: "#192226", line: "#455052", text: "#f4f1e6", soft: "#c7d1cc", amber: "#efac73" };
  let active = false;

  async function supported() {
    try {
      return !!navigator.xr && await navigator.xr.isSessionSupported("immersive-vr");
    } catch {
      return false;
    }
  }

  function hasAtlas(view) {
    return Boolean(view.atlas?.map && typeof window.VictoryAtlas?.draw === "function");
  }

  // A paper-like console is rasterized only when its content or hover state changes.
  function consolePanel(canvas) {
    const ctx = canvas.getContext("2d", { alpha: false });
    const left = 48, right = 802, leftWidth = 690, rightWidth = 686;
    const font = (size, face = "sans-serif", weight = 400) => { ctx.font = weight + " " + size + "px " + face; };
    const rect = (x, y, w, h, color) => { ctx.fillStyle = color; ctx.fillRect(x, y, w, h); };
    const text = (value, x, y, color) => { ctx.fillStyle = color; ctx.fillText(value, x, y); };
    const mark = new Path2D("m1 30 19-26 2 11-11 15zm15 0 9-13 8-2-10 15zm11 0 8-11 5 11z");
    let buttons = [], bodyPage = 0, actionsPage = 0;

    function lines(value, maxWidth) {
      const out = [];
      for (const paragraph of String(value ?? "").split(/\n/)) {
        let line = "";
        for (const word of paragraph.trim().split(/\s+/)) {
          const candidate = line ? line + " " + word : word;
          if (line && ctx.measureText(candidate).width > maxWidth) {
            out.push(line);
            line = word;
          } else line = candidate;
        }
        out.push(line);
      }
      return out;
    }

    function region(key, x, y, w, h, run) {
      buttons.push({ key, x, y, w, h, run });
    }

    function draw(view, hovered, gazeOnly, activate, leave, atlas) {
      buttons = [];
      rect(0, 0, width, height, ink.field);
      rect(0, 0, width, 6, ink.amber);
      ctx.textBaseline = "top";
      const highlighted = key => hovered.has(key);
      function button(key, label, x, y, w, h, run) {
        const hot = highlighted(key);
        rect(x, y, w, h, hot ? ink.amber : ink.line);
        rect(x + 2, y + 2, w - 4, h - 4, hot ? "#795133" : ink.card);
        font(25, "monospace", 600);
        text(label, x + (w - ctx.measureText(label).width) / 2, y + (h - 27) / 2, ink.text);
        region(key, x, y, w, h, run);
      }

      ctx.save();
      ctx.translate(left,32);
      ctx.scale(1.25,1.25);
      ctx.fillStyle = ink.amber;
      ctx.fill(mark);
      ctx.restore();
      font(33, "sans-serif", 650);
      text("Far Weather Atlas", 110, 35, ink.text);
      button("music", view.music ? "Music on" : "Music off", 1068, 25, 220, 62, () => activate("music"));
      button("exit", "Exit VR", 1312, 25, 176, 62, leave);
      rect(left, 108, width - left * 2, 2, ink.line);
      font(26, "monospace", 600);
      text(String(view.eyebrow || "Flight deck"), left, 143, ink.amber);
      text("Flight controls", right, 143, ink.amber);
      font(atlas ? 46 : 60, "sans-serif", 650);
      const headings = lines(view.title || "Flight deck", leftWidth);
      const headingStep = atlas ? 51 : 65;
      headings.forEach((s, i) => text(s, left, 194 + i * headingStep, ink.text));
      const bodyTop = (atlas ? 202 : 215) + headings.length * headingStep;

      // Multi-line telemetry and variable-height cards share a stable bottom margin.
      font(27, "monospace", 600);
      const stats = (view.stats || []).filter(Boolean).join("    /    ");
      const statLines = stats ? lines(stats, width - 2 * left) : [];
      const footerTop = 942 - statLines.length * 40;
      const navigationTop = atlas ? atlasPlate.y - 65 : footerTop - 73;
      rect(left, footerTop, width - 2 * left, 2, ink.line);
      statLines.forEach((s, i) => text(s, left, footerTop + 20 + 40 * i, ink.text));
      font(25, "sans-serif");
      text(gazeOnly ? "Hold your gaze on a control to select it." : "Aim at a control and select it.", left, 967, ink.soft);
      rect(762, 146, 2, (atlas ? atlasPlate.y : footerTop) - 166, ink.line);

      font(atlas ? 30 : 33);
      const copy = lines(view.body || "", leftWidth);
      const bodyStep = atlas ? 36 : 42;
      const copyFits = atlas && bodyTop + copy.length * bodyStep < atlasPlate.y - 12;
      const maxLines = copyFits ? copy.length : Math.max(1, Math.floor((navigationTop - bodyTop - 10) / bodyStep));
      const pages = Math.max(1, Math.ceil(copy.length / maxLines));
      bodyPage = Math.min(bodyPage, pages - 1);
      copy.slice(bodyPage * maxLines, (bodyPage + 1) * maxLines)
        .forEach((s, i) => text(s, left, bodyTop + i * bodyStep, ink.soft));

      function pageButtons(prefix, x, w, page, count, jump) {
        if (count <= 1) return;
        if (page > 0) button(prefix + "back", "Previous", x, navigationTop, 178, 57, () => jump(page - 1));
        font(24, "monospace");
        const index = (page + 1) + " / " + count;
        text(index, x + (w - ctx.measureText(index).width) / 2, navigationTop + 15, ink.soft);
        if (page < count - 1) button(prefix + "next", "Next", x + w - 142, navigationTop, 142, 57, () => jump(page + 1));
      }
      pageButtons("body", left, leftWidth, bodyPage, pages, n => { bodyPage = n; });

      const actionPages = [[]];
      let used = 0;
      for (const [i, action] of (view.actions || []).entries()) {
        font(35, "sans-serif", 650);
        const label = lines(action.label, rightWidth - 60);
        font(26);
        const detail = action.detail ? lines(action.detail, rightWidth - 60) : [];
        const h = Math.max(79, 34 + 40 * label.length + (detail.length ? 8 + 32 * detail.length : 0));
        if (used && used + h > navigationTop - 202) {
          actionPages.push([]);
          used = 0;
        }
        actionPages[actionPages.length - 1].push({ action, i, label, detail, h });
        used += h + 13;
      }
      actionsPage = Math.min(actionsPage, actionPages.length - 1);
      let y = 196;
      for (const { action, i, label, detail, h } of actionPages[actionsPage]) {
        const key = "a" + i;
        const hot = highlighted(key) && !action.disabled;
        rect(right, y, rightWidth, h, hot ? ink.amber : ink.line);
        rect(right + 2, y + 2, rightWidth - 4, h - 4, hot ? "#523623" : ink.card);
        if (hot) rect(right + 2, y + 2, 5, h - 4, ink.amber);
        font(35, "sans-serif", 650);
        label.forEach((s, n) => text(s, right + 25, y + 17 + 40 * n, action.disabled ? ink.soft : ink.text));
        font(26);
        detail.forEach((s, n) => text(s, right + 25, y + 25 + 40 * label.length + 32 * n, ink.soft));
        if (!action.disabled) region(key, right, y, rightWidth, h, () => activate(action.id));
        y += h + 13;
      }
      pageButtons("actions", right, rightWidth, actionsPage, actionPages.length, n => { actionsPage = n; });
    }

    return {
      draw,
      reset() { bodyPage = 0; actionsPage = 0; },
      hit(x, y) { return buttons.find(b => x >= b.x && y >= b.y && x < b.x + b.w && y < b.y + b.h); }
    };
  }

  function program(gl, vertex, fragment) {
    const result = gl.createProgram();
    const shaders = [];
    try {
      for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) {
        const shader = gl.createShader(type);
        shaders.push(shader);
        gl.shaderSource(shader, source);
        gl.compileShader(shader);
        if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(shader));
        gl.attachShader(result, shader);
      }
      // All meshes use position at zero and their payload at one.
      gl.bindAttribLocation(result, 0, "position");
      gl.bindAttribLocation(result, 1, "data");
      gl.linkProgram(result);
      if (!gl.getProgramParameter(result, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(result));
      return result;
    } catch (err) {
      gl.deleteProgram(result);
      throw err;
    } finally {
      for (const shader of shaders) gl.deleteShader(shader);
    }
  }

  const transform = `
    attribute vec3 position;
    uniform mat4 projection, eye;
    vec4 project(vec3 p) { return projection * eye * vec4(p, 1.0); }
  `;
  const skyVertex = transform + `
    varying vec3 direction;
    void main() { direction = position; gl_Position = project(position); }
  `;
  const skyFragment = `
    precision highp float;
    varying vec3 direction;
    uniform vec3 tint;
    uniform int sector;
    float hash(vec3 p) {
      p = fract(p * .1031);
      p += dot(p, p.yzx + 33.33);
      return fract((p.x + p.y) * p.z);
    }
    float noise(vec3 p) {
      vec3 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
      vec3 e=vec3(1,0,0);
      return mix(mix(mix(hash(i),hash(i+e.xyy),f.x),mix(hash(i+e.yxy),hash(i+e.xxy),f.x),f.y),
                 mix(mix(hash(i+e.yyx),hash(i+e.xyx),f.x),mix(hash(i+e.yxx),hash(i+e.xxx),f.x),f.y),f.z);
    }
    vec3 sectorWeather(vec3 d) {
      if (sector == 0) {
        float plane = (d.y + d.x*.25 - .47) * 16.0;
        float dust = exp(-plane*plane) * noise(d*34.0) * (.35+noise(d*66.0));
        return dust * vec3(.32,.29,.23);
      }
      if (sector == 1) {
        float plane = d.y + d.x*.14 - .45;
        float haze = exp(-24.0*plane*plane);
        return haze * noise(d*15.0) * vec3(.055,.16,.17);
      }
      float turbulence = noise(d*15.0) + .45*noise(d*35.0);
      float pressure = (d.y + d.x*.18 - .37) * 7.0 + turbulence*.92;
      float bank = exp(-pressure*pressure) * (.12+.54*turbulence);
      float seam = exp(-32.0*abs(pressure+.13)) * smoothstep(.52,.87,turbulence);
      return bank*vec3(.37,.145,.065) + seam*vec3(.62,.35,.18);
    }
    void main() {
      vec3 d = normalize(direction);
      float band = exp(-5.0*abs(d.y + d.x*.29 - .18));
      vec3 color = vec3(.012,.024,.034) + band * (.12+noise(d*8.0)) * vec3(.045,.05,.064);
      float right = smoothstep(-.24,.23,d.x) * smoothstep(0.0,.55,-d.z);
      if (right > 0.0) color += right * sectorWeather(d);
      vec3 center = normalize(vec3(-.56,.51,-1.0)) * 5.6;
      float along = dot(d,center);
      float miss2 = dot(center,center)-along*along;
      float radius = 1.62;
      if (along > 0.0) {
        float dist = sqrt(max(0.0,miss2)) - radius;
        color += tint * .38 * exp(-max(dist,0.0)*29.0);
        if (dist <= 0.0) {
          vec3 n = normalize(d*(along-sqrt(max(0.0,radius*radius-miss2))) - center);
          vec3 light = normalize(vec3(.82,.68,.05));
          float diffuse = max(0.0,dot(n,light));
          vec3 p = n * vec3(6.0,12.0,6.0);
          float relief = .50*noise(p)+.30*noise(p*3.0)+.20*noise(p*9.0);
          float ridge = smoothstep(.36,.72,relief);
          color = vec3(.032,.039,.043) + vec3(.012)*relief + tint * diffuse * (.19+ridge*.83);
          color += tint * pow(1.0-max(0.0,dot(n,-d)),3.0) * (.035+.56*diffuse);
        }
      }
      gl_FragColor=vec4(color,1.0);
    }
  `;
  const colorVertex = transform + `
    attribute vec3 data;
    varying vec3 color;
    uniform float dotScale;
    void main() { color = data; gl_Position = project(position); gl_PointSize = max(1.0, data.r*dotScale); }
  `;
  const colorFragment = `
    precision mediump float;
    varying vec3 color;
    void main() { gl_FragColor = vec4(color,1.0); }
  `;
  // A distant sheet between the stars and the relay. Its alpha also eclipses background stars.
  const frontFragment = `
    precision highp float;
    varying vec3 direction;
    uniform float arrival;
    float dustHash(vec2 cell) {
      vec3 p = fract(cell.xyx*.1031);
      p += dot(p,p.yzx+33.33);
      return fract((p.x+p.y)*p.z);
    }
    float grain(vec2 p) {
      vec2 cell = floor(p), f = fract(p);
      f = f*f*(3.0-2.0*f);
      return mix(mix(dustHash(cell),dustHash(cell+vec2(1,0)),f.x),
                 mix(dustHash(cell+vec2(0,1)),dustHash(cell+vec2(1,1)),f.x),f.y);
    }
    void main() {
      vec2 p = direction.xy / -direction.z;
      float swell = grain(p*vec2(9.0,24.0));
      float flecks = grain(p*vec2(61.0,110.0));
      float height = p.y - (.47 + p.x*.12 + .025*sin(4.7*p.x));
      height += .049*(swell-.5) + .011*(flecks-.5);
      float dust = exp(-abs(height)*24.0);
      float core = exp(-abs(height)*124.0);
      float wisps = exp(-abs(height-.048-.025*swell)*57.0);
      float density = dust*(.53+.36*swell) + core*.45 + wisps*.21;
      float edge = mix(1.78,-.04,smoothstep(0.0,1.0,arrival));
      float edgeDistance = p.x-edge + .15*(swell-.5);
      float shadow = smoothstep(-.14,.10,edgeDistance);
      float cloudDepth = (height-.035+.04*(swell-.5))*8.4;
      density = max(density,shadow*(.73+.24*swell)*exp(-cloudDepth*cloudDepth));
      vec3 chalk = mix(vec3(.31,.42,.43),vec3(.95,.88,.71),core*.79+flecks*.20);
      vec3 umbra = mix(vec3(.008,.015,.021),vec3(.084,.106,.116),swell*.83+flecks*.17);
      umbra += vec3(.065,.083,.093)*(1.0-smoothstep(.02,.25,abs(edgeDistance)))*swell;
      float fade = (1.0-smoothstep(1.40,1.78,abs(p.x))) * (1.0-smoothstep(.17,.24,abs(height)));
      gl_FragColor = vec4(mix(chalk,umbra,shadow),fade*min(.98,density*(1.0+.45*shadow)));
    }
  `;
  const frontDishVertex = transform + `
    attribute vec4 data;
    varying vec3 color;
    uniform float arrival;
    void main() {
      // The fourth material component marks metal that catches the low sun.
      float sunlight = 1.0-smoothstep(.58,.80,arrival);
      color = data.rgb*mix(.37,.92,sunlight) + sunlight*data.a*vec3(.69,.49,.26);
      gl_Position = project(position);
    }
  `;
  const panelVertex = transform + `
    attribute vec2 data;
    varying vec2 uv;
    void main() { uv = data; gl_Position = project(position); }
  `;
  const panelFragment = `
    precision mediump float;
    varying vec2 uv;
    uniform sampler2D surface;
    void main() { gl_FragColor = texture2D(surface,uv); }
  `;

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

  function relayGeometry(pressureLine = false) {
    const triangles = [], beam = beamGeometry(triangles);
    // Place the relay above the console's upper beam at the seated viewpoint.
    const anchor = [3.05,4.02,-8.7];
    const silver = [.36,.48,.46], dark = [.12,.24,.25], amber = [.83,.54,.26];
    const tile = [.16,.30,.37], seam = [.27,.43,.48];
    const material = (color,glint = 0) => pressureLine ? [...color,glint] : color;
    const point = (x,y,z = 0) => add(anchor,[x,y+x*.19,z-x*.21]);
    function build(a,b,w,h,color) {
      beam(point(...a),point(...b),w,h,material(color));
    }
    build([-1.25,0],[1.30,0],.18,.20,silver);
    build([-.27,0],[.28,0],.43,.29,dark);
    build([-.16,.10],[.16,.10],.46,.045,silver);
    build([0,.12],[.08,.51],.082,.078,silver);
    build([.37,.14],[.51,.98],.032,.042,silver);
    build([.50,.93],[.52,1.00],.060,.060,amber);

    // Rings sit closer to the viewer than the bowl's center.
    const center = point(-.06,.59,.09);
    const ring = (radius,depth) => Array.from({length:16},(_,i) => {
      const angle = i * Math.PI/8;
      const x = radius*Math.cos(angle), y = radius*Math.sin(angle);
      return point(-.06+x,.59+y*.84,.09+depth+y*.40+x*.18);
    });
    const inner = ring(.27,.07), rim = ring(.49,.24);
    const hub = pressureLine ? ring(.109,.012) : null;
    function panel(a,b,c,d) {
      triangles.push(...a,...b,...c,...a,...c,...d);
    }
    for (let i=0;i<rim.length;i++) {
      const j = (i+1)%rim.length;
      const angle = i*Math.PI/8;
      const shade = scale(silver,.62+.18*Math.sin(angle));
      // The storm relay has a deep petrol bowl. The outer lip and the
      // reflective face are separate pieces, so sunlight stays on the lip.
      const petalLight = .93+.25*Math.cos(angle+.9)-.06*(i%2);
      const surface = (vertex,tone) => [...vertex,...material(pressureLine ? scale([.20,.27,.29],petalLight*tone) : shade)];
      const left = surface(inner[i],.86), right = surface(inner[j],.86);
      if (hub) {
        const metal = material([.22,.29,.30]);
        for (const vertex of [center,hub[i],hub[j]]) triangles.push(...vertex,...metal);
        panel(surface(hub[i],.48),left,right,surface(hub[j],.48));
      } else {
        triangles.push(...center,...shade,...left,...right);
      }
      panel(left,surface(rim[i],1.20),surface(rim[j],1.20),right);
      // Two adjacent lengths of folded metal pick up the last direct light.
      const glint = i === 2 ? .96 : i === 3 ? .44 : 0;
      beam(rim[i],rim[j],.027,.027,material(silver,glint));
    }
    if (pressureLine) {
      const feed = point(-.255,.81,.46);
      // The feed sits forward of three feet on the lip. One leg catches
      // enough sky light to stay legible after the storm passes over.
      for (const [foot,width,color] of [[13,.032,[.52,.61,.60]],[1,.023,[.34,.41,.42]],[8,.024,[.26,.34,.35]]]) {
        beam(rim[foot],feed,width,width,material(color));
      }
      const neck = point(-.28,.85,.515);
      beam(feed,neck,.119,.107,material([.61,.67,.66],.12));
      beam(neck,point(-.315,.899,.575),.072,.065,material([.31,.41,.43]));
    } else {
      build([-.06,.59,.09],[.01,.66,.46],.042,.040,silver);
      build([.01,.66,.46],[.026,.678,.51],.059,.047,amber);
    }
    for (const side of [-1,1]) {
      build([side*.34,.05],[side*.66,.41],.08,.07,silver);
      for (let i=0;i<6;i++) {
        const x = side*(.68+i*.14);
        build([x,.25],[x,.73],.12,.055,scale(tile,i%2 === 0 ? 1 : .83));
      }
      build([side*.61,.47,.075],[side*1.45,.47,.075],.024,.024,seam);
      build([side*.61,.22],[side*1.45,.22],.035,.035,silver);
      build([side*.61,.74],[side*1.45,.74],.035,.035,silver);
      build([side*1.43,.22],[side*1.51,.24],.055,.055,amber);
    }
    return triangles;
  }

  function unpackMesh(asset, place = (x,y,z) => [x,y,z]) {
    // The Blender export shares points and stores one display color per triangle.
    const decode = value => new DataView(Uint8Array.from(atob(value), c => c.charCodeAt(0)).buffer);
    const points = decode(asset.vertices), faces = decode(asset.triangles);
    if (!points.byteLength || !faces.byteLength || points.byteLength % 6 || faces.byteLength % 9)
      throw new Error("Incomplete landmark mesh.");
    const positions = [];
    for (let i=0; i<points.byteLength; i+=6) {
      const x = points.getInt16(i,true)/4096, y = points.getInt16(i+2,true)/4096, z = points.getInt16(i+4,true)/4096;
      positions.push(place(x,y,z));
    }
    const geometry = [];
    for (let i=0; i<faces.byteLength; i+=9) {
      const r = faces.getUint8(i+6)/255, g = faces.getUint8(i+7)/255, b = faces.getUint8(i+8)/255;
      for (let corner=0; corner<3; corner++) {
        geometry.push(...positions[faces.getUint16(i+corner*2,true)],r,g,b);
      }
    }
    return geometry;
  }

  function ferryGeometry(asset) {
    // Bank the boarding rail toward the seated pilot beyond the top of the desk.
    const cosBank = Math.cos(.59), sinBank = Math.sin(.59);
    const cosYaw = Math.cos(.22), sinYaw = Math.sin(.22);
    const cosRoll = Math.cos(.055), sinRoll = Math.sin(.055);
    return unpackMesh(asset,(x,y,z) => {
      const height = y*cosBank-z*sinBank, depth = y*sinBank+z*cosBank;
      const broadside = x*cosYaw+depth*sinYaw;
      return [2.35+broadside*cosRoll-height*sinRoll,3.65+broadside*sinRoll+height*cosRoll,-7.6+depth*cosYaw-x*sinYaw];
    });
  }

  function wreckGeometry() {
    const triangles = [], beam = beamGeometry(triangles);
    const anchor = [2.95,4.28,-8.8];
    const plate = [.43,.28,.18], brace = [.27,.20,.15], edge = [.61,.42,.26];
    const profile = [[.78,.60],[.16,.91],[-.61,.59],[-.82,-.12],[-.53,-.72],[.14,-.89],[.71,-.52],[.92,.02]];
    const point = (x,y,z) => add(anchor,[x,y+x*.14-z*.27,z-x*.22]);
    const ring = (x,ry,rz) => profile.map(([y,z]) => point(x,y*ry,z*rz));
    function face(vertices,color) {
      for (const vertex of vertices) triangles.push(...vertex,...color);
    }

    // The foremost plating survives. The aft section has split open to the frames.
    const hull = [ring(-.47,.37,.45),ring(.36,.43,.50),ring(1.10,.32,.38),ring(1.66,.16,.23)];
    const light = [1.19,.83,.57,.49,.61,.73,.92,1.34];
    for (let i=0;i<hull.length-1;i++) {
      const left = hull[i], right = hull[i+1];
      for (let j=0;j<profile.length;j++) {
        const k = (j+1)%profile.length;
        const shade = scale(plate,light[j]);
        face([left[j],right[j],right[k]],scale(shade,.82+.09*i));
        face([left[j],right[k],left[k]],scale(shade,.77+.08*i));
      }
    }
    const bow = hull[hull.length-1], nose = point(1.73,-.02,0);
    const stern = hull[0], bulkhead = point(-.44,0,0);
    for (let j=0;j<bow.length;j++) {
      const k = (j+1)%bow.length;
      face([bow[k],bow[j],nose],scale(plate,light[j]));
      face([stern[j],stern[k],bulkhead],scale(brace,.60));
    }
    const ribs = [ring(-1.32,.24,.28),ring(-.96,.31,.36),hull[0]];
    for (const rib of ribs.slice(0,-1)) {
      for (let j=0;j<6;j++) beam(rib[j],rib[j+1],.054,.05,j<2 ? edge : brace);
    }
    for (let i=0;i<ribs.length-1;i++) {
      for (const j of [0,2,5]) beam(ribs[i][j],ribs[i+1][j],.05,.04,brace);
      beam(ribs[i][2],ribs[i+1][0],.035,.038,edge);
    }

    beam(point(.39,.29,.38),point(1.40,.15,.25),.17,.14,edge);
    beam(point(.72,.244,.386),point(1.12,.19,.337),.066,.052,[.12,.20,.22]);
    beam(point(1.19,.18,.330),point(1.37,.154,.302),.06,.046,[.12,.20,.22]);
    for (const [x,y,z,s] of [[-1.63,-.12,.12,1],[-1.84,.27,-.08,-.67]]) {
      const a = point(x-.11*s,y-.04*s,z), b = point(x+.13*s,y+.06*s,z-.04*s);
      const c = point(x+.04*s,y+.15*s,z+.07*s), d = point(x+.01*s,y-.09*s,z+.12*s);
      face([a,b,c],plate);
      face([a,d,b],brace);
      face([a,c,d],edge);
      face([b,d,c],brace);
    }
    return triangles;
  }

  function weatherStationGeometry() {
    const triangles = [], beam = beamGeometry(triangles);
    const anchor = [2.98,4.87,-9.5];
    const rim = [.57,.43,.32], supports = [.31,.25,.21], inset = [.20,.17,.15];
    const amber = [.88,.58,.27], fadedRed = [.57,.23,.17];
    const point = (x,y,z = 0) => add(anchor,[x,y*.92+x*.11-z*.15,z+x*.23]);
    const arc = (angle,radius,z) => point(Math.cos(angle)*radius,Math.sin(angle)*radius,z);
    const segments = 12, step = Math.PI*2/segments;

    function panel(a,b,c,d,color) {
      for (const vertex of [a,b,c,a,c,d]) triangles.push(...vertex,...color);
    }
    function spar(a,b,w,h,color) {
      beam(point(...a),point(...b),w,h,color);
    }

    // The recessed dock throat leaves the open part of the iris visible.
    for (let i=0;i<segments;i++) {
      const a = step*i, b = step*(i+1), brightness = .82+.25*Math.cos(a-.8);
      const outerA = arc(a,.73,.19), outerB = arc(b,.73,.19);
      const innerA = arc(a,.51,.19), innerB = arc(b,.51,.19);
      const backA = arc(a,.69,-.30), backB = arc(b,.69,-.30);
      const throatA = arc(a,.49,-.30), throatB = arc(b,.49,-.30);
      panel(outerA,outerB,innerB,innerA,scale(rim,brightness));
      panel(outerA,backA,backB,outerB,scale(supports,brightness));
      panel(innerA,innerB,throatB,throatA,scale(inset,brightness));
      panel(backA,throatA,throatB,backB,scale(supports,brightness*.66));
      if (i%3 === 0) beam(arc(a,.60,.205),arc(a,.67,.205),.061,.048,i === 6 ? fadedRed : amber);
      if (i === 1 || i === 7 || i === 9) {
        const tip = i === 7 ? .29 : .38;
        panel(arc(a,.55,.16),arc(b,.55,.16),arc(b+.22,tip,.21),arc(a+.22,tip,.21),scale(rim,brightness*.84));
      }
    }

    // The broadcast mast and ballast pier sit behind the dock face.
    spar([.32,.53,-.15],[.91,.98,-.23],.09,.082,rim);
    spar([.69,.82,-.19],[1.30,.89,-.24],.04,.052,supports);
    spar([.89,.962,-.23],[.94,1.002,-.23],.07,.07,amber);
    spar([-.59,-.31,-.18],[-1.28,-.31,-.23],.26,.18,supports);
    spar([-1.26,-.30,-.23],[-1.36,-.29,-.23],.09,.07,fadedRed);
    spar([.60,-.31,-.18],[1.27,-.31,-.23],.20,.16,supports);
    spar([1.26,-.30,-.23],[1.36,-.29,-.23],.09,.07,amber);
    return triangles;
  }

  function cockpitGeometry() {
    const triangles = [], beam = beamGeometry(triangles);
    const metal = [.14,.18,.19], frame = [.20,.25,.25], copper = [.67,.37,.16];
    for (const sign of [-1,1]) {
      const post = [sign*1.72,-.92,-2.45];
      const bend = [sign*1.48,1.35,-2.45];
      const roof = [sign*.81,1.95,-1.70];
      beam(post,bend,.09,.10,frame);
      beam(bend,roof,.12,.10,metal);
      beam(roof,[sign*.81,1.95,2],.10,.12,metal);
      beam(bend,[sign*2.05,1.35,.9],.12,.11,metal);
      beam(post,[sign*1.92,-.86,1.80],.24,.19,metal);
      beam([sign*1.42,-.89,-2.20],[sign*.55,-.92,-.50],.27,.09,metal);
      for (let i=0;i<8;i++) {
        beam([sign*(1.37-i*.067),-.83,-2.0+i*.135],[sign*(1.29-i*.067),-.83,-2.03+i*.135],.016,.012,i%3===0?copper:frame);
      }
    }
    beam([-1.72,-.92,-2.45],[1.72,-.92,-2.45],.18,.17,frame);
    beam([-.81,1.95,-1.70],[.81,1.95,-1.70],.14,.12,metal);
    beam([0,-1.48,-2.5],[0,-1.48,2.5],4.35,.14,[.045,.065,.075]);
    for (const y of [-1,1]) {
      const h = desk.y+y*(desk.height/2+.019);
      beam([-(desk.width/2+.04),h,desk.z-.02],[desk.width/2+.04,h,desk.z-.02],.08,.043,frame);
    }
    for (const sign of [-1,1]) {
      const x = sign*(desk.width/2+.02);
      beam([x,desk.y-desk.height/2,desk.z-.02],[x,desk.y+desk.height/2,desk.z-.02],.08,.043,frame);
      beam([sign*.57,-1.42,-1.91],[sign*.57,desk.y-.57,desk.z-.05],.11,.10,metal);
    }
    return triangles;
  }

  function renderer(gl, surface, reducedMotion) {
    const resources = [];
    function effect(v,f) {
      const p = program(gl,v,f);
      resources.push(() => gl.deleteProgram(p));
      return { p, projection: gl.getUniformLocation(p,"projection"), eye: gl.getUniformLocation(p,"eye") };
    }
    function buffer(values, dynamic=false) {
      const b = gl.createBuffer();
      if (!b) throw Error("Could not allocate a cockpit mesh.");
      resources.push(() => gl.deleteBuffer(b));
      gl.bindBuffer(gl.ARRAY_BUFFER,b);
      gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(values),dynamic ? gl.DYNAMIC_DRAW : gl.STATIC_DRAW);
      return { b, size: values.length };
    }
    const sky = effect(skyVertex,skyFragment), colors = effect(colorVertex,colorFragment), screen = effect(panelVertex,panelFragment);
    const front = effect(skyVertex,frontFragment), dish = effect(frontDishVertex,colorFragment);
    const frontArrival = gl.getUniformLocation(front.p,"arrival"), dishArrival = gl.getUniformLocation(dish.p,"arrival");
    const tint = gl.getUniformLocation(sky.p,"tint"), sector = gl.getUniformLocation(sky.p,"sector");
    const dotScale = gl.getUniformLocation(colors.p,"dotScale");
    const tints = [[.78,.64,.47],[.41,.68,.66],[.94,.46,.24]];
    const corners = [];
    for (const x of [-35,35]) for (const y of [-35,35]) for (const z of [-35,35]) corners.push([x,y,z]);
    const skyBox = buffer(faces.flatMap(face => quad.flatMap(i => corners[face[i]])));
    const dustSheet = buffer(quad.flatMap(i => {
      const x = i === 0 || i === 3 ? -1.8 : 1.8;
      const y = .47+.12*x + (i<2 ? -.32 : .32);
      return [24*x,24*y,-24];
    }));
    const cabin = buffer(cockpitGeometry());
    const scenery = [buffer(wreckGeometry()),buffer(relayGeometry()),buffer(weatherStationGeometry())];
    const stormRelay = buffer(relayGeometry(true));
    function landmark(asset,geometry = unpackMesh) {
      if (!asset) return null;
      try {
        return buffer(geometry(asset));
      } catch (error) {
        console.warn("Using sector scenery because the encounter mesh could not be loaded.",error);
        return null;
      }
    }
    const ferry = landmark(window.FerryMesh,ferryGeometry);
    const buoy = landmark(window.BuoyMesh);
    const buoyEye = new Float32Array(16);
    const stars = [];
    let seed = 1937;
    function random() { seed = (Math.imul(1664525,seed)+1013904223) >>> 0; return seed/4294967296; }
    const planetDirection = normalize([-.56,.51,-1]);
    for (let i=0;i<1550;i++) {
      const y = 2*random()-1, a = random()*Math.PI*2, r = Math.sqrt(1-y*y);
      const d = [r*Math.cos(a),y,r*Math.sin(a)];
      if (d.reduce((v,n,i) => v+n*planetDirection[i],0) > .955) continue;
      const intensity = .25+.65*random()**2, warm = random();
      stars.push(...scale(d,24+random()*5),intensity,intensity*(.89+.11*warm),intensity*(1.05-.23*warm));
    }
    const glStars = buffer(stars);
    function deskPlate(x,y,w,h,offset = 0) {
      const corners = [[0,0],[1,0],[1,1],[0,1]];
      return buffer(quad.flatMap(i => {
        const [u,v] = corners[i];
        return [((x+u*w)/width-.5)*desk.width, desk.y+(.5-(y+v*h)/height)*desk.height, desk.z+offset,u,v];
      }));
    }
    function surfaceTexture() {
      const id = gl.createTexture();
      if (!id) throw Error("Could not allocate a cockpit texture.");
      resources.push(() => gl.deleteTexture(id));
      gl.bindTexture(gl.TEXTURE_2D,id);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
      return id;
    }
    const panel = deskPlate(0,0,width,height);
    const pointers = buffer([],true);
    const texture = surfaceTexture();
    let atlas = null;

    function paintAtlas(view,now) {
      const atlasDuration = window.VictoryAtlas.duration;
      const elapsed = reducedMotion.matches || !Number.isFinite(view.start)
        ? atlasDuration : Math.max(0,Math.min(atlasDuration,now-view.start));
      // Cap just the map at 15 fps. The console, controls and head tracking
      // keep their existing cadence. Both eyes reuse this one uploaded image.
      const step = elapsed === atlasDuration ? atlasDuration : Math.floor(elapsed*15/1000)*1000/15;
      if (atlas && atlas.map === view.map && atlas.step === step) return;
      if (!atlas) {
        const canvas = document.createElement("canvas");
        canvas.width = 1024;
        canvas.height = Math.round(canvas.width*atlasPlate.h/atlasPlate.w);
        const ctx = canvas.getContext("2d",{alpha:false});
        if (!ctx) throw Error("Could not open the atlas drawing surface.");
        const {x,y,w,h} = atlasPlate;
        atlas = { canvas, ctx, image:surfaceTexture(), quad:deskPlate(x,y,w,h,.002), map:null, step:-1 };
      }
      atlas.ctx.save();
      window.VictoryAtlas.draw(atlas.ctx,view.map,step,0,0,atlas.canvas.width,atlas.canvas.height);
      atlas.ctx.restore();
      gl.bindTexture(gl.TEXTURE_2D,atlas.image);
      if (atlas.map === null) {
        gl.texImage2D(gl.TEXTURE_2D,0,gl.RGB,gl.RGB,gl.UNSIGNED_BYTE,atlas.canvas);
        if (gl.getError() !== gl.NO_ERROR) throw Error("Could not upload the atlas texture.");
      } else {
        gl.texSubImage2D(gl.TEXTURE_2D,0,0,0,gl.RGB,gl.UNSIGNED_BYTE,atlas.canvas);
      }
      atlas.map = view.map;
      atlas.step = step;
    }

    function use(effect,view) {
      gl.useProgram(effect.p);
      gl.uniformMatrix4fv(effect.projection,false,view.projectionMatrix);
      gl.uniformMatrix4fv(effect.eye,false,view.transform.inverse.matrix);
    }
    function mesh(buf, stride, mode) {
      gl.bindBuffer(gl.ARRAY_BUFFER,buf.b);
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0,3,gl.FLOAT,false,stride*4,0);
      if (stride > 3) {
        gl.enableVertexAttribArray(1);
        gl.vertexAttribPointer(1,stride-3,gl.FLOAT,false,stride*4,12);
      } else gl.disableVertexAttribArray(1);
      gl.drawArrays(mode,0,buf.size/stride);
    }
    function drawBuoy(view,now) {
      const roll = reducedMotion.matches ? 0 : .085*Math.sin(now*.00022);
      const c = Math.cos(roll), s = Math.sin(roll);
      const eye = view.transform.inverse.matrix;
      // Compose this eye's view with a local roll and a fixed anchor above the desk.
      for (let row=0; row<4; row++) {
        const x = eye[row], y = eye[4+row], z = eye[8+row];
        buoyEye[row] = c*x+s*y;
        buoyEye[4+row] = c*y-s*x;
        buoyEye[8+row] = z;
        buoyEye[12+row] = eye[12+row]+3.35*x+5.95*y-12*z;
      }
      gl.uniformMatrix4fv(colors.eye,false,buoyEye);
      mesh(buoy,6,gl.TRIANGLES);
      gl.uniformMatrix4fv(colors.eye,false,eye);
    }
    return {
      paintAtlas,
      upload() {
        gl.bindTexture(gl.TEXTURE_2D,texture);
        gl.texImage2D(gl.TEXTURE_2D,0,gl.RGB,gl.RGB,gl.UNSIGNED_BYTE,surface);
      },
      rays(lines) {
        pointers.size = lines.length;
        gl.bindBuffer(gl.ARRAY_BUFFER,pointers.b);
        gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(lines),gl.DYNAMIC_DRAW);
      },
      draw(view, viewport, scene, encounterId, now, storm, showAtlas) {
        const sectorIndex = scene === 1 || scene === 2 ? scene : 0;
        gl.viewport(viewport.x,viewport.y,viewport.width,viewport.height);
        gl.disable(gl.DEPTH_TEST);
        use(sky,view);
        gl.uniform3fv(tint,tints[sectorIndex]);
        gl.uniform1i(sector,sectorIndex);
        mesh(skyBox,3,gl.TRIANGLES);
        use(colors,view);
        gl.uniform1f(dotScale,Math.max(1.8,viewport.width/550));
        mesh(glStars,6,gl.POINTS);
        if (storm >= 0) {
          gl.enable(gl.BLEND);
          gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);
          use(front,view);
          gl.uniform1f(frontArrival,storm);
          mesh(dustSheet,3,gl.TRIANGLES);
          gl.disable(gl.BLEND);
          use(dish,view);
          gl.uniform1f(dishArrival,storm);
        }
        gl.enable(gl.DEPTH_TEST);
        if (storm >= 0) {
          mesh(stormRelay,7,gl.TRIANGLES);
        } else if (encounterId === "wake" && buoy) {
          drawBuoy(view,now);
        } else {
          mesh(encounterId === "lock" && ferry ? ferry : scenery[sectorIndex],6,gl.TRIANGLES);
        }
        if (storm >= 0) use(colors,view);
        mesh(cabin,6,gl.TRIANGLES);
        use(screen,view);
        gl.bindTexture(gl.TEXTURE_2D,texture);
        mesh(panel,5,gl.TRIANGLES);
        if (showAtlas) {
          gl.bindTexture(gl.TEXTURE_2D,atlas.image);
          mesh(atlas.quad,5,gl.TRIANGLES);
        }
        use(colors,view);
        mesh(pointers,6,gl.LINES);
      },
      release() { resources.forEach(f => f()); }
    };
  }

  function aim(matrix, panel) {
    const origin = [matrix[12],matrix[13],matrix[14]];
    const dir = [-matrix[8],-matrix[9],-matrix[10]];
    const distance = (desk.z-origin[2])/dir[2];
    if (dir[2] >= -.001 || distance < 0) return { origin, end: add(origin,scale(dir,2.5)) };
    const end = add(origin,scale(dir,Math.min(distance,8)));
    const u = end[0]/desk.width+.5, v = .5-(end[1]-desk.y)/desk.height;
    if (distance > 8 || u < 0 || u > 1 || v < 0 || v > 1) return { origin,end };
    end[2] += .008;
    return { origin,end,onPanel:true,button:panel.hit(u*width,v*height) };
  }

  function pointerLines(points, showBeam, dwell) {
    const lines = [];
    for (const p of points) {
      const color = p.button ? [1.0,.72,.43] : [.49,.75,.74];
      if (showBeam) lines.push(...p.origin,.12,.24,.26,...p.end,...color);
      if (!p.onPanel) continue;
      const segment = n => [p.end[0]+.014*Math.cos(n),p.end[1]+.014*Math.sin(n),p.end[2]];
      for (let i = 0; i < 28; i++) {
        const c = dwell && i/28 < dwell ? [1,1,.9] : color;
        lines.push(...segment(i*Math.PI/14),...c,...segment((i+1)*Math.PI/14),...c);
      }
    }
    return lines;
  }

  async function enter(adapter) {
    if (active) throw Error("The flight deck is already open.");
    if (!navigator.xr || !window.isSecureContext) throw Error("Open the game over HTTPS or localhost in a WebXR browser.");
    active = true;
    let session, gpu, canvas, disposed = false;
    function interrupted() {
      return new DOMException("The headset session ended during setup.","AbortError");
    }
    function cleanup() {
      if (disposed) return;
      disposed = true;
      active = false;
      gpu?.release();
      // Do not retain an idle GPU context across cockpit visits.
      canvas?.getContext("webgl")?.getExtension("WEBGL_lose_context")?.loseContext();
      adapter.onExit?.();
    }
    try {
      // requestSession must be reached directly from a user gesture.
      session = await navigator.xr.requestSession("immersive-vr");
      session.addEventListener("end",cleanup,{ once:true });
      canvas = document.createElement("canvas");
      const gl = canvas.getContext("webgl",{ xrCompatible:true, antialias:true, alpha:false, depth:true });
      if (!gl) throw Error("The flight deck needs WebGL.");
      canvas.addEventListener("webglcontextlost",() => { if (!disposed) session.end().catch(() => {}); });
      await gl.makeXRCompatible();
      if (disposed) throw interrupted();
      const layer = new XRWebGLLayer(session,gl,{ alpha:false, depth:true });
      session.updateRenderState({ baseLayer:layer, depthNear:.04, depthFar:90 });
      const tracking = await session.requestReferenceSpace("local");
      if (disposed) throw interrupted();
      let space = null;
      tracking.addEventListener("reset",() => { space = null; });
      const surface = document.createElement("canvas");
      surface.width = width; surface.height = height;
      const panel = consolePanel(surface);
      const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
      gpu = renderer(gl,surface,reducedMotion);
      let model, modelKey = "", screenKey = "", hoverKey = "", dirty = true, refreshAt = 0;
      let showAtlas = false, atlasUnavailable = false;
      let wasGazeOnly = false, dwellKey = "", dwellStart = 0, lastGazeEnd = null, dwellLock = null;
      let lastControllerRoll = null;
      const leave = () => { session.end().catch(() => {}); };
      const activate = id => adapter.activate(id);
      function sync() {
        const next = adapter.view();
        const key = JSON.stringify(next);
        if (key !== modelKey) {
          const nextScreen = JSON.stringify([next.scene,next.eyebrow,next.title]);
          if (screenKey !== nextScreen) panel.reset();
          if (dwellKey && lastGazeEnd && !dwellLock) dwellLock = { end:lastGazeEnd, key:dwellKey };
          screenKey = nextScreen; modelKey = key; model = next; dirty = true;
        }
      }
      function execute(button) {
        if (!button || disposed) return;
        // Two controllers can finish a selection before the next headset frame.
        // Accept each command against the console layout the player actually saw.
        sync();
        if (dirty) return;
        button.run(); sync(); dirty = true;
      }
      sync();
      session.addEventListener("select",event => {
        if (!space) return;
        const pose = event.frame.getPose(event.inputSource.targetRaySpace,space);
        if (!pose) return;
        const ray = aim(pose.transform.matrix,panel);
        // The first rescue button can occupy the space just used to roll.
        if (model.rescue && lastControllerRoll && event.timeStamp - lastControllerRoll.time < 500 &&
            Math.hypot(...sub(ray.end,lastControllerRoll.end)) < .035) return;
        const wasRescue = model.rescue;
        execute(ray.button);
        lastControllerRoll = !wasRescue && model.rescue ? {time:event.timeStamp, end:ray.end} : null;
      });
      function frame(now,frameState) {
        if (disposed) return;
        session.requestAnimationFrame(frame);
        if (!space) {
          const initial = frameState.getViewerPose(tracking);
          if (!initial) return;
          const m = initial.transform.matrix, yaw = Math.atan2(m[8],m[10]);
          // Anchor the cockpit at entry height and heading. Leaning and turning then work naturally.
          space = tracking.getOffsetReferenceSpace(new XRRigidTransform(
            {x:m[12],y:m[13],z:m[14]},
            {x:0,y:Math.sin(yaw/2),z:0,w:Math.cos(yaw/2)}
          ));
        }
        const pose = frameState.getViewerPose(space);
        if (!pose) return;
        if (now >= refreshAt) { sync(); refreshAt = now+300; }
        let atlasReady = hasAtlas(model) && !atlasUnavailable;
        if (atlasReady) {
          try {
            gpu.paintAtlas(model.atlas,now);
          } catch (error) {
            // Art is optional. Restore the full text console and its original
            // hit regions if this session cannot paint or allocate the plate.
            console.warn("The victory chart is unavailable in this headset session.",error);
            atlasUnavailable = true;
            atlasReady = false;
          }
        }
        if (atlasReady !== showAtlas) { showAtlas = atlasReady; dirty = true; }
        const gazeOnly = session.inputSources.length === 0;
        const reflow = dirty;
        if (reflow) {
          // Rebuild hit regions before reading rays against the new controls.
          panel.draw(model,new Set(),gazeOnly,activate,leave,showAtlas);
          if (dwellLock) {
            const [x,y] = dwellLock.end;
            dwellLock.key = panel.hit((.5+x/desk.width)*width,(.5-(y-desk.y)/desk.height)*height)?.key || "";
          }
        }
        const rays = [];
        for (const source of session.inputSources) {
          const ray = frameState.getPose(source.targetRaySpace,space);
          if (ray) rays.push(aim(ray.transform.matrix,panel));
        }
        if (gazeOnly) rays.push(aim(pose.transform.matrix,panel));
        const hovered = new Set(rays.flatMap(r => r.button ? [r.button.key] : []));
        const keys = [...hovered].sort().join(",");
        if (reflow || keys !== hoverKey || gazeOnly !== wasGazeOnly) {
          hoverKey = keys; wasGazeOnly = gazeOnly; dirty = false;
          if (!reflow || hovered.size) panel.draw(model,hovered,gazeOnly,activate,leave,showAtlas);
          gpu.upload();
        }
        let dwell = 0;
        lastGazeEnd = gazeOnly ? rays[0].end : null;
        if (dwellLock && (!gazeOnly || (keys !== dwellLock.key && Math.hypot(...sub(lastGazeEnd,dwellLock.end)) > .025))) {
          dwellLock = null;
        }
        if (!gazeOnly || dwellLock || reflow || keys !== dwellKey) {
          dwellKey = gazeOnly && !dwellLock ? keys : ""; dwellStart = now;
        } else if (keys) {
          dwell = Math.min(1,(now-dwellStart)/1600);
          if (dwell === 1) {
            dwellLock = { end:lastGazeEnd, key:keys };
            execute(rays[0].button);
          }
        }
        if (disposed) return;
        gpu.rays(pointerLines(rays,!gazeOnly,dwell));
        gl.bindFramebuffer(gl.FRAMEBUFFER,layer.framebuffer);
        gl.clearColor(0,0,0,1);
        gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
        let storm = -1;
        if (model.frontClock) {
          const {start,duration} = model.frontClock;
          storm = reducedMotion.matches ? 1 : Math.min(1,Math.max(0,(now-start)/duration));
        }
        for (const view of pose.views) gpu.draw(view,layer.getViewport(view),model.scene,model.encounterId,now,storm,showAtlas);
      }
      session.requestAnimationFrame(frame);
    } catch (err) {
      let endedDuringSetup = disposed;
      if (session && !disposed) {
        try { await session.end(); }
        catch (endError) { endedDuringSetup = endError.name === "InvalidStateError"; }
      }
      cleanup();
      if (endedDuringSetup && err.name !== "AbortError") throw interrupted();
      throw err;
    }
  }
  window.FallowVR = Object.freeze({ supported, enter });
})();
