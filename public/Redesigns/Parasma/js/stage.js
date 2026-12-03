(() => {
  const page = document.body;
  const clip = page.dataset.clip;
  const canvas = document.getElementById("stage-media");
  const poster = document.querySelector(".stage-poster");
  const ui = document.querySelector(".stage-ui");
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (!clip || !canvas || !ui) return;

  const words = [...document.querySelectorAll(".stage-word")];
  const glyphStamp = (ch) => {
    const size = 72;
    const stamp = document.createElement("canvas");
    stamp.width = size;
    stamp.height = size;
    const stampCtx = stamp.getContext("2d");
    stampCtx.fillStyle = "#7eddd2";
    stampCtx.font = "64px 'Fira Code', ui-monospace, monospace";
    stampCtx.textAlign = "center";
    stampCtx.textBaseline = "middle";
    stampCtx.fillText(ch, size / 2, size / 2 + 2);
    const pixels = stampCtx.getImageData(0, 0, size, size).data;
    let minX = size;
    let minY = size;
    let maxX = 0;
    let maxY = 0;
    for (let y = 0; y < size; y += 1) {
      for (let x = 0; x < size; x += 1) {
        if (pixels[(y * size + x) * 4 + 3] > 16) {
          if (x < minX) minX = x;
          if (y < minY) minY = y;
          if (x > maxX) maxX = x;
          if (y > maxY) maxY = y;
        }
      }
    }
    const cropW = Math.max(1, maxX - minX + 1);
    const cropH = Math.max(1, maxY - minY + 1);
    const cropped = document.createElement("canvas");
    cropped.width = cropW;
    cropped.height = cropH;
    cropped.getContext("2d").drawImage(stamp, minX, minY, cropW, cropH, 0, 0, cropW, cropH);
    return cropped;
  };
  let zeroStamp = null;
  let oneStamp = null;
  const ensureStamps = () => {
    if (zeroStamp && oneStamp) return;
    zeroStamp = glyphStamp("0");
    oneStamp = glyphStamp("1");
  };
  const digitField = (width, height) => {
    ensureStamps();
    const field = document.createElement("canvas");
    field.width = Math.max(2, width);
    field.height = Math.max(2, height);
    const fieldCtx = field.getContext("2d");
    fieldCtx.fillStyle = "#031816";
    fieldCtx.fillRect(0, 0, field.width, field.height);
    const cell = 18;
    const cols = Math.ceil(field.width / cell) + 1;
    const rows = Math.ceil(field.height / cell) + 1;
    for (let y = 0; y < rows; y += 1) {
      for (let x = 0; x < cols; x += 1) {
        fieldCtx.drawImage((x + y) % 2 ? oneStamp : zeroStamp, x * cell, y * cell, cell + 1, cell + 1);
      }
    }
    return field.toDataURL();
  };
  const fitWord = (word) => {
    const ink = () => {
      const range = document.createRange();
      range.selectNodeContents(word);
      return range.getBoundingClientRect();
    };
    const margin = 28;
    const limit = Math.max(160, window.innerWidth - margin * 2);
    word.style.bottom = "0px";
    word.style.paddingTop = "0px";
    word.style.paddingBottom = "0px";
    let lo = 24;
    let hi = window.innerWidth * 0.2;
    let best = lo;
    for (let i = 0; i < 14; i += 1) {
      const mid = (lo + hi) / 2;
      word.style.fontSize = `${mid}px`;
      const box = ink();
      if (box.width <= limit && box.left >= margin && box.right <= window.innerWidth - margin) {
        best = mid;
        lo = mid;
      } else {
        hi = mid;
      }
    }
    word.style.fontSize = `${best}px`;
    const box = ink();
    const el = word.getBoundingClientRect();
    word.style.paddingTop = `${Math.max(0, Math.ceil(el.top - box.top))}px`;
    word.style.paddingBottom = `${Math.max(0, Math.ceil(box.bottom - el.bottom))}px`;
    const placed = ink();
    if (placed.bottom > window.innerHeight - 6) {
      word.style.bottom = `${Math.ceil(placed.bottom - (window.innerHeight - 6))}px`;
    }
  };
  const paintWords = () => {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    words.forEach((word) => {
      fitWord(word);
      const rect = word.getBoundingClientRect();
      word.style.backgroundImage = `url("${digitField(Math.ceil(rect.width * dpr), Math.ceil(rect.height * dpr))}")`;
      word.style.backgroundSize = "100% 100%";
      word.style.backgroundRepeat = "no-repeat";
      word.style.backgroundPosition = "center";
    });
  };
  paintWords();
  if (document.fonts && document.fonts.ready) {
    document.fonts.ready.then(() => {
      zeroStamp = null;
      oneStamp = null;
      paintWords();
    });
  }
  window.addEventListener("resize", paintWords);

  const ctx = canvas.getContext("2d");
  const paint = (source) => {
    const rect = canvas.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    const width = Math.max(1, Math.round(rect.width * dpr));
    const height = Math.max(1, Math.round(rect.height * dpr));
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    const sourceWidth = source.displayWidth || source.videoWidth || source.naturalWidth || source.width;
    const sourceHeight = source.displayHeight || source.videoHeight || source.naturalHeight || source.height;
    const scale = Math.max(width / sourceWidth, height / sourceHeight);
    const drawnWidth = sourceWidth * scale;
    const drawnHeight = sourceHeight * scale;
    ctx.clearRect(0, 0, width, height);
    ctx.drawImage(source, (width - drawnWidth) / 2, (height - drawnHeight) / 2, drawnWidth, drawnHeight);
  };

  const wires = document.querySelector(".stage-wires");
  const drawWires = () => {
    if (!wires) return;
    const bounds = ui.getBoundingClientRect();
    wires.setAttribute("viewBox", `0 0 ${bounds.width} ${bounds.height}`);
    wires.setAttribute("width", bounds.width);
    wires.setAttribute("height", bounds.height);
    wires.replaceChildren();
    document.querySelectorAll(".pin").forEach((pin) => {
      const card = document.getElementById(pin.dataset.for);
      if (!card) return;
      const pinBox = pin.getBoundingClientRect();
      const cardBox = card.getBoundingClientRect();
      const x1 = pinBox.left + pinBox.width / 2 - bounds.left;
      const y1 = pinBox.top + pinBox.height / 2 - bounds.top;
      const x2 = x1 < cardBox.left + cardBox.width / 2 ? cardBox.left - bounds.left : cardBox.right - bounds.left;
      const y2 = cardBox.top + cardBox.height / 2 - bounds.top;
      const line = document.createElementNS("http://www.w3.org/2000/svg", "line");
      line.setAttribute("x1", x1);
      line.setAttribute("y1", y1);
      line.setAttribute("x2", x2);
      line.setAttribute("y2", y2);
      wires.appendChild(line);
    });
  };
  drawWires();
  window.addEventListener("resize", drawWires);

  let decoder = null;
  let frameCount = 0;
  let midpoint = 0;
  let leaving = false;
  let stopPlayback = null;

  const takeFrame = (result) => {
    const frame = result.image;
    return createImageBitmap(frame).then((bitmap) => {
      frame.close();
      return bitmap;
    });
  };

  let decodeGate = Promise.resolve();

  const decodeFrame = (index) => {
    const run = decodeGate.then(() => decoder.decode({ frameIndex: index }).then(takeFrame));
    decodeGate = run.then(
      () => {},
      () => {}
    );
    return run;
  };

  const playRange = (from, to, onFrame) =>
    new Promise((resolve) => {
      let stopped = false;
      stopPlayback = () => {
        stopped = true;
      };
      const total = Math.max(1, to - from + 1);
      let index = from;
      let shown = 0;
      const showNext = (bitmap) => {
        if (stopped) {
          bitmap.close();
          resolve(false);
          return;
        }
        paint(bitmap);
        bitmap.close();
        shown += 1;
        if (onFrame) onFrame(shown, total);
        if (shown >= total) {
          resolve(true);
          return;
        }
        index += 1;
        const next = decodeFrame(index);
        window.setTimeout(() => {
          if (stopped) {
            resolve(false);
            return;
          }
          next.then(showNext, () => resolve(false));
        }, 33);
      };
      decodeFrame(index).then(showNext, () => resolve(false));
    });

  const leave = (href) => {
    if (leaving) return;
    leaving = true;
    if (stopPlayback) stopPlayback();
    const go = () => {
      window.location.href = href;
    };
    if (reduce || !decoder) {
      page.classList.add("is-leaving");
      window.setTimeout(go, reduce ? 0 : 640);
      return;
    }
    ui.style.transition = "none";
    playRange(midpoint, frameCount - 1, (shown, total) => {
      ui.style.opacity = String(Math.max(0, 1 - shown / total));
    }).then(go, go);
  };

  document.addEventListener("click", (event) => {
    const link = event.target.closest("a[href]");
    if (!link || link.target === "_blank") return;
    const href = link.getAttribute("href");
    if (!href || href.startsWith("#") || href.startsWith("mailto:")) return;
    const url = new URL(link.href, window.location.href);
    if (url.origin !== window.location.origin) return;
    if (url.pathname === window.location.pathname && url.search === window.location.search) return;
    event.preventDefault();
    leave(url.href);
  });

  const showStill = async () => {
    const result = await decoder.decode({ frameIndex: midpoint });
    const bitmap = await takeFrame(result);
    paint(bitmap);
    bitmap.close();
  };

  if (!("ImageDecoder" in window)) {
    page.classList.add("is-still");
    return;
  }

  const frameTotal = Number(page.dataset.frames) || 0;
  const startFrame = Number(page.dataset.start) || 0;
  frameCount = frameTotal;
  midpoint = frameTotal ? Math.round((frameTotal - 1) / 2) : 0;

  fetch(clip)
    .then((response) => {
      if (!response.ok) throw new Error("clip");
      return response.arrayBuffer();
    })
    .then(async (buffer) => {
      decoder = new ImageDecoder({ data: buffer, type: "image/webp" });
      const ready = decoder.tracks.ready.then(() => {
        const count = decoder.tracks.selectedTrack.frameCount;
        if (!count || frameTotal) return;
        frameCount = count;
        midpoint = Math.round((count - 1) / 2);
      });
      if (!frameTotal) await ready;
      if (leaving) return;
      if (poster) poster.hidden = true;
      if (reduce) {
        if (!frameTotal) await ready;
        await showStill();
        return;
      }
      const finished = await playRange(Math.min(startFrame, midpoint), midpoint);
      if (!finished || leaving) return;
    })
    .catch(() => {
      decoder = null;
      page.classList.add("is-still");
    });
})();
