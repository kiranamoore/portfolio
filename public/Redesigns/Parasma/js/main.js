const videos = [...document.querySelectorAll(".hero-video")];
let active = videos[0] || document.querySelector(".hero-media");
let standby = videos[1] || null;
const frameSec = 1001 / 30000;
let swapping = false;

function showActive() {
  videos.forEach((item) => item.classList.toggle("is-active", item === active));
}

function park(video) {
  if (!video) return;
  video.pause();
  if (video.currentTime > 0.001) video.currentTime = 0;
}

function reveal(next) {
  if (!active || active === next) {
    swapping = false;
    return;
  }
  const previous = active;
  active = next;
  standby = previous;
  showActive();
  if (active.paused) {
    const play = active.play();
    if (play) play.catch(() => {});
  }
  window.setTimeout(() => park(previous), 1500);
  swapping = false;
}

function beginHandoff(remaining) {
  if (swapping || !active || !standby) return;
  if (standby.readyState < 2 || standby.seeking) return;
  if (standby.paused) {
    const play = standby.play();
    if (play) play.catch(() => {});
  }
  if (remaining > frameSec * 1.2) return;
  if (standby.paused || standby.currentTime < 0.02) {
    if (standby.requestVideoFrameCallback) standby.requestVideoFrameCallback(() => beginHandoff(0));
    return;
  }
  swapping = true;
  reveal(standby);
}

async function boot() {
  if (!active) return;
  videos.forEach((video) => {
    video.muted = true;
    video.addEventListener("ended", () => {
      if (video === active) beginHandoff(0);
    });
  });
  const src = active.currentSrc || active.getAttribute("src");
  if (standby && src) {
    const bytes = await (await fetch(src)).arrayBuffer();
    active.src = URL.createObjectURL(new Blob([bytes], { type: "video/mp4" }));
    standby.src = URL.createObjectURL(new Blob([bytes.slice(0)], { type: "video/mp4" }));
  }
  showActive();
  const start = () => {
    const play = active.play();
    if (play) play.catch(() => {});
  };
  if (active.readyState >= 2) start();
  else active.addEventListener("loadeddata", start, { once: true });
  if (standby) {
    if (standby.readyState >= 2) park(standby);
    else standby.addEventListener("loadeddata", () => park(standby), { once: true });
  }
}

if (videos.length) boot();

const hero = document.querySelector(".hero");
const title = document.querySelector(".hero-title");
const phrases = [...document.querySelectorAll(".hero-title .phrase")];
const clipCanvas = document.createElement("canvas");
const clipCtx = clipCanvas.getContext("2d", { alpha: false });
const maskCanvas = document.createElement("canvas");
const maskCtx = maskCanvas.getContext("2d", { alpha: false });
const blurCanvas = document.createElement("canvas");
const blurCtx = blurCanvas.getContext("2d", { alpha: false });

function mediaSize(media) {
  return {
    width: media.displayWidth || media.videoWidth || media.naturalWidth || media.codedWidth,
    height: media.displayHeight || media.videoHeight || media.naturalHeight || media.codedHeight,
  };
}

function mediaReady(media) {
  if (!media) return false;
  if (media.tagName === "IMG") return media.complete && media.naturalWidth > 0;
  return media.readyState >= 2;
}

function coverSource(media, boxW, boxH) {
  const size = mediaSize(media);
  const scale = Math.max(boxW / size.width, boxH / size.height);
  const sw = boxW / scale;
  const sh = boxH / scale;
  return {
    sx: (size.width - sw) / 2,
    sy: (size.height - sh) / 2,
    sw,
    sh,
  };
}

function placeClip() {
  if (!hero || !phrases.length) return;
  const heroRect = hero.getBoundingClientRect();
  hero.style.setProperty("--clip-w", `${heroRect.width}px`);
  hero.style.setProperty("--clip-h", `${heroRect.height}px`);
  phrases.forEach((phrase) => {
    const rect = phrase.getBoundingClientRect();
    phrase.style.setProperty("--clip-x", `${heroRect.left - rect.left}px`);
    phrase.style.setProperty("--clip-y", `${heroRect.top - rect.top}px`);
  });
}

let clipSource = active;
let frameDecoder = null;
let decodedFrame = null;
let decodedIndex = -1;
let decoding = false;
const loopMs = 7666;
const loopStart = performance.now();

function frameIndexNow(count) {
  const elapsed = (performance.now() - loopStart) % loopMs;
  return Math.min(count - 1, Math.floor((elapsed / loopMs) * count));
}

function requestDecodedFrame() {
  if (!frameDecoder || decoding) return;
  const count = frameDecoder.tracks.selectedTrack.frameCount || 230;
  const index = frameIndexNow(count);
  if (index === decodedIndex) return;
  decoding = true;
  frameDecoder.decode({ frameIndex: index }).then((result) => {
    if (decodedFrame && decodedFrame.close) decodedFrame.close();
    decodedFrame = result.image;
    decodedIndex = index;
    clipSource = decodedFrame;
  }).catch(() => {
    clipSource = active;
  }).finally(() => {
    decoding = false;
  });
}

async function setupDecoder() {
  if (!active || active.tagName !== "IMG" || typeof ImageDecoder === "undefined") return;
  const src = active.currentSrc || active.getAttribute("src");
  const bytes = await (await fetch(src)).arrayBuffer();
  const decoder = new ImageDecoder({ data: bytes, type: "image/webp" });
  await decoder.tracks.ready;
  frameDecoder = decoder;
  requestDecodedFrame();
}

if (active && active.tagName === "IMG") {
  if (active.complete) setupDecoder();
  else active.addEventListener("load", () => setupDecoder(), { once: true });
}

function paintClip() {
  const source = clipSource;
  if (!source || !hero || !title) return;
  if (source === active && !mediaReady(active)) return;
  const width = hero.clientWidth;
  const height = hero.clientHeight;
  if (!width || !height) return;
  if (clipCanvas.width !== width || clipCanvas.height !== height) {
    clipCanvas.width = maskCanvas.width = blurCanvas.width = width;
    clipCanvas.height = maskCanvas.height = blurCanvas.height = height;
  }
  const fitted = coverSource(source, width, height);
  maskCtx.filter = "grayscale(1) contrast(1400%)";
  maskCtx.drawImage(source, fitted.sx, fitted.sy, fitted.sw, fitted.sh, 0, 0, width, height);
  maskCtx.filter = "none";
  blurCtx.filter = "blur(5px)";
  blurCtx.drawImage(maskCanvas, 0, 0);
  blurCtx.filter = "none";
  const sharp = maskCtx.getImageData(0, 0, width, height).data;
  const soft = blurCtx.getImageData(0, 0, width, height).data;
  const frame = clipCtx.createImageData(width, height);
  const out = frame.data;
  for (let i = 0; i < out.length; i += 4) {
    const hole = sharp[i] < 200 && soft[i] > 16;
    const shade = hole ? 168 : 255;
    out[i] = out[i + 1] = out[i + 2] = shade;
    out[i + 3] = 255;
  }
  clipCtx.putImageData(frame, 0, 0);
  title.style.setProperty("--clip-frame", `url("${clipCanvas.toDataURL("image/jpeg", 0.85)}")`);
}

if (phrases.length && active && hero && title) {
  const tick = (now, meta) => {
    requestDecodedFrame();
    paintClip();
    if (meta && active && !swapping && active.duration) {
      const remaining = active.duration - meta.mediaTime;
      if (remaining > 0 && remaining < 0.22) beginHandoff(remaining);
    }
    const playing = active;
    if (playing && playing.requestVideoFrameCallback) playing.requestVideoFrameCallback(tick);
    else window.requestAnimationFrame(tick);
  };
  const begin = () => {
    placeClip();
    tick();
  };
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(begin);
  else begin();
  window.addEventListener("resize", placeClip);
}

const source = document.querySelector(".press-list");
const track = document.querySelector(".marquee-track");
if (source && track && track.children.length === 1) {
  const clone = source.cloneNode(true);
  clone.setAttribute("aria-hidden", "true");
  track.appendChild(clone);
}

const tokenViz = document.querySelector(".token-viz");
const tokenLive = document.getElementById("token-live");
const tokenStage = document.getElementById("token-stage");

if (tokenViz && tokenLive && tokenStage) {
  const predictions = [
    { prompt: "I slept on a soft", token: "pillow", suffix: ".", lines: ["I slept", "on a", "soft"] },
    { prompt: "I threw a hard", token: "rock", suffix: ".", lines: ["I threw", "a", "hard"] },
  ];
  const digits = "0123456789";
  const cycleMs = 6200;
  const fadeMs = 700;
  const blank = ["00000", "00000", "00000", "00000", "00000", "00000", "00000"];
  const glyphs = {
    I: ["11111", "00100", "00100", "00100", "00100", "00100", "11111"],
    a: ["00000", "00000", "01110", "00001", "01111", "10001", "01111"],
    c: ["00000", "00000", "01111", "10000", "10000", "10000", "01111"],
    d: ["00001", "00001", "01111", "10001", "10001", "10001", "01111"],
    e: ["00000", "00000", "01110", "10001", "11111", "10000", "01111"],
    f: ["00110", "01001", "01000", "11100", "01000", "01000", "01000"],
    h: ["10000", "10000", "10110", "11001", "10001", "10001", "10001"],
    i: ["00100", "00000", "01100", "00100", "00100", "00100", "01110"],
    k: ["10000", "10000", "10010", "10100", "11000", "10100", "10010"],
    l: ["01100", "00100", "00100", "00100", "00100", "00100", "01110"],
    n: ["00000", "00000", "11110", "10001", "10001", "10001", "10001"],
    o: ["00000", "00000", "01110", "10001", "10001", "10001", "01110"],
    p: ["00000", "00000", "11110", "10001", "10001", "11110", "10000"],
    r: ["00000", "00000", "10110", "11001", "10000", "10000", "10000"],
    s: ["00000", "00000", "01111", "10000", "01110", "00001", "11110"],
    t: ["00100", "00100", "11111", "00100", "00100", "00100", "00011"],
    w: ["00000", "00000", "10001", "10001", "10101", "10101", "01010"],
    y: ["00000", "00000", "10001", "10001", "01111", "00001", "11110"],
  };
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const clamp = (value) => Math.max(0, Math.min(1, value));
  const ease = (value) => {
    const t = clamp(value);
    return t * t * (3 - 2 * t);
  };

  function rasterize(text) {
    const letters = [...text];
    const rows = blank.length;
    const sourceColumns = blank[0].length;
    const scale = 2;
    const widened = sourceColumns + scale - 1;
    const columns = Math.max(0, letters.length * (widened + 1) - 1);
    const cells = [];
    for (let row = 0; row < rows; row += 1) {
      letters.forEach((letter, index) => {
        const source = glyphs[letter] || blank;
        const line = Array(widened).fill(false);
        for (let column = 0; column < sourceColumns; column += 1) {
          if (source[row][column] === "1") {
            for (let offset = 0; offset < scale; offset += 1) line[column + offset] = true;
          }
        }
        cells.push(...line);
        if (index < letters.length - 1) cells.push(false);
      });
    }
    return { cells, columns };
  }

  function digitAt(index, tick) {
    return digits[(index * 17 + tick * 29) % digits.length];
  }

  function orderValue(index, seed = 0) {
    return ((index * 37 + seed * 17 + 13) % 101) / 100;
  }

  function makeCells(parent, raster, seed, salt) {
    return raster.cells.map((on, index) => {
      const cell = document.createElement("span");
      cell.className = "token-cell";
      cell.dataset.on = on ? "1" : "0";
      cell.dataset.order = String(orderValue(index, seed));
      cell.textContent = digitAt(index + salt, 0);
      parent.appendChild(cell);
      return cell;
    });
  }

  function build(prediction) {
    const root = document.createElement("div");
    root.className = "token-composition";
    root.hidden = true;
    const context = document.createElement("div");
    context.className = "token-context";
    const lines = prediction.lines.map((text, seed) => {
      const raster = rasterize(text);
      const line = document.createElement("div");
      line.className = "token-line";
      line.style.setProperty("--cols", raster.columns);
      line.style.setProperty("--width", `${raster.columns * 0.68}rem`);
      const cells = makeCells(line, raster, seed + 1, text.length * 19);
      context.appendChild(line);
      return { cells, salt: text.length * 19 };
    });
    const wordRaster = rasterize(prediction.token);
    const word = document.createElement("div");
    word.className = "token-word";
    word.style.setProperty("--cols", wordRaster.columns);
    word.style.setProperty("--width", `${wordRaster.columns * 0.82}rem`);
    const wordCells = makeCells(word, wordRaster, 0, 0);
    root.append(context, word);
    tokenStage.appendChild(root);
    return { root, lines, wordCells, prediction };
  }

  const scenes = predictions.map(build);

  function paint(scene, view, tick) {
    scene.root.hidden = !view.visible;
    scene.root.style.opacity = String(view.opacity);
    scene.lines.forEach(({ cells, salt }) => {
      cells.forEach((cell, index) => {
        const on = cell.dataset.on === "1";
        const threshold = Number(cell.dataset.order);
        const entering = on && view.entrance < threshold;
        cell.classList.toggle("is-hidden", !on || entering);
        if (tick !== view.previousTick) cell.textContent = digitAt(index + salt, tick);
      });
    });
    scene.wordCells.forEach((cell, index) => {
      const on = cell.dataset.on === "1";
      const threshold = Number(cell.dataset.order);
      const entering = view.entrance < threshold;
      const resolved = on && view.stage !== "thinking" && (view.stage === "resolved" || view.resolve >= threshold);
      const cleared = !on && view.stage !== "thinking" && view.resolve >= threshold;
      cell.classList.toggle("is-hidden", entering || cleared);
      cell.classList.toggle("is-resolved", resolved);
      if (tick !== view.previousTick) cell.textContent = digitAt(index + (resolved ? 101 : 0), tick);
    });
  }

  let elapsed = 0;
  let index = 0;
  let cycles = 0;
  let previous = null;
  let previousTick = -1;
  let playing = true;

  const frame = (now) => {
    if (previous === null) previous = now;
    if (playing && !document.hidden) elapsed += Math.max(0, now - previous);
    previous = now;
    if (elapsed >= cycleMs) {
      elapsed %= cycleMs;
      index = (index + 1) % scenes.length;
      cycles += 1;
      previousTick = -1;
    }
    const fadingOut = !reduce && elapsed >= cycleMs - fadeMs;
    const stage = elapsed < 2000
      ? "thinking"
      : !reduce && elapsed < 2650
        ? "resolving"
        : "resolved";
    const entrance = reduce ? 1 : clamp(elapsed / fadeMs);
    const resolve = reduce ? Number(elapsed >= 2000) : clamp((elapsed - 2000) / 650);
    const opacity = reduce
      ? 1
      : fadingOut
        ? ease((cycleMs - elapsed) / fadeMs)
        : ease(elapsed / fadeMs);
    const tick = reduce || fadingOut
      ? previousTick < 0 ? 0 : previousTick
      : Math.floor((cycles * cycleMs + elapsed) / (stage === "resolving" ? 40 : 55));
    scenes.forEach((scene, sceneIndex) => {
      paint(scene, {
        entrance,
        resolve,
        stage,
        previousTick,
        visible: sceneIndex === index,
        opacity: sceneIndex === index ? opacity : 0,
      }, tick);
    });
    const shown = scenes[index].prediction;
    tokenLive.textContent = stage === "thinking"
      ? `${shown.prompt}_`
      : `${shown.prompt} ${shown.token}${shown.suffix}`;
    previousTick = tick;
    window.requestAnimationFrame(frame);
  };

  if ("IntersectionObserver" in window) {
    const observer = new IntersectionObserver((entries) => {
      playing = entries.some((entry) => entry.isIntersecting);
      previous = null;
    }, { threshold: 0.01 });
    observer.observe(tokenViz);
  }
  document.addEventListener("visibilitychange", () => {
    previous = null;
  });
  window.requestAnimationFrame(frame);
}

const nodes = document.querySelectorAll(".loop-node");
if (nodes.length) {
  let active = 2;
  window.setInterval(() => {
    nodes.forEach((node) => node.classList.remove("is-live"));
    active = (active + 1) % nodes.length;
    nodes[active].classList.add("is-live");
  }, 1400);
}

const digits = document.querySelector(".digits");
if (digits) {
  const seed = "185296307418529630741852963074";
  const columns = 7;
  const rows = 14;
  let field = "";
  for (let row = 0; row < rows; row += 1) {
    const parts = [];
    for (let col = 0; col < columns; col += 1) {
      const start = (row * 3 + col * 5) % 12;
      parts.push(seed.slice(start, start + 5));
    }
    field += parts.join("   ") + "\n";
  }
  digits.textContent = field;
}
