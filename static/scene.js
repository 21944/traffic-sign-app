/* Animated hero scene: a road sign under changing weather, with a scanning box.
   An illustration only; it does not run the model. */
(() => {
  const canvas = document.getElementById("scene");
  if (!canvas) return;
  const ctx = canvas.getContext("2d");
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const CONDITIONS = [
    { name: "Clear", icon: "bi-sun" },
    { name: "Rain", icon: "bi-cloud-rain-heavy" },
    { name: "Fog", icon: "bi-cloud-fog2" },
    { name: "Snow", icon: "bi-snow" },
    { name: "Night", icon: "bi-moon-stars" },
  ];
  const SIGNS = ["Stop", "Speed limit (30km/h)", "Yield", "Priority road", "No entry"];
  const LOGO = [["stop", "STOP"], ["speed", "30"], ["yield", ""], ["priority", ""], ["noentry", ""]];   // same order as SIGNS

  /* the 3D logo in the header flips to the sign shown in the scene */
  const logoFlip = document.getElementById("logoFlip"), logoSign = document.getElementById("logoSign");
  function setLogo(i, animate) {
    if (!logoFlip || !logoSign) return;
    const apply = () => { logoSign.dataset.sign = LOGO[i][0]; logoSign.querySelector("span").textContent = LOGO[i][1]; logoFlip.classList.remove("flip"); };
    if (!animate) return apply();
    logoFlip.classList.add("flip");
    setTimeout(apply, 250);
  }
  const PERIOD = 4200;   // ms per weather condition

  /* ---------- draw each sign once on its own small canvas ---------- */
  function makeSign(name) {
    const S = 220, c = document.createElement("canvas");
    c.width = c.height = S;
    const g = c.getContext("2d"), m = S / 2;
    const poly = (pts) => { g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath(); };
    const ngon = (n, r, rot) => poly([...Array(n)].map((_, i) => [m + r * Math.cos(rot + (i * 2 * Math.PI) / n), m + r * Math.sin(rot + (i * 2 * Math.PI) / n)]));
    const text = (t, size, color) => { g.fillStyle = color; g.font = `800 ${size}px Inter, Arial, sans-serif`; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(t, m, m + 4); };
    if (name === "Stop") {
      ngon(8, 104, Math.PI / 8); g.fillStyle = "#fff"; g.fill();
      ngon(8, 94, Math.PI / 8); g.fillStyle = "#d81f3a"; g.fill();
      text("STOP", 54, "#fff");
    } else if (name === "Speed limit (30km/h)") {
      g.beginPath(); g.arc(m, m, 104, 0, 7); g.fillStyle = "#d81f3a"; g.fill();
      g.beginPath(); g.arc(m, m, 80, 0, 7); g.fillStyle = "#fff"; g.fill();
      text("30", 84, "#111");
    } else if (name === "Yield") {
      poly([[m - 104, m - 72], [m + 104, m - 72], [m, m + 108]]); g.fillStyle = "#d81f3a"; g.fill();
      poly([[m - 70, m - 52], [m + 70, m - 52], [m, m + 68]]); g.fillStyle = "#fff"; g.fill();
    } else if (name === "Priority road") {
      ngon(4, 106, 0); g.fillStyle = "#fff"; g.fill();
      ngon(4, 92, 0); g.fillStyle = "#222"; g.fill();
      ngon(4, 86, 0); g.fillStyle = "#fff"; g.fill();
      ngon(4, 62, 0); g.fillStyle = "#f5b400"; g.fill();
    } else {
      g.beginPath(); g.arc(m, m, 104, 0, 7); g.fillStyle = "#fff"; g.fill();
      g.beginPath(); g.arc(m, m, 96, 0, 7); g.fillStyle = "#d81f3a"; g.fill();
      g.fillStyle = "#fff"; g.fillRect(m - 66, m - 16, 132, 32);
    }
    // darker copy, used as the sign's metal edge
    const edge = document.createElement("canvas");
    edge.width = edge.height = S;
    const e = edge.getContext("2d");
    e.drawImage(c, 0, 0);
    e.globalCompositeOperation = "source-atop";
    e.fillStyle = "#3a4254";
    e.fillRect(0, 0, S, S);
    return { face: c, edge };
  }
  const signs = SIGNS.map(makeSign);

  /* ---------- particles ---------- */
  let W = 0, H = 0, dpr = 1;
  const drops = [], flakes = [], stars = [];
  function resize() {
    const r = canvas.getBoundingClientRect();
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = r.width; H = r.height;
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    drops.length = flakes.length = stars.length = 0;
    for (let i = 0; i < 140; i++) drops.push({ x: Math.random() * W, y: Math.random() * H, l: 10 + Math.random() * 14, v: 520 + Math.random() * 380 });
    for (let i = 0; i < 90; i++) flakes.push({ x: Math.random() * W, y: Math.random() * H, r: 1 + Math.random() * 2.2, v: 25 + Math.random() * 40, p: Math.random() * 6 });
    for (let i = 0; i < 60; i++) stars.push({ x: Math.random() * W, y: Math.random() * H * 0.6, r: Math.random() * 1.3, p: Math.random() * 6 });
  }
  window.addEventListener("resize", resize);
  resize();

  /* ---------- scene ---------- */
  const SKY = {
    Clear: ["#1c2f5e", "#3c4f86", "#7a6a9e"],
    Rain: ["#151c2b", "#232c40", "#323c52"],
    Fog: ["#2a3142", "#3b4356", "#4d5568"],
    Snow: ["#26324a", "#3a4763", "#58658a"],
    Night: ["#04060d", "#0a1020", "#141b30"],
  };
  const lerp = (a, b, t) => a + (b - a) * t;
  let last = performance.now(), shownIndex = -1;

  function frame(now) {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    const idx = Math.floor(now / PERIOD) % CONDITIONS.length;
    const cond = CONDITIONS[idx].name;
    const phase = (now % PERIOD) / PERIOD;
    const signIdx = Math.floor(now / PERIOD) % signs.length;
    if (idx !== shownIndex) {
      shownIndex = idx;
      document.getElementById("sceneCond").textContent = cond;
      document.getElementById("sceneSign").textContent = SIGNS[signIdx];
      document.getElementById("sceneIcon").className = `bi ${CONDITIONS[idx].icon}`;
      setLogo(signIdx, !reduced);
    }

    // sky and ground
    const sky = SKY[cond], grd = ctx.createLinearGradient(0, 0, 0, H);
    grd.addColorStop(0, sky[0]); grd.addColorStop(0.65, sky[1]); grd.addColorStop(1, sky[2]);
    ctx.fillStyle = grd; ctx.fillRect(0, 0, W, H);
    if (cond === "Night") stars.forEach((s) => { ctx.globalAlpha = 0.4 + 0.4 * Math.sin(now / 600 + s.p); ctx.fillStyle = "#fff"; ctx.fillRect(s.x, s.y, s.r, s.r); });
    ctx.globalAlpha = 1;
    if (cond === "Clear") { const sun = ctx.createRadialGradient(W * 0.82, H * 0.25, 0, W * 0.82, H * 0.25, 90); sun.addColorStop(0, "rgba(255,214,150,.55)"); sun.addColorStop(1, "rgba(255,214,150,0)"); ctx.fillStyle = sun; ctx.fillRect(0, 0, W, H); }
    ctx.fillStyle = cond === "Snow" ? "#c9d2e4" : "#10141f";
    ctx.beginPath(); ctx.moveTo(0, H); ctx.lineTo(W * 0.42, H * 0.72); ctx.lineTo(W * 0.58, H * 0.72); ctx.lineTo(W, H); ctx.fill();
    ctx.strokeStyle = cond === "Snow" ? "rgba(120,130,150,.6)" : "rgba(245,184,61,.6)"; ctx.setLineDash([14, 14]); ctx.lineDashOffset = -now / 20; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(W * 0.5, H * 0.72); ctx.lineTo(W * 0.5, H); ctx.stroke(); ctx.setLineDash([]);

    // the sign, turning slightly in 3D
    const size = Math.min(H * 0.46, W * 0.28), cx = W * 0.5, cy = H * 0.45;
    const ang = Math.sin(now / 1300) * 0.55, sx = Math.cos(ang), side = Math.sin(ang);
    ctx.fillStyle = "#4a5266"; ctx.fillRect(cx - 3, cy, 6, H * 0.4);
    if (cond === "Night") { const beam = ctx.createRadialGradient(cx, cy, 0, cx, cy, size * 1.1); beam.addColorStop(0, "rgba(255,240,200,.35)"); beam.addColorStop(1, "rgba(255,240,200,0)"); ctx.fillStyle = beam; ctx.fillRect(0, 0, W, H); }
    const sg = signs[signIdx];
    ctx.save(); ctx.translate(cx, cy);
    for (let i = 6; i > 0; i--) { ctx.save(); ctx.translate(-side * i * 1.1, 0); ctx.scale(sx, 1); ctx.drawImage(sg.edge, -size / 2, -size / 2, size, size); ctx.restore(); }
    ctx.scale(sx, 1);
    if (cond === "Night") ctx.filter = "brightness(0.75)";
    if (cond === "Fog") ctx.filter = "blur(1.5px) saturate(0.7)";
    ctx.drawImage(sg.face, -size / 2, -size / 2, size, size);
    ctx.filter = "none";
    const shine = ctx.createLinearGradient(-size / 2, -size / 2, size / 2, size / 2);
    shine.addColorStop(0, `rgba(255,255,255,${0.12 + 0.12 * side})`); shine.addColorStop(0.5, "rgba(255,255,255,0)");
    ctx.globalCompositeOperation = "source-atop"; ctx.restore();
    ctx.save(); ctx.translate(cx, cy); ctx.scale(sx, 1); ctx.globalAlpha = 0.6; ctx.fillStyle = shine; ctx.beginPath(); ctx.arc(0, 0, size * 0.42, 0, 7); ctx.fill(); ctx.restore();

    // weather on top
    if (cond === "Rain") {
      ctx.strokeStyle = "rgba(170,190,255,.45)"; ctx.lineWidth = 1.2; ctx.beginPath();
      drops.forEach((d) => { d.y += d.v * dt; d.x -= d.v * dt * 0.18; if (d.y > H) { d.y = -d.l; d.x = Math.random() * W * 1.2; } ctx.moveTo(d.x, d.y); ctx.lineTo(d.x - d.l * 0.18, d.y + d.l); });
      ctx.stroke();
    } else if (cond === "Snow") {
      ctx.fillStyle = "rgba(255,255,255,.85)";
      flakes.forEach((f) => { f.y += f.v * dt; f.x += Math.sin(now / 900 + f.p) * 0.4; if (f.y > H) { f.y = -4; f.x = Math.random() * W; } ctx.beginPath(); ctx.arc(f.x, f.y, f.r, 0, 7); ctx.fill(); });
    } else if (cond === "Fog") {
      for (let i = 0; i < 4; i++) {
        const fx = ((now / (40 + i * 15) + i * 220) % (W + 400)) - 200, fy = H * (0.25 + i * 0.17);
        const fog = ctx.createRadialGradient(fx, fy, 0, fx, fy, 200); fog.addColorStop(0, "rgba(210,215,225,.28)"); fog.addColorStop(1, "rgba(210,215,225,0)");
        ctx.fillStyle = fog; ctx.fillRect(0, 0, W, H);
      }
      ctx.fillStyle = "rgba(200,205,215,.12)"; ctx.fillRect(0, 0, W, H);
    }

    // scanning box around the sign
    const box = size * 0.56, pad = lerp(14, 4, Math.min(1, phase * 3));
    const bx = cx - box - pad, by = cy - box - pad, bw = (box + pad) * 2, bh = (box + pad) * 2, k = 18;
    ctx.strokeStyle = "#60a5fa"; ctx.lineWidth = 2;
    ctx.beginPath();
    [[bx, by, 1, 1], [bx + bw, by, -1, 1], [bx, by + bh, 1, -1], [bx + bw, by + bh, -1, -1]].forEach(([x, y, a, b]) => { ctx.moveTo(x + a * k, y); ctx.lineTo(x, y); ctx.lineTo(x, y + b * k); });
    ctx.stroke();
    if (phase < 0.55) {
      const ly = by + bh * ((Math.sin(now / 260) + 1) / 2);
      const lg = ctx.createLinearGradient(bx, 0, bx + bw, 0); lg.addColorStop(0, "rgba(127,151,255,0)"); lg.addColorStop(0.5, "rgba(160,180,255,.95)"); lg.addColorStop(1, "rgba(127,151,255,0)");
      ctx.fillStyle = lg; ctx.fillRect(bx, ly, bw, 2);
    } else {
      ctx.font = "600 11px Inter, Arial, sans-serif"; ctx.textBaseline = "bottom";
      const label = SIGNS[signIdx], tw = ctx.measureText(label).width + 12;
      const ty = by - 18 >= 2 ? by - 18 : by + 2;
      ctx.fillStyle = "rgba(59,130,246,.92)"; ctx.fillRect(bx, ty, tw, 18);
      ctx.fillStyle = "#fff"; ctx.fillText(label, bx + 6, ty + 14);
    }
    if (!reduced) requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);

  /* ---------- 3D tilt on the uploaded image ---------- */
  const drop = document.getElementById("drop"), img = document.getElementById("preview");
  if (drop && img && !reduced) {
    drop.addEventListener("mousemove", (e) => {
      const r = drop.getBoundingClientRect();
      const x = (e.clientX - r.left) / r.width - 0.5, y = (e.clientY - r.top) / r.height - 0.5;
      img.style.transform = `rotateY(${x * 18}deg) rotateX(${-y * 18}deg) scale(1.04)`;
    });
    drop.addEventListener("mouseleave", () => (img.style.transform = ""));
  }
})();
