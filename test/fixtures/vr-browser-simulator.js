// Simulated headset poses and input. The game still draws with the browser's WebGL.
(() => {
  if (typeof window === "undefined") return; // A bare "node --test" also loads this file.
  const eyeWidth = 900;
  const eyeHeight = 750;
  const controller = { targetRayMode: "tracked-pointer", targetRaySpace: {}, profiles: ["oculus-touch", "generic-trigger-squeeze-thumbstick"] };
  // Some devices report the head ray as an input source, with or without a button.
  const gazer = { targetRayMode: "gaze", targetRaySpace: {} };
  // A pinch pointer is listed only while the player pinches, and each pinch is a new one.
  // A hand is listed while it is in view.
  let pinch;
  const hand = { targetRayMode: "tracked-pointer", targetRaySpace: {}, profiles: ["generic-hand", "generic-hand-select"] };
  const sources = {
    controller: [controller], gaze: [], "gaze-source": [gazer], mixed: [gazer, controller], hand: [hand],
    get pinch() { return [pinch = { targetRayMode: "transient-pointer", targetRaySpace: {}, profiles: [] }]; }
  };
  const identity = () => new Float32Array([
    1,0,0,0, 0,1,0,0, 0,0,1,0, 0,0,0,1
  ]);
  const head = identity();
  const ray = identity();
  const eyes = [identity(), identity()];
  const projection = new Float32Array([
    1.02,0,0,0, 0,1.224,0,0, 0,0,-1.000889,-1, 0,0,-.080035,0
  ]);
  const views = eyes.map((matrix, index) => ({
    projectionMatrix: projection, transform: { inverse: { matrix } }, index
  }));
  const state = window.vrTest = {
    mode: "controller", time: performance.now(), errors: [],
    ended: false, tracked: true, draws: 0, labels: []
  };
  // Keep arrival animations and the frame clock on the same deterministic timeline.
  Object.defineProperty(performance, "now", {value: () => state.time});
  const frame = {
    getViewerPose: () => state.tracked ? { transform: { matrix: head }, views } : null,
    getPose: space => ({ transform: { matrix: space === gazer.targetRaySpace ? head : ray } })
  };
  const store = "fallow-signal.campaign.v2";
  state.saved = () => JSON.parse(localStorage.getItem(store));

  state.lean = x => {
    head[12] = x;
    eyes[0][12] = .032 - x;
    eyes[1][12] = -.032 - x;
  };
  state.lean(0);
  state.setMode = mode => {
    state.mode = mode;
    if (state.session) state.session.inputSources = sources[mode];
  };
  // visibilityState is "visible", "visible-blurred" under a system menu, or "hidden".
  state.setVisibility = value => {
    state.session.visibilityState = value;
    state.session.dispatchEvent(new Event("visibilitychange"));
  };

  // Capture the labels and their actual text bounds from the console texture.
  // The desktop UI and any small textures such as the atlas are irrelevant.
  const canvas = CanvasRenderingContext2D.prototype;
  const fillRect = canvas.fillRect;
  const fillText = canvas.fillText;
  const isConsole = ctx => !ctx.canvas.isConnected && ctx.canvas.width === 1536;
  canvas.fillRect = function(x, y, w, h) {
    if (isConsole(this) && x === 0 && y === 0 && w === this.canvas.width && h === this.canvas.height) {
      state.labels = [];
      state.panelHeight = h;
    }
    return fillRect.call(this, x, y, w, h);
  };
  canvas.fillText = function(label, x, y, ...rest) {
    if (isConsole(this)) {
      const m = this.measureText(label);
      const left = x - m.actualBoundingBoxLeft;
      const right = x + m.actualBoundingBoxRight;
      const top = y - m.actualBoundingBoxAscent;
      const bottom = y + m.actualBoundingBoxDescent;
      state.labels.push({
        label, x: (left + right) / 2, y: (top + bottom) / 2,
        left, right, top, bottom
      });
    }
    return fillText.call(this, label, x, y, ...rest);
  };

  const webgl = WebGLRenderingContext.prototype;
  const trackedGeometry = new Map();
  const trackedBuffers = new WeakMap();
  let viewportX = 0;
  state.trackGeometry = (name, vertices) => {
    const size = vertices.length;
    const variants = trackedGeometry.get(size) || [];
    variants.push({ name, vertices: Float32Array.from(vertices) });
    trackedGeometry.set(size, variants);
  };
  const bufferData = webgl.bufferData;
  webgl.bufferData = function(target, data, usage) {
    const variants = trackedGeometry.get(data?.length);
    if (target === this.ARRAY_BUFFER && variants) {
      const mesh = variants.find(({vertices}) => vertices.every((n, i) => n === data[i]));
      const buffer = this.getParameter(this.ARRAY_BUFFER_BINDING);
      if (mesh && buffer) trackedBuffers.set(buffer, mesh.name);
    }
    return bufferData.call(this, target, data, usage);
  };
  const viewport = webgl.viewport;
  webgl.viewport = function(x, y, w, h) {
    viewportX = x;
    return viewport.call(this, x, y, w, h);
  };
  for (const method of ["drawArrays", "drawElements"]) {
    const draw = webgl[method];
    webgl[method] = function(...args) {
      state.draws++;
      if (args[0] === this.LINES) state.lines += args[method === "drawArrays" ? 2 : 1] / 2;
      if (trackedGeometry.size) {
        const buffer = this.getParameter(this.ARRAY_BUFFER_BINDING);
        if (trackedBuffers.has(buffer)) {
          state.geometryDraws.push({
            name: trackedBuffers.get(buffer),
            eye: viewportX ? "right" : "left",
            triangles: args[0] === this.TRIANGLES ? args[method === "drawArrays" ? 2 : 1] / 3 : 0
          });
        }
      }
      return draw.apply(this, args);
    };
  }
  const texImage2D = webgl.texImage2D;
  webgl.texImage2D = function(...args) {
    if (state.textureAudit) {
      const source = args.length === 6 ? args[5] : null;
      state.textureAudit.push({
        width: source ? source.naturalWidth || source.width : args[3],
        height: source ? source.naturalHeight || source.height : args[4],
        format: args[2] === this.RGBA ? "RGBA" : args[2] === this.RGB ? "RGB" : args[2],
        level: args[1]
      });
    }
    return texImage2D.apply(this,args);
  };
  webgl.makeXRCompatible = async () => {};
  window.XRRigidTransform = class {};
  window.XRWebGLLayer = class {
    constructor(session, gl) {
      state.gl = gl;
      gl.canvas.width = eyeWidth * 2;
      gl.canvas.height = eyeHeight;
      this.framebuffer = null;
    }
    getViewport(view) {
      return {x: view.index * eyeWidth, y: 0, width: eyeWidth, height: eyeHeight};
    }
  };
  Object.defineProperty(navigator, "xr", { value: {
    isSessionSupported: async () => true,
    requestSession: async type => {
      if (type !== "immersive-vr") throw new Error("Unexpected WebXR session type");
      const session = state.session = new EventTarget();
      state.callback = null;
      state.ended = false;
      state.tracked = true;
      state.labels = [];
      state.lean(0);
      state.setMode(state.mode);
      session.visibilityState = "visible";
      session.end = async () => {
        state.ended = true;
        session.dispatchEvent(new Event("end"));
      };
      session.requestAnimationFrame = callback => { state.callback = callback; };
      const space = state.space = new EventTarget();
      space.getOffsetReferenceSpace = () => space;
      session.requestReferenceSpace = async () => space;
      session.updateRenderState = () => {};
      return session;
    }
  }});

  state.observe = () => {
    const gameVR = window.FallowVR;
    window.FallowVR = {
      ...gameVR,
      enter(adapter) {
        const observed = { ...adapter, activate(id) {
          const outcome = adapter.activate(id);
          if (outcome) state.settled = outcome;
          return outcome;
        } };
        state.adapter = observed;
        return gameVR.enter(observed);
      }
    };
  };
  // Campaign decisions wait for the save lock. Tests resume when they settle.
  state.idle = async () => { await state.settled; await null; };
  state.step = (elapsed = 20) => {
    state.time += elapsed;
    if (state.ended) return;
    if (!state.callback) throw new Error("WebXR has not requested a frame");
    state.draws = state.lines = 0;
    state.geometryDraws = [];
    state.callback(state.time, frame);
    if (!state.ended) {
      const err = state.gl.getError();
      if (err !== state.gl.NO_ERROR) state.errors.push(err);
    }
  };
  state.aim = (x, y, mode = state.mode) => {
    const pose = mode.startsWith("gaze") ? head : ray;
    const compact = state.panelHeight === 480;
    const w = compact ? 1.8 : 2.1;
    const h = compact ? .5625 : 1.4;
    const centerY = compact ? -.36 : -.12;
    const dx = (x / 1536 - .5) * w - pose[12];
    const dy = centerY + (.5 - y / state.panelHeight) * h - pose[13];
    const dz = -1.65 - pose[14];
    const length = Math.hypot(dx, dy, dz);
    pose[8] = -dx / length;
    pose[9] = -dy / length;
    pose[10] = -dz / length;
  };
  const input = (type, name = { "gaze-source": "gaze", pinch: "pinch", hand: "hand" }[state.mode] || "controller") => {
    const event = new Event(type);
    Object.defineProperty(event, "timeStamp", {value: state.time});
    event.frame = frame;
    event.inputSource = { gaze: gazer, controller, pinch, hand }[name];
    state.session.dispatchEvent(event);
  };
  state.pressStart = name => input("selectstart", name);
  state.release = name => input("select", name);
  state.select = name => { state.pressStart(name); state.release(name); };
  state.capture = (crop = [0, 0, eyeWidth, eyeHeight]) => {
    state.step();
    // A separate copy retains each eye during readback without changing the
    // WebGL context options the game requests.
    const [x,y,w,h] = crop;
    const output = document.createElement("canvas");
    output.width = w;
    output.height = h;
    const ctx = output.getContext("2d");
    return [0, 1].map(eye => {
      ctx.drawImage(state.gl.canvas,eye*eyeWidth+x,y,w,h,0,0,w,h);
      return output.toDataURL("image/png").split(",")[1];
    });
  };
})();
