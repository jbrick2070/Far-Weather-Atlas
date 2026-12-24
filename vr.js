/* Seated flight deck. The campaign adapter supplies the same choices used on screen. */
(() => {
  "use strict";

  const width = 1536;
  const height = 1024;
  const reportDesk = { width: 2.10, height: 1.40, y: -0.12, z: -1.65, pixels: height };
  const lowDesk = { width: 1.80, height: .5625, y: -.36, z: -1.65, pixels: 480 };
  const atlasPlate = { x:48, y:462, w:1440, h:386 };
  const ink = { field: "#10171a", card: "#192226", line: "#455052", text: "#f4f1e6", soft: "#c7d1cc", amber: "#efac73" };
  const deckInk = { field: "#112125", card: "#1b3134", rim: "#587571", mint: "#acd1c7", brass: "#edb77b" };
  const choiceCopy = { width:1472, font:30, step:31, maxLines:3 };
  const choiceStakes = { width:438, font:25, step:24, maxLines:3 };
  const pipPatterns = [[],[4],[0,8],[0,4,8],[0,2,6,8],[0,2,4,6,8],[0,2,3,5,6,8]];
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
    const paths = new Map();
    let buttons = [], bodyPage = 0, actionsPage = 0, desk = reportDesk;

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

    function symbol(path,x,y,size,color) {
      if (!path) return;
      if (!paths.has(path)) paths.set(path,new Path2D(path));
      ctx.save();
      ctx.translate(x,y);
      ctx.scale(size/24,size/24);
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.7;
      ctx.lineJoin = ctx.lineCap = "round";
      ctx.stroke(paths.get(path));
      ctx.restore();
    }

    function diceStrip(roll,x,y,available) {
      const dice = [
        ...roll.dice.map((face,i) => ({ face, color:i ? deckInk.mint : deckInk.brass })),
        ...roll.surges.map(face => ({ face, color:deckInk.brass })),
        ...(roll.bonus || []).map(face => ({ face, color:"#b9d2ed" }))
      ];
      const step = Math.min(54,Math.floor((available-232)/dice.length));
      const tile = step-8;
      for (const [i,{face,color}] of dice.entries()) {
        const left = x+i*step;
        rect(left,y,tile,46,color);
        rect(left+2,y+2,tile-4,42,"#183034");
        ctx.fillStyle = color;
        for (const pip of pipPatterns[face]) {
          ctx.beginPath();
          ctx.arc(left+tile*(.25+.25*(pip%3)),y+11+12*Math.floor(pip/3),3,0,Math.PI*2);
          ctx.fill();
        }
      }
      font(29,"monospace",650);
      text(`${roll.total} / ${roll.target} target`,x+dice.length*step+12,y+9,ink.text);
      font(20,"sans-serif",600);
      let keyX = x;
      for (const [label,color] of [["Signal / surge",deckInk.brass],["Base",deckInk.mint],["Focus","#b9d2ed"]]) {
        if (label === "Focus" && !roll.bonus?.length) continue;
        rect(keyX,y+56,10,10,color);
        text(label,keyX+17,y+50,ink.soft);
        keyX += ctx.measureText(label).width+36;
      }
    }

    // Tools have their own key names. The debrief also has a Log key, and moving
    // from one to the other must restart a dwell.
    function toolbar(view,activate,leave,button,compact) {
      const tools = view.tools || {};
      const controls = [
        ["guide","Guide",tools.guide],
        ["log","Log",tools.log],
        ["music",view.musicFailed ? "No music" : view.music ? "Music on" : "Music off",tools.music],
        ["sound",view.sound ? "Sound on" : "Sound off",view.sound ? tools.sound : tools.mute],
        ["exit","Exit VR",tools.exit]
      ];
      const sizes = compact ? [110,102,134,146,128] : [128,110,153,161,137];
      let x = compact ? 850 : 760;
      controls.forEach(([id,label,icon],i) => {
        button("tool:"+id,label,x,compact ? 18 : 25,sizes[i],compact ? 54 : 62,
          id === "exit" ? leave : () => activate(id),icon);
        x += sizes[i]+8;
      });
    }

    function compactKind(view) {
      if (!view.compact) return "";
      const options = view.actions.filter(action => action.id !== "close");
      font(42,"sans-serif",650);
      if (ctx.measureText(view.title).width > 785) return "";
      if (view.roll || options.length === 1) {
        font(29);
        if (lines(view.body,850).length > (view.roll ? 5 : 7)) return "";
        for (const action of options) {
          font(31,"sans-serif",650);
          if (ctx.measureText(action.label).width > 490) return "";
          font(27);
          if (action.detail && lines(action.detail,490).length > 2) return "";
        }
        return "report";
      }
      if (options.length !== 3) return "";
      font(choiceCopy.font);
      if (lines(view.body,choiceCopy.width).length > choiceCopy.maxLines) return "";
      for (const action of options) {
        font(35,"sans-serif",650);
        if (ctx.measureText(action.label).width > 438) return "";
        font(choiceStakes.font);
        if (lines(action.stakes || action.detail,choiceStakes.width).length > choiceStakes.maxLines) return "";
      }
      return "choices";
    }

    function layout(view,atlas) {
      const kind = atlas ? "" : compactKind(view);
      desk = kind ? lowDesk : reportDesk;
      if (canvas.height !== desk.pixels) canvas.height = desk.pixels;
      return kind;
    }

    function drawCompact(view,hovered,gazeOnly,activate,leave,kind,gazeBlocked) {
      rect(0,0,width,lowDesk.pixels,deckInk.field);
      rect(0,0,width,5,deckInk.brass);
      function key(id,label,x,y,w,h,run,icon,primary = false,hit = true) {
        const hot = hovered.has(id);
        const color = primary ? "#142221" : ink.text;
        rect(x,y,w,h,hot ? "#ffdfa8" : primary ? deckInk.brass : deckInk.rim);
        if (!primary) rect(x+2,y+2,w-4,h-4,hot ? "#456060" : "#20383a");
        font(primary ? 30 : 22,"sans-serif",650);
        const extra = icon ? 27 : 0;
        const left = x+(w-ctx.measureText(label).width-extra)/2;
        if (icon) symbol(icon,left,y+(h-20)/2,20,color);
        text(label,left+extra,y+(h-(primary ? 35 : 26))/2,color);
        if (hit) region(id,x,y,w,h,run || (() => activate(id)));
      }
      font(42,"sans-serif",650);
      text(view.title,28,21,ink.text);
      toolbar(view,activate,leave,key,true);
      rect(28,116,1480,2,deckInk.rim);
      font(25,"monospace",600);
      const telemetry = view.stats.join("    ");
      text(telemetry,29,79,deckInk.mint);
      const progressX = 59+ctx.measureText(telemetry).width;
      font(22,"sans-serif",600);
      const hint = gazeBlocked ? "Look away to enable gaze" : gazeOnly ? "Hold gaze on a key" : "Aim and select";
      let statusX = 1506;
      if (view.saveReview) {
        const w = ctx.measureText(view.saveNotice).width+36;
        statusX -= w;
        key("save-review",view.saveNotice,statusX,72,w,40,() => activate("saves"));
        statusX -= 20;
      } else if (view.saveNotice) {
        statusX -= ctx.measureText(view.saveNotice).width;
        text(view.saveNotice,statusX,84,ink.amber);
        statusX -= 20;
      }
      // A save warning never hides the instruction that unlocks gaze.
      font(22,"sans-serif",600);
      if (gazeBlocked || !view.saveNotice) {
        statusX -= ctx.measureText(hint).width;
        text(hint,statusX,84,gazeBlocked ? ink.amber : ink.soft);
      }
      if (view.eyebrow && progressX+ctx.measureText(view.eyebrow).width+22 < statusX)
        text(view.eyebrow,progressX,84,view.saveNotice ? ink.soft : deckInk.mint);
      if (kind === "report") {
        if (view.roll) diceStrip(view.roll,28,140,850);
        font(29);
        lines(view.body,850).forEach((line,i) => text(line,28,(view.roll ? 226 : 145)+i*38,ink.soft));
        let y = 140;
        for (const action of view.actions) {
          key(action.id,action.label,934,y,572,66,null,action.symbol,true);
          font(27);
          const detail = action.detail ? lines(action.detail,540) : [];
          detail.forEach((line,i) => text(line,946,y+75+32*i,ink.soft));
          y += 90+detail.length*32;
        }
        return;
      }
      font(choiceCopy.font);
      const copy = lines(view.body,choiceCopy.width);
      copy.forEach((line,i) => text(line,28,132+i*choiceCopy.step,ink.soft));
      const extraTop = copy.length > 2 ? 19 : 0;
      const back = view.actions.find(action => action.id === "close");
      if (back) key(back.id,back.label,710,18,124,54,null,back.symbol);
      view.actions.filter(action => action !== back).forEach((action,i) => {
        const x = 26 + i*500, hot = hovered.has(action.id);
        const top = 210+extraTop, cardHeight = 456-top;
        rect(x,top,482,cardHeight,hot ? deckInk.brass : deckInk.rim);
        rect(x+2,top+2,478,cardHeight-4,deckInk.card);
        const roleY = 230+extraTop*.6;
        symbol(action.symbol,x+17,roleY-6,28,deckInk.mint);
        font(24,"monospace",650);
        if (action.skill) {
          text(action.skill.toUpperCase(),x+59,roleY,deckInk.mint);
          const target = `${action.pool}d6 vs ${action.target}`;
          text(target,x+464-ctx.measureText(target).width,roleY,deckInk.mint);
        }
        font(35,"sans-serif",650);
        text(action.label,x+18,263+extraTop*.25,ink.text);
        font(choiceStakes.font);
        lines(action.stakes || action.detail,choiceStakes.width).forEach((line,row) =>
          text(line,x+18,308+row*choiceStakes.step,ink.soft));
        key(action.id,action.skill ? "Roll" : "Choose",x+14,384,454,60,null,
          action.skill ? view.tools?.roll : action.symbol,true,gazeOnly);
        if (!gazeOnly) region(action.id,x,top,482,cardHeight,() => activate(action.id));
      });
    }

    function draw(view, hovered, gazeOnly, activate, leave, atlas, kind, gazeBlocked) {
      buttons = [];
      ctx.textBaseline = "top";
      if (kind) {
        drawCompact(view,hovered,gazeOnly,activate,leave,kind,gazeBlocked);
        return;
      }
      rect(0, 0, width, height, ink.field);
      rect(0, 0, width, 6, ink.amber);
      ctx.textBaseline = "top";
      const highlighted = key => hovered.has(key);
      function button(key, label, x, y, w, h, run, icon) {
        const hot = highlighted(key);
        rect(x, y, w, h, hot ? ink.amber : ink.line);
        rect(x + 2, y + 2, w - 4, h - 4, hot ? "#795133" : ink.card);
        font(icon ? 22 : 25, "monospace", 600);
        const left = x+(w-ctx.measureText(label).width-(icon ? 26 : 0))/2;
        if (icon) symbol(icon,left,y+(h-20)/2,20,ink.text);
        text(label,left+(icon ? 26 : 0),y+(h-27)/2,ink.text);
        region(key,x,y,w,h,run || (() => activate(key)));
      }

      ctx.save();
      ctx.translate(left,32);
      ctx.scale(1.25,1.25);
      ctx.fillStyle = ink.amber;
      ctx.fill(mark);
      ctx.restore();
      font(33, "sans-serif", 650);
      text("Far Weather Atlas", 110, 35, ink.text);
      toolbar(view,activate,leave,button,false);
      rect(left, 108, width - left * 2, 2, ink.line);
      font(26, "monospace", 600);
      text(String(view.eyebrow || "Flight deck"), left, 143, ink.amber);
      text("Flight controls", right, 143, ink.amber);
      if (view.saveReview) button("save-review",view.saveNotice,1200,124,288,54,() => activate("saves"));
      font(atlas ? 46 : 60, "sans-serif", 650);
      const headings = lines(view.title || "Flight deck", leftWidth);
      const headingStep = atlas ? 51 : 65;
      headings.forEach((s, i) => text(s, left, 194 + i * headingStep, ink.text));
      let bodyTop = (atlas ? 202 : 215) + headings.length * headingStep;
      if (view.roll && !atlas) {
        diceStrip(view.roll,left,bodyTop,leftWidth);
        bodyTop += 90;
      }

      // Multi-line telemetry and variable-height cards share a stable bottom margin.
      font(27, "monospace", 600);
      const stats = [...(view.stats || []),!view.saveReview && view.saveNotice].filter(Boolean).join("    /    ");
      const statLines = stats ? lines(stats, width - 2 * left) : [];
      const footerTop = 942 - statLines.length * 40;
      const navigationTop = atlas ? atlasPlate.y - 65 : footerTop - 73;
      rect(left, footerTop, width - 2 * left, 2, ink.line);
      statLines.forEach((s, i) => text(s, left, footerTop + 20 + 40 * i, ink.text));
      font(25, "sans-serif");
      const hint = gazeBlocked ? "Look away from the controls to enable gaze."
        : gazeOnly ? "Hold your gaze on a control to select it." : "Aim at a control and select it.";
      text(hint,left,967,ink.soft);
      rect(762, 146, 2, (atlas ? atlasPlate.y : footerTop) - 166, ink.line);

      font(atlas ? 30 : 33);
      const summary = view.roll && atlas
        ? `Rolled ${[...view.roll.dice,...view.roll.surges,...(view.roll.bonus || [])].join(" + ")} = ${view.roll.total}, target ${view.roll.target}. `
        : "";
      const copy = lines(summary + (view.body || ""), leftWidth);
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
      for (const action of (view.actions || [])) {
        font(35, "sans-serif", 650);
        const label = lines(action.label,rightWidth-(action.symbol ? 104 : 60));
        font(26);
        const detail = action.detail ? lines(action.detail, rightWidth - 60) : [];
        const h = Math.max(79, 34 + 40 * label.length + (detail.length ? 8 + 32 * detail.length : 0));
        if (used && used + h > navigationTop - 202) {
          actionPages.push([]);
          used = 0;
        }
        actionPages[actionPages.length - 1].push({ action, label, detail, h });
        used += h + 13;
      }
      actionsPage = Math.min(actionsPage, actionPages.length - 1);
      let y = 196;
      for (const { action, label, detail, h } of actionPages[actionsPage]) {
        const key = action.id;
        const hot = highlighted(key) && !action.disabled;
        rect(right, y, rightWidth, h, hot ? ink.amber : ink.line);
        rect(right + 2, y + 2, rightWidth - 4, h - 4, hot ? "#523623" : ink.card);
        if (hot) rect(right + 2, y + 2, 5, h - 4, ink.amber);
        const titleH = 34+40*label.length;
        if (gazeOnly && detail.length) rect(right+2,y+2,rightWidth-4,titleH-2,hot ? "#523623" : "#273437");
        symbol(action.symbol,right+25,y+21,26,hot ? ink.amber : deckInk.mint);
        font(35, "sans-serif", 650);
        label.forEach((s,n) => text(s,right+(action.symbol ? 67 : 25),y+17+40*n,action.disabled ? ink.soft : ink.text));
        font(26);
        detail.forEach((s, n) => text(s, right + 25, y + 25 + 40 * label.length + 32 * n, ink.soft));
        if (!action.disabled) region(key,right,y,rightWidth,gazeOnly && detail.length ? titleH : h,() => activate(action.id));
        y += h + 13;
      }
      pageButtons("actions", right, rightWidth, actionsPage, actionPages.length, n => { actionsPage = n; });
    }

    return {
      draw,
      layout,
      get desk() { return desk; },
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
      gl.bindAttribLocation(result, 2, "normal");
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
  const cockpitVertex = transform + `
    attribute vec3 data;
    attribute vec3 normal;
    varying vec3 location, pigment, surfaceNormal;
    void main() {
      location = position;
      pigment = data;
      surfaceNormal = normal;
      gl_Position = project(position);
    }
  `;
  const cockpitFragment = `
    precision highp float;
    varying vec3 location, pigment, surfaceNormal;
    uniform vec3 viewer;
    uniform sampler2D surface;
    uniform float daylight;
    void main() {
      vec3 lineOfSight = normalize(viewer - location);
      vec3 n = normalize(surfaceNormal);
      if (dot(n,lineOfSight) < 0.0) n = -n;
      vec3 axes = abs(n);
      vec3 u = vec3(1.0,0.0,0.0), v = vec3(0.0,1.0,0.0);
      if (axes.x >= axes.y && axes.x >= axes.z) u = vec3(0.0,0.0,1.0);
      else if (axes.y >= axes.z) v = vec3(0.0,0.0,1.0);
      vec2 uv = vec2(dot(location,u),-dot(location,v))*4.0;
      vec4 material = texture2D(surface,uv);
      float paint = smoothstep(.008,.085,min(pigment.g,pigment.b)-pigment.r);
      vec2 bump = (material.gb*2.0-1.0)*paint*.60;
      n = normalize(n+u*bump.x-v*bump.y);
      vec3 sun = normalize(vec3(-.63,.59,-.51));
      vec3 fill = normalize(vec3(.76,.44,-.46));
      float warm = daylight*max(0.0,dot(n,sun));
      float cool = max(0.0,dot(n,fill));
      float grain = 1.0+(material.r-.15)*2.5*paint;
      vec3 diffuse = pigment*grain*(vec3(.63,.68,.68)+warm*vec3(.54,.36,.23)+cool*vec3(.14,.27,.34));
      float roughness = mix(.6,material.a,paint);
      float gloss = pow(max(0.0,dot(n,normalize(sun+lineOfSight))),mix(44.0,9.0,roughness));
      vec3 sheen = daylight*gloss*mix(.24,.115,paint)*vec3(.92,.64,.35);
      gl_FragColor = vec4(diffuse+sheen,1.0);
    }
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

  function cockpitGeometry(desk) {
    const triangles = [], beam = beamGeometry(triangles);
    const metal = [.12,.22,.23], frame = [.22,.33,.33], copper = [.66,.42,.22], gasket = [.066,.09,.09];
    const floor = -.85;
    for (const sign of [-1,1]) {
      const post = [sign*1.72,-.92,-2.45];
      const bend = [sign*1.48,1.35,-2.45];
      const roof = [sign*.81,1.95,-1.70];
      beam(post,bend,.105,.14,frame);
      beam([post[0]-sign*.05,post[1],post[2]+.07],[bend[0]-sign*.05,bend[1],bend[2]+.07],.026,.031,gasket);
      beam([post[0]+sign*.021,post[1],post[2]+.072],[bend[0]+sign*.021,bend[1],bend[2]+.072],.019,.014,sign === -1 ? copper : [.32,.47,.49]);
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
      beam([-(desk.width/2+.04),h,desk.z-.047],[desk.width/2+.04,h,desk.z-.047],.13,.044,frame);
      beam([-(desk.width/2+.04),h+y*.018,desk.z+.020],[desk.width/2+.04,h+y*.018,desk.z+.020],.016,.012,y > 0 ? copper : gasket);
    }
    for (const sign of [-1,1]) {
      const x = sign*(desk.width/2+.02);
      const bottom = desk.y-desk.height/2;
      beam([x,bottom,desk.z-.04],[x,desk.y+desk.height/2,desk.z-.04],.095,.06,frame);
      beam([sign*.57,-1.42,-1.91],[sign*.57,bottom+.05,desk.z-.10],.11,.10,metal);
      if (desk === lowDesk)
        beam([sign*.92,floor+.065,desk.z+.12],[sign*1.45,floor+.065,desk.z+.12],.050,.027,copper);
    }
    if (desk === lowDesk) beam([-1.48,floor,desk.z-.35],[1.48,floor,desk.z-.35],.96,.11,metal);
    return triangles;
  }

  function deskPoint(desk,u,v,offset = 0) {
    return [(u-.5)*desk.width,desk.y+(.5-v)*desk.height,desk.z+offset];
  }

  function withNormals(values) {
    const lighting = new Float32Array(values.length*3/2);
    let offset = 0;
    for (let i=0;i<values.length;i+=18) {
      const a = values.slice(i,i+3), b = values.slice(i+6,i+9), c = values.slice(i+12,i+15);
      const area = cross(sub(b,a),sub(c,a));
      const normal = Math.hypot(...area) > 0 ? normalize(area) : [0,1,0];
      for (let j=0;j<18;j+=6) {
        lighting.set(values.slice(i+j,i+j+6),offset);
        lighting.set(normal,offset+6);
        offset += 9;
      }
    }
    return lighting;
  }

  function deskPixel(desk,[x,y]) {
    return [(x/desk.width+.5)*width,(.5-(y-desk.y)/desk.height)*desk.pixels];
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
    const upperCabinGeometry = cockpitGeometry(reportDesk), lowerCabinGeometry = cockpitGeometry(lowDesk);
    const cabin = buffer(upperCabinGeometry);
    const lowerCabin = buffer(lowerCabinGeometry);
    const scenery = [buffer(wreckGeometry()),buffer(relayGeometry()),buffer(weatherStationGeometry())];
    function encounterViews(vertices,reportRise) {
      const compact = buffer(vertices);
      for (let i=1;i<vertices.length;i+=6) vertices[i] += reportRise;
      return {compact,report:buffer(vertices)};
    }
    const encounterScenery = {
      threads:encounterViews(spindleGeometry(),1.35),
      bowls:encounterViews(bowlsGeometry(),1.24),
      tender:encounterViews(workshopGeometry(),1.43)
    };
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
    const pouch = window.BuoyMesh?.pouch;
    const buoyTriangles = buoy ? buoy.size/18 : 0;
    const detachablePouch = Number.isInteger(pouch?.first) && Number.isInteger(pouch?.count) &&
      pouch.first > 0 && pouch.count > 0 && pouch.first+pouch.count < buoyTriangles;
    const station = {};
    const successfulStations = new Map();
    if (window.NeedleStation) {
      for (const id of ["iris","ledger","broadcast"]) {
        station[id] = {
          compact:landmark(window.NeedleStation,asset => asset.geometry(id)),
          report:landmark(window.NeedleStation,asset => asset.geometry(id,true))
        };
      }
    }
    const recorderAsset = window.PressureRecorder;
    const recorder = landmark(recorderAsset,asset => asset.staticGeometry(lowDesk));
    const recorderTrace = recorder ? buffer([],true) : null;
    let recorderKey = "", recorderReady = Boolean(recorder);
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
    function deskPlate(desk,x,y,w,h,offset = 0) {
      const corners = [[0,0],[1,0],[1,1],[0,1]];
      return buffer(quad.flatMap(i => {
        const [u,v] = corners[i];
        return [...deskPoint(desk,(x+u*w)/width,(y+v*h)/desk.pixels,offset),u,v];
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
    const panel = deskPlate(reportDesk,0,0,width,height);
    const lowerPanel = deskPlate(lowDesk,0,0,width,lowDesk.pixels);
    const pointers = buffer([],true);
    const texture = surfaceTexture();
    const recorderSurface = texturedRecorder(window.RecorderSurface);
    const recorderMount = recorderSurface && recorderAsset?.mountGeometry
      ? landmark(recorderAsset,asset => asset.mountGeometry(lowDesk)) : null;
    const finish = cockpitMaterial(window.CockpitFinish);
    const fittingsAsset = window.CockpitFittings;
    let fittingGeometry;
    const flatFittings = landmark(fittingsAsset,asset => {
      fittingGeometry = asset.geometry(lowDesk);
      return fittingGeometry;
    });
    const fittings = finish && fittingGeometry ? buffer(withNormals(fittingGeometry)) : null;
    let gauge = rollGauge(window.RollGauge);
    let textureHeight = 0;
    let atlas = null;

    function cockpitMaterial(asset) {
      if (asset?.version !== 1 || typeof asset.texture !== "string" ||
          !asset.texture.startsWith("data:image/webp;base64,") || asset.texture.length > 132*1024) return null;
      try {
        const shading = effect(cockpitVertex,cockpitFragment);
        const viewer = gl.getUniformLocation(shading.p,"viewer");
        const material = {
          shading, viewer, daylight:gl.getUniformLocation(shading.p,"daylight"), texture:surfaceTexture(), ready:false,
          upper:buffer(withNormals(upperCabinGeometry)),
          lower:buffer(withNormals(lowerCabinGeometry))
        };
        const image = new Image();
        image.onload = () => {
          if (image.width !== image.height || ![256,512].includes(image.width)) {
            console.warn("The cockpit texture has unsupported dimensions.");
            return;
          }
          gl.bindTexture(gl.TEXTURE_2D,material.texture);
          gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL,gl.NONE);
          try {
            gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,image);
            gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.REPEAT);
            gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.REPEAT);
            gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);
            gl.generateMipmap(gl.TEXTURE_2D);
            material.ready = gl.getError() === gl.NO_ERROR;
          } catch (error) {
            console.warn("The cockpit texture could not be uploaded.",error);
          } finally {
            gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL,gl.BROWSER_DEFAULT_WEBGL);
          }
        };
        image.onerror = () => console.warn("The cockpit texture could not be decoded.");
        resources.push(() => { image.onload = null; image.onerror = null; });
        image.src = asset.texture;
        return material;
      } catch (error) {
        console.warn("The cockpit surface is unavailable in this session.",error);
        return null;
      }
    }

    function rollGauge(asset) {
      if (!asset) return null;
      try {
        const canvas = document.createElement("canvas");
        canvas.width = asset.pixels.width;
        canvas.height = asset.pixels.height;
        const ctx = canvas.getContext("2d",{alpha:false});
        if (!ctx) return null;
        return {
          asset,canvas,ctx,texture:surfaceTexture(),
          frame:buffer(asset.body()),plate:buffer(asset.surface()),pointer:buffer([],true),
          key:null,start:0,from:0,value:0,target:0,painted:-1,ready:false
        };
      } catch (error) {
        console.warn("The roll gauge could not be opened.",error);
        return null;
      }
    }

    function paintGauge(roll,now) {
      if (!gauge) return;
      try {
        const key = roll ? `${roll.total}:${roll.target}:${roll.success}` : "ready";
        if (key !== gauge.key) {
          const previousKey = gauge.key;
          gauge.from = gauge.value;
          gauge.target = roll?.target > 0 ? Math.max(0,Math.min(1,roll.total/(2*roll.target))) : 0;
          gauge.start = previousKey === null || reducedMotion.matches ? now-360 : now;
          gauge.asset.paint(gauge.ctx,roll);
          gl.bindTexture(gl.TEXTURE_2D,gauge.texture);
          if (gauge.ready) gl.texSubImage2D(gl.TEXTURE_2D,0,0,0,gl.RGB,gl.UNSIGNED_BYTE,gauge.canvas);
          else gl.texImage2D(gl.TEXTURE_2D,0,gl.RGB,gl.RGB,gl.UNSIGNED_BYTE,gauge.canvas);
          gauge.key = key;
          gauge.ready = true;
        }
        const step = Math.min(12,Math.max(0,Math.floor((now-gauge.start)/30)));
        const progress = step/12;
        const value = gauge.from+(gauge.target-gauge.from)*(1-(1-progress)**3);
        if (value === gauge.painted) return;
        const vertices = gauge.asset.needle(value);
        gl.bindBuffer(gl.ARRAY_BUFFER,gauge.pointer.b);
        gl.bufferData(gl.ARRAY_BUFFER,vertices,gl.DYNAMIC_DRAW);
        gauge.pointer.size = vertices.length;
        gauge.painted = gauge.value = value;
      } catch (error) {
        console.warn("The roll gauge is unavailable in this session.",error);
        gauge = null;
      }
    }

    function texturedRecorder(asset) {
      if (!asset) return null;
      try {
        const {version,stride,triangles,vertices,texture:atlasImage} = asset;
        if (version !== 1 || stride !== 5 || !Number.isInteger(triangles) || triangles < 1 || triangles > 6000 ||
            typeof vertices !== "string" || typeof atlasImage !== "string" || !atlasImage.startsWith("data:image/webp;base64,") ||
            vertices.length+atlasImage.length > 512*1024) throw Error("Unsupported recorder package.");
        const raw = Uint8Array.from(atob(vertices),char => char.charCodeAt(0));
        const count = triangles*3*stride;
        if (raw.byteLength !== count*4) throw Error("Incomplete recorder vertices.");
        const data = new DataView(raw.buffer);
        const meshData = Float32Array.from({length:count},(_,i) => data.getFloat32(i*4,true));
        for (let i=0;i<count;i+=stride) {
          const [x,y,z,u,v] = meshData.subarray(i,i+stride);
          if (![x,y,z,u,v].every(Number.isFinite) || x < -1.6 || x > -.87 ||
              y < -.87 || y > .05 || z < -2.0 || z > -1.10 || u < 0 || u > 1 || v < 0 || v > 1)
            throw Error("Recorder vertices are outside the supported seat or texture bounds.");
        }
        const surface = {geometry:buffer(meshData),texture:surfaceTexture(),ready:false};
        const image = new Image();
        const fallback = error => console.warn("Using the procedural recorder because the baked surface is unavailable.",error);
        image.onload = () => {
          try {
            if (image.width !== image.height || ![512,1024].includes(image.width)) throw Error("Unsupported recorder texture dimensions.");
            gl.bindTexture(gl.TEXTURE_2D,surface.texture);
            gl.texImage2D(gl.TEXTURE_2D,0,gl.RGB,gl.RGB,gl.UNSIGNED_BYTE,image);
            gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);
            gl.generateMipmap(gl.TEXTURE_2D);
            if (gl.getError() !== gl.NO_ERROR) throw Error("Could not upload the recorder texture.");
            surface.ready = true;
          } catch (error) { fallback(error); }
        };
        image.onerror = fallback;
        resources.push(() => { image.onload = null; image.onerror = null; });
        image.src = atlasImage;
        return surface;
      } catch (error) {
        console.warn("Using the procedural recorder because the baked surface is unavailable.",error);
        return null;
      }
    }

    function paintRecorder(signal,now) {
      if (!recorderReady) return;
      const baked = Boolean(recorderSurface?.ready && recorderMount);
      const duration = 1100;
      const elapsed = reducedMotion.matches || !Number.isFinite(signal?.start)
        ? duration : Math.max(0,Math.min(duration,now-signal.start));
      const progress = elapsed === duration ? 1 : Math.floor(elapsed/40)*40/duration;
      const next = `${baked}:${signal?.outcome || "idle"}:${signal?.skill || ""}:${progress}`;
      if (next === recorderKey) return;
      try {
        const values = recorderAsset.dynamicGeometry(lowDesk,{...signal,progress,baked});
        gl.bindBuffer(gl.ARRAY_BUFFER,recorderTrace.b);
        gl.bufferData(gl.ARRAY_BUFFER,values,gl.DYNAMIC_DRAW);
        recorderTrace.size = values.length;
        recorderKey = next;
      } catch (error) {
        recorderReady = false;
        console.warn("The pressure recorder trace is unavailable in this session.",error);
      }
    }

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
        atlas = { canvas, ctx, image:surfaceTexture(), quad:deskPlate(reportDesk,x,y,w,h,.002), map:null, step:-1 };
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
    function mesh(buf, stride, mode, first = 0, count = buf.size/stride-first) {
      gl.bindBuffer(gl.ARRAY_BUFFER,buf.b);
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0,3,gl.FLOAT,false,stride*4,0);
      if (stride > 3) {
        gl.enableVertexAttribArray(1);
        gl.vertexAttribPointer(1,stride-3,gl.FLOAT,false,stride*4,12);
      } else gl.disableVertexAttribArray(1);
      gl.drawArrays(mode,first,count);
    }
    function drawCabin(view,compact,storm) {
      if (!finish?.ready) {
        mesh(compact ? lowerCabin : cabin,6,gl.TRIANGLES);
        if (compact && flatFittings) mesh(flatFittings,6,gl.TRIANGLES);
        return;
      }
      use(finish.shading,view);
      const m = view.transform.inverse.matrix;
      const x = m[12], y = m[13], z = m[14];
      gl.uniform3f(finish.viewer,-(m[0]*x+m[1]*y+m[2]*z),-(m[4]*x+m[5]*y+m[6]*z),-(m[8]*x+m[9]*y+m[10]*z));
      const dusk = Math.max(0,Math.min(1,(storm-.50)/.36));
      gl.uniform1f(finish.daylight,1-.72*dusk*dusk*(3-2*dusk));
      gl.bindTexture(gl.TEXTURE_2D,finish.texture);
      function draw(buf) {
        gl.bindBuffer(gl.ARRAY_BUFFER,buf.b);
        for (let i=0;i<3;i++) {
          gl.enableVertexAttribArray(i);
          gl.vertexAttribPointer(i,3,gl.FLOAT,false,36,i*12);
        }
        gl.drawArrays(gl.TRIANGLES,0,buf.size/9);
      }
      draw(compact ? finish.lower : finish.upper);
      if (compact && fittings) draw(fittings);
      gl.disableVertexAttribArray(2);
      use(colors,view);
    }
    function drawBuoy(view,now,compact,pouchTaken,pouchStart) {
      const roll = reducedMotion.matches ? 0 : .085*Math.sin(now*.00022);
      const c = Math.cos(roll), s = Math.sin(roll);
      const eye = view.transform.inverse.matrix;
      const [right,up,forward] = compact ? [1.40,1.55,-6] : [3.35,5.95,-12];
      // Compose this eye's view with a local roll and a fixed anchor above the desk.
      for (let row=0; row<4; row++) {
        const x = eye[row], y = eye[4+row], z = eye[8+row];
        buoyEye[row] = c*x+s*y;
        buoyEye[4+row] = c*y-s*x;
        buoyEye[8+row] = z;
        buoyEye[12+row] = eye[12+row]+right*x+up*y+forward*z;
      }
      gl.uniformMatrix4fv(colors.eye,false,buoyEye);
      if (detachablePouch && pouchTaken) {
        mesh(buoy,6,gl.TRIANGLES,0,pouch.first*3);
        mesh(buoy,6,gl.TRIANGLES,(pouch.first+pouch.count)*3);
        const progress = Number.isFinite(pouchStart) && !reducedMotion.matches
          ? Math.max(0,Math.min(1,(now-pouchStart)/680)) : 1;
        if (progress < 1) {
          for (let row=0;row<4;row++) {
            buoyEye[12+row] += progress*(-.61*eye[row]-1.9*eye[4+row]+.38*eye[8+row]);
          }
          gl.uniformMatrix4fv(colors.eye,false,buoyEye);
          mesh(buoy,6,gl.TRIANGLES,pouch.first*3,pouch.count*3);
        }
      } else mesh(buoy,6,gl.TRIANGLES);
      gl.uniformMatrix4fv(colors.eye,false,eye);
    }

    function successfulStation(skill,compact) {
      if (!station.broadcast || !["pilot","rigger","listener"].includes(skill)) return null;
      const key = `${skill}:${compact}`;
      if (!successfulStations.has(key)) {
        successfulStations.set(key,landmark(window.NeedleStation,asset => asset.geometry("broadcast",!compact,skill)));
      }
      return successfulStations.get(key);
    }
    return {
      paintAtlas,
      paintRecorder,
      paintGauge,
      upload() {
        gl.bindTexture(gl.TEXTURE_2D,texture);
        if (textureHeight === surface.height) {
          gl.texSubImage2D(gl.TEXTURE_2D,0,0,0,gl.RGB,gl.UNSIGNED_BYTE,surface);
        } else {
          gl.texImage2D(gl.TEXTURE_2D,0,gl.RGB,gl.RGB,gl.UNSIGNED_BYTE,surface);
          textureHeight = surface.height;
        }
      },
      rays(lines) {
        pointers.size = lines.length;
        gl.bindBuffer(gl.ARRAY_BUFFER,pointers.b);
        gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(lines),gl.DYNAMIC_DRAW);
      },
      draw(view, viewport, model, now, storm, showAtlas, compact) {
        const {scene,encounterId,buoyClose} = model;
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
          drawBuoy(view,now,buoyClose && compact,model.pouchTaken,model.recorder?.start);
        } else {
          const options = station[encounterId] || encounterScenery[encounterId];
          const exterior = encounterId === "lock" ? ferry :
            (encounterId === "broadcast" && successfulStation(model.relaySkill,compact)) || options?.[compact ? "compact" : "report"];
          mesh(exterior || scenery[sectorIndex],6,gl.TRIANGLES);
        }
        if (storm >= 0) use(colors,view);
        drawCabin(view,compact,storm);
        const baked = Boolean(recorderSurface?.ready && recorderMount);
        if (compact && recorder) {
          const body = baked ? recorderMount : recorder;
          if (body) mesh(body,6,gl.TRIANGLES);
          if (recorderReady) mesh(recorderTrace,6,gl.TRIANGLES);
        }
        if (compact && gauge?.ready) mesh(gauge.frame,6,gl.TRIANGLES);
        use(screen,view);
        if (compact && baked) {
          gl.bindTexture(gl.TEXTURE_2D,recorderSurface.texture);
          mesh(recorderSurface.geometry,5,gl.TRIANGLES);
        }
        if (compact && gauge?.ready) {
          gl.bindTexture(gl.TEXTURE_2D,gauge.texture);
          mesh(gauge.plate,5,gl.TRIANGLES);
        }
        gl.bindTexture(gl.TEXTURE_2D,texture);
        mesh(compact ? lowerPanel : panel,5,gl.TRIANGLES);
        if (showAtlas) {
          gl.bindTexture(gl.TEXTURE_2D,atlas.image);
          mesh(atlas.quad,5,gl.TRIANGLES);
        }
        use(colors,view);
        if (compact && gauge?.ready) mesh(gauge.pointer,6,gl.TRIANGLES);
        mesh(pointers,6,gl.LINES);
      },
      release() { resources.forEach(f => f()); }
    };
  }

  function aim(matrix, panel) {
    const origin = [matrix[12],matrix[13],matrix[14]];
    const dir = [-matrix[8],-matrix[9],-matrix[10]];
    const distance = (panel.desk.z-origin[2])/dir[2];
    if (dir[2] >= -.001 || distance < 0) return { origin, end: add(origin,scale(dir,2.5)) };
    const end = add(origin,scale(dir,Math.min(distance,8)));
    const [x,y] = deskPixel(panel.desk,end);
    if (distance > 8 || x < 0 || x > width || y < 0 || y > panel.desk.pixels) return { origin,end };
    end[2] += .008;
    return { origin,end,onPanel:true,button:panel.hit(x,y) };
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
      const surface = document.createElement("canvas");
      surface.width = width; surface.height = height;
      const panel = consolePanel(surface);
      const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
      gpu = renderer(gl,surface,reducedMotion);
      let model, modelKey = "", screenKey = "", hoverKey = "", dirty = true, refreshAt = 0;
      let showAtlas = false, atlasUnavailable = false;
      let kind = "", wasGazeOnly = false, wasDwelling = false;
      let dwellKey = "", dwellStart = 0, lastGazeEnd = null, dwellLock = null;
      let lastTransition = null, buttonSeen = false, settling = false;
      let gazeNeedsClear = false;       // Dwell waits until the ray has left every key
      const nativeGaze = new WeakSet(); // Gaze sources that have used their own select button
      const presses = new WeakMap();    // The screen on which each source started its press
      const leave = () => { session.end().catch(() => {}); };
      const activate = id => adapter.activate(id);
      function sync() {
        const next = adapter.view();
        const key = JSON.stringify(next);
        if (key !== modelKey) {
          const nextScreen = JSON.stringify([next.scene,next.eyebrow,next.title,next.actions.map(action => action.id)]);
          if (screenKey !== nextScreen) panel.reset();
          if (dwellKey && lastGazeEnd && !dwellLock) dwellLock = { end:lastGazeEnd, key:dwellKey };
          screenKey = nextScreen; modelKey = key; model = next; dirty = true;
        }
      }
      // A campaign decision settles after the save check, so run() can return a
      // promise. Input waits for it, and onScreenChange sees the settled screen.
      function execute(button,onScreenChange) {
        if (!button || disposed || settling) return;
        // Two controllers can finish a selection before the next headset frame.
        // Accept each command against the console layout the player actually saw.
        sync();
        if (dirty) return;
        const before = screenKey;
        function settled() {
          settling = false;
          if (disposed) return;
          sync(); dirty = true;
          if (before !== screenKey) onScreenChange?.();
        }
        settling = true;
        const outcome = button.run();
        if (typeof outcome?.then === "function") outcome.then(settled,settled);
        else settled();
      }
      function pauseAim() {
        dwellKey = "";
        lastGazeEnd = null;
        dirty = true;
      }
      // The view may return with another key under a resting gaze.
      function interruptAim() {
        pauseAim();
        gazeNeedsClear = true;
      }
      // Some devices report the head ray as a source. Any real pointer outranks it.
      const isGaze = source => source.targetRayMode === "gaze";
      const pointers = () => [...session.inputSources].filter(source => !isGaze(source));
      function noteTransition(source,end) {
        lastTransition = {source,end,time:performance.now()};
      }
      function inputSuspended() {
        return session.visibilityState === "hidden" || session.visibilityState === "visible-blurred";
      }
      sync();
      tracking.addEventListener("reset",() => {
        space = null;
        interruptAim();
        dwellLock = null;
        // Old coordinates cannot show that a ray has moved since the last command.
        if (lastTransition) lastTransition.end = null;
      });
      session.addEventListener("visibilitychange",interruptAim);
      session.addEventListener("selectstart",event => {
        if (isGaze(event.inputSource)) nativeGaze.add(event.inputSource);
        presses.set(event.inputSource,screenKey);
      });
      session.addEventListener("select",event => {
        const source = event.inputSource, gaze = isGaze(source);
        const pressedOn = presses.get(source) ?? screenKey;
        presses.delete(source);
        if (gaze) nativeGaze.add(source);
        // A pointer must have been drawn before it can choose, and a gaze button
        // never acts beside a pointer.
        if (!space || inputSuspended() || (gaze ? pointers().length : wasGazeOnly)) return;
        if (pressedOn !== screenKey) return;
        const pose = event.frame.getPose(source.targetRaySpace,space);
        if (!pose) return;
        const ray = aim(pose.transform.matrix,panel);
        // The next screen can put a different command under a stationary ray.
        if (lastTransition && event.timeStamp-lastTransition.time < 500 &&
            (!lastTransition.end || Math.hypot(...sub(ray.end,lastTransition.end)) < .035)) return;
        execute(ray.button,() => noteTransition(source,ray.end));
      });
      function frame(now,frameState) {
        if (disposed) return;
        session.requestAnimationFrame(frame);
        if (session.visibilityState === "hidden") return;
        // A system menu leaves the cockpit visible but takes the input.
        const suspended = inputSuspended();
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
        if (!pose) {
          pauseAim();
          return;
        }
        if (now >= refreshAt) { sync(); refreshAt = now+300; }
        const displayed = model;
        let atlasReady = hasAtlas(displayed) && !atlasUnavailable;
        if (atlasReady) {
          try {
            gpu.paintAtlas(displayed.atlas,now);
          } catch (error) {
            // Art is optional. Restore the full text console and its original
            // hit regions if this session cannot paint or allocate the plate.
            console.warn("The victory chart is unavailable in this headset session.",error);
            atlasUnavailable = true;
            atlasReady = false;
          }
        }
        if (atlasReady !== showAtlas) { showAtlas = atlasReady; dirty = true; }
        const pointing = pointers();
        const gazeOnly = pointing.length === 0;
        const gazer = gazeOnly ? [...session.inputSources].find(isGaze) : null;
        const dwelling = gazeOnly && !nativeGaze.has(gazer);
        if (!dwelling) {
          buttonSeen = true;
          gazeNeedsClear = false;
        } else if (buttonSeen && !wasDwelling) {
          gazeNeedsClear = true;
        }
        const reflow = dirty || gazeOnly !== wasGazeOnly || dwelling !== wasDwelling;
        if (reflow) {
          // Rebuild hit regions before reading rays against the new controls.
          kind = panel.layout(displayed,showAtlas);
          panel.draw(displayed,new Set(),dwelling,activate,leave,showAtlas,kind,dwelling && gazeNeedsClear);
          if (dwellLock) dwellLock.key = panel.hit(...deskPixel(panel.desk,dwellLock.end))?.key || "";
        }
        const rays = [];
        for (const source of suspended ? [] : gazer ? [gazer] : pointing) {
          const sourcePose = frameState.getPose(source.targetRaySpace,space);
          if (!sourcePose) continue;
          const ray = aim(sourcePose.transform.matrix,panel);
          if (lastTransition?.source === source && lastTransition.end &&
              Math.hypot(...sub(ray.end,lastTransition.end)) >= .035) lastTransition = null;
          rays.push(ray);
        }
        if (gazeOnly && !suspended && !rays.length) rays.push(aim(pose.transform.matrix,panel));
        const gaze = gazeOnly && rays[0];
        const gazeCleared = gazeNeedsClear && gaze && !gaze.button;
        if (gazeCleared) gazeNeedsClear = false;
        const hovered = new Set(rays.flatMap(r => r.button ? [r.button.key] : []));
        const keys = [...hovered].sort().join(",");
        if (reflow || keys !== hoverKey || gazeCleared) {
          hoverKey = keys; wasGazeOnly = gazeOnly; wasDwelling = dwelling; dirty = false;
          if (!reflow || hovered.size || gazeCleared)
            panel.draw(displayed,hovered,dwelling,activate,leave,showAtlas,kind,dwelling && gazeNeedsClear);
          gpu.upload();
        }
        let dwell = 0;
        lastGazeEnd = dwelling && gaze ? gaze.end : null;
        if (dwellLock && !suspended && (!lastGazeEnd || (keys !== dwellLock.key && Math.hypot(...sub(lastGazeEnd,dwellLock.end)) > .025))) {
          dwellLock = null;
        }
        if (!lastGazeEnd || gazeNeedsClear || dwellLock || reflow || keys !== dwellKey) {
          dwellKey = lastGazeEnd && !gazeNeedsClear && !dwellLock ? keys : ""; dwellStart = now;
        } else if (keys) {
          dwell = Math.min(1,(now-dwellStart)/1600);
          if (dwell === 1) {
            dwellLock = { end:lastGazeEnd, key:keys };
            execute(gaze.button,() => noteTransition(gazer,gaze.end));
          }
        }
        if (disposed) return;
        gpu.rays(pointerLines(rays,!gazeOnly,dwell));
        gl.bindFramebuffer(gl.FRAMEBUFFER,layer.framebuffer);
        gl.clearColor(0,0,0,1);
        gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
        let storm = -1;
        if (displayed.frontClock) {
          const {start,duration} = displayed.frontClock;
          storm = reducedMotion.matches ? 1 : Math.min(1,Math.max(0,(now-start)/duration));
        }
        if (kind) {
          gpu.paintRecorder(displayed.recorder,now);
          gpu.paintGauge(displayed.roll,now);
        }
        for (const view of pose.views)
          gpu.draw(view,layer.getViewport(view),displayed,now,storm,showAtlas,Boolean(kind));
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
