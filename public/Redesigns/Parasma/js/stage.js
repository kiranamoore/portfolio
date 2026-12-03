(() => {
  const page = document.body;
  const clip = page.dataset.clip;
  const canvas = document.getElementById("stage-media");
  const poster = document.querySelector(".stage-poster");
  const ui = document.querySelector(".stage-ui");
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (!clip || !canvas || !ui) return;

  const fill = document.createElement("canvas");
  fill.width = 960;
  fill.height = 240;
  const fillCtx = fill.getContext("2d");
  fillCtx.fillStyle = "#031614";
  fillCtx.fillRect(0, 0, fill.width, fill.height);
  fillCtx.fillStyle = "#5aaea4";
  fillCtx.font = "10px 'Fira Code', ui-monospace, monospace";
  const cols = 140;
  const rows = 22;
  for (let y = 0; y < rows; y += 1) {
    let line = "";
    for (let x = 0; x < cols; x += 1) line += ((x * 13 + y * 29) % 7) > 2 ? "1" : "0";
    fillCtx.fillText(line, 1, 10 + y * 10);
  }
  document.documentElement.style.setProperty("--digit-fill", `url("${fill.toDataURL()}")`);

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
