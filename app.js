(function () {
  "use strict";
  const STORE_KEY = "area-balance-stats-v1";
  const canvas = document.getElementById("stage");
  const ctx = canvas.getContext("2d");
  const statusEl = document.getElementById("status");
  const resultBox = document.getElementById("result-box");
  const btnLock = document.getElementById("btn-lock");
  const btnNext = document.getElementById("btn-next");
  const btnMode = document.getElementById("btn-mode");
  const modePill = document.getElementById("mode-pill");
  const GRADES = [["S", 95], ["A", 85], ["B", 70], ["C", 55], ["D", 40], ["F", 0]];
  const gradeOf = (s) => (GRADES.find((g) => s >= g[1]) || ["F"])[0];

  let mode = "daily", roundNum = 1, poly = [], lineX = 300, trueX = 300, revealed = false, dragging = false, lastResult = null;

  function seededRand(seed) {
    let s = (seed >>> 0) || 1;
    return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
  }
  function loadStats() {
    try { return JSON.parse(localStorage.getItem(STORE_KEY)) || { played: 0, total: 0, best: 0, streak: 0 }; }
    catch (_) { return { played: 0, total: 0, best: 0, streak: 0 }; }
  }
  function saveStats(st) {
    try { localStorage.setItem(STORE_KEY, JSON.stringify(st)); } catch (_) {}
    document.getElementById("st-played").textContent = String(st.played);
    document.getElementById("st-best").textContent = st.played ? String(st.best) : "-";
    document.getElementById("st-avg").textContent = st.played ? String(Math.round(st.total / st.played)) : "-";
    document.getElementById("st-streak").textContent = String(st.streak);
  }

  function polyArea(pts) {
    let a = 0;
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i], q = pts[(i + 1) % pts.length];
      a += p[0] * q[1] - q[0] * p[1];
    }
    return Math.abs(a) * 0.5;
  }
  function clipLeft(pts, xCut) {
    const out = [];
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i], b = pts[(i + 1) % pts.length];
      const aIn = a[0] <= xCut, bIn = b[0] <= xCut;
      if (aIn) out.push(a);
      if (aIn !== bIn) {
        const t = (xCut - a[0]) / (b[0] - a[0]);
        out.push([xCut, a[1] + t * (b[1] - a[1])]);
      }
    }
    return out;
  }

  function makeShape() {
    const day = Math.floor(Date.now() / 86400000);
    const rand = seededRand(mode === "daily" ? day * 3571 + 41 : (Date.now() ^ (roundNum * 6311)));
    const pts = [];
    const n = 7 + Math.floor(rand() * 4);
    const cx = 300, cy = 170;
    for (let i = 0; i < n; i++) {
      const ang = (i / n) * Math.PI * 2;
      const rx = 120 + rand() * 145;
      const ry = 65 + rand() * 75;
      const skew = Math.cos(ang) > 0 ? 1.15 : 0.78;
      pts.push([Math.max(36, Math.min(564, cx + Math.cos(ang) * rx * skew)), Math.max(32, Math.min(308, cy + Math.sin(ang) * ry))]);
    }
    const total = polyArea(pts);
    let lo = 36, hi = 564;
    for (let it = 0; it < 30; it++) {
      const mid = (lo + hi) / 2;
      if (polyArea(clipLeft(pts, mid)) < total * 0.5) lo = mid; else hi = mid;
    }
    poly = pts; trueX = (lo + hi) / 2; lineX = 300;
    revealed = false;
    resultBox.classList.add("hidden");
    btnLock.classList.remove("hidden"); btnNext.classList.add("hidden");
    statusEl.textContent = "Drag left/right until the left and right shaded areas match 50 / 50.";
    draw();
  }

  function draw() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = "#fbf8f1"; ctx.fillRect(0, 0, canvas.width, canvas.height);

    ctx.save();
    ctx.beginPath();
    poly.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
    ctx.closePath();
    ctx.clip();

    // Left tint
    ctx.fillStyle = "rgba(2,132,199,0.52)";
    ctx.fillRect(0, 0, lineX, canvas.height);
    // Right tint
    ctx.fillStyle = "rgba(217,119,6,0.45)";
    ctx.fillRect(lineX, 0, canvas.width - lineX, canvas.height);
    ctx.restore();

    ctx.strokeStyle = "#1e293b"; ctx.lineWidth = 2.5;
    ctx.beginPath();
    poly.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
    ctx.closePath(); ctx.stroke();

    if (revealed) {
      ctx.strokeStyle = "#15803d"; ctx.lineWidth = 4; ctx.setLineDash([7, 5]);
      ctx.beginPath(); ctx.moveTo(trueX, 16); ctx.lineTo(trueX, canvas.height - 16); ctx.stroke(); ctx.setLineDash([]);
    }

    ctx.strokeStyle = "#1e293b"; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(lineX, 14); ctx.lineTo(lineX, canvas.height - 14); ctx.stroke();
    ctx.fillStyle = "#1e293b";
    ctx.beginPath(); ctx.arc(lineX, 22, 8, 0, Math.PI * 2); ctx.arc(lineX, canvas.height - 22, 8, 0, Math.PI * 2); ctx.fill();
  }

  function updateX(e) {
    const rect = canvas.getBoundingClientRect();
    lineX = Math.max(20, Math.min(canvas.width - 20, ((e.clientX - rect.left) / rect.width) * canvas.width));
    draw();
  }
  canvas.addEventListener("pointerdown", (e) => { if (revealed) return; dragging = true; canvas.setPointerCapture(e.pointerId); updateX(e); });
  canvas.addEventListener("pointermove", (e) => { if (dragging && !revealed) updateX(e); });
  canvas.addEventListener("pointerup", () => { dragging = false; });
  canvas.addEventListener("keydown", (e) => {
    if (revealed) return;
    if (e.key === "ArrowLeft") { lineX = Math.max(20, lineX - (e.shiftKey ? 16 : 3)); e.preventDefault(); draw(); }
    if (e.key === "ArrowRight") { lineX = Math.min(canvas.width - 20, lineX + (e.shiftKey ? 16 : 3)); e.preventDefault(); draw(); }
  });

  btnLock.addEventListener("click", () => {
    if (revealed) return;
    revealed = true; roundNum += 1;
    const total = polyArea(poly);
    const leftPct = (polyArea(clipLeft(poly, lineX)) / total) * 100;
    const diff = Math.abs(leftPct - 50);
    const score = Math.round(100 * Math.exp(-0.5 * (diff / 4.5) ** 2));
    const grade = gradeOf(score);
    lastResult = { score, grade, leftPct: leftPct.toFixed(1) };
    draw();
    btnLock.classList.add("hidden"); btnNext.classList.remove("hidden");
    resultBox.innerHTML = `Score <strong>${score}/100 (${grade})</strong><br>Split: ${leftPct.toFixed(1)}% / ${(100 - leftPct).toFixed(1)}% &middot; Green dashed line = true 50/50`;
    resultBox.classList.remove("hidden");
    statusEl.textContent = diff <= 1.5 ? "Dead-center equilibrium!" : "Notice how wider lobes outweigh tall narrow spikes.";
    const st = loadStats();
    st.played += 1; st.total += score; st.best = Math.max(st.best, score); st.streak = score >= 70 ? st.streak + 1 : 0;
    saveStats(st);
  });
  btnNext.addEventListener("click", makeShape);
  btnMode.addEventListener("click", () => {
    mode = mode === "daily" ? "unlimited" : "daily";
    modePill.textContent = mode === "daily" ? "Daily" : "Unlimited";
    btnMode.textContent = mode === "daily" ? "Unlimited" : "Daily";
    makeShape();
  });
  document.getElementById("btn-share").addEventListener("click", () => {
    const txt = lastResult
      ? `Area Balance — ${lastResult.score}/100 (${lastResult.grade}) · ${lastResult.leftPct}/${(100 - Number(lastResult.leftPct)).toFixed(1)}\nhttps://rabsum.github.io/area-balance/`
      : `Area Balance — 50/50 shape balancing game\nhttps://rabsum.github.io/area-balance/`;
    navigator.clipboard?.writeText(txt).then(() => { statusEl.textContent = "Result copied to clipboard!"; }, () => {});
  });

  saveStats(loadStats());
  makeShape();
})();
