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
  const btnFlip = document.getElementById("btn-flip");
  const modePill = document.getElementById("mode-pill");
  const ratioLabelEl = document.getElementById("ratio-label");
  const chipLEl = document.getElementById("chip-l");
  const chipREl = document.getElementById("chip-r");
  const GRADES = [["S", 95], ["A", 85], ["B", 70], ["C", 55], ["D", 40], ["F", 0]];
  const gradeOf = (s) => (GRADES.find((g) => s >= g[1]) || ["F"])[0];

  const PHI_INV = 2 / (1 + Math.sqrt(5)); // ~0.618034; 1 - PHI_INV ~0.381966
  const RATIOS = {
    half: { label: "50 / 50", revLabel: "50 / 50", left: 0.5, rev: false },
    third: { label: "1 : 2", revLabel: "2 : 1", left: 1 / 3, rev: true },
    quarter: { label: "1 : 3", revLabel: "3 : 1", left: 0.25, rev: true },
    "two-fifths": { label: "2 : 3", revLabel: "3 : 2", left: 0.4, rev: true },
    golden: { label: "Golden (1:φ)", revLabel: "Golden (φ:1)", left: 1 - PHI_INV, rev: true },
    fifth: { label: "1 : 4", revLabel: "4 : 1", left: 0.2, rev: true },
  };
  const MIX_POOL = [
    { key: "fifth", flip: false }, { key: "fifth", flip: true },
    { key: "quarter", flip: false }, { key: "quarter", flip: true },
    { key: "third", flip: false }, { key: "third", flip: true },
    { key: "golden", flip: false }, { key: "golden", flip: true },
    { key: "two-fifths", flip: false }, { key: "two-fifths", flip: true },
    { key: "half", flip: false },
  ];

  const DIFFS = {
    normal: { label: "Normal", sigma: 4.5 },
    hard: { label: "Hard", sigma: 3.0 },
    extreme: { label: "Extreme", sigma: 2.0 },
  };
  let mode = "daily", ratioMode = "half", difficulty = "normal", flipped = false;
  let activeLeftFrac = 0.5, activeLabel = "50 / 50";
  let roundNum = 1, poly = [], lineX = 300, trueX = 300, revealed = false, dragging = false, lastResult = null;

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

  function solveCutX(pts, targetLeftFrac) {
    const total = polyArea(pts);
    let lo = Math.min(...pts.map((p) => p[0]));
    let hi = Math.max(...pts.map((p) => p[0]));
    for (let it = 0; it < 34; it++) {
      const mid = (lo + hi) / 2;
      if (polyArea(clipLeft(pts, mid)) < total * targetLeftFrac) lo = mid; else hi = mid;
    }
    return (lo + hi) / 2;
  }

  function resolveTarget(rand) {
    if (ratioMode === "mix") {
      const pick = MIX_POOL[Math.floor(rand() * MIX_POOL.length)];
      const spec = RATIOS[pick.key];
      activeLeftFrac = pick.flip ? 1 - spec.left : spec.left;
      activeLabel = pick.flip ? spec.revLabel : spec.label;
      btnFlip.disabled = true;
    } else {
      const spec = RATIOS[ratioMode];
      const useFlip = spec.rev && flipped;
      activeLeftFrac = useFlip ? 1 - spec.left : spec.left;
      activeLabel = useFlip ? spec.revLabel : spec.label;
      btnFlip.disabled = !spec.rev;
    }
    const lp = Math.round(activeLeftFrac * 100);
    ratioLabelEl.textContent = activeLabel;
    chipLEl.textContent = `Left ${lp}%`;
    chipREl.textContent = `Right ${100 - lp}%`;
  }

  function makeShape() {
    const day = Math.floor(Date.now() / 86400000);
    const seedSalt = ratioMode.split("").reduce((a, c) => a + c.charCodeAt(0), 0) + (flipped ? 97 : 0);
    const rand = seededRand(mode === "daily" ? day * 3571 + 41 + seedSalt : (Date.now() ^ (roundNum * 6311 + seedSalt)));
    const pts = [];
    const n = difficulty === "normal" ? 7 + Math.floor(rand() * 4) : 9 + Math.floor(rand() * 5);
    const cx = 300, cy = 170;
    for (let i = 0; i < n; i++) {
      const ang = (i / n) * Math.PI * 2;
      let rx = 120 + rand() * 145;
      let ry = 65 + rand() * 75;
      if (difficulty === "hard" && i % 2 === 1) { rx *= 0.62; ry *= 0.68; }
      if (difficulty === "extreme" && i % 2 === 1) { rx *= 0.36; ry *= 0.42; }
      const skew = Math.cos(ang) > 0 ? (difficulty === "extreme" ? 1.32 : 1.15) : (difficulty === "extreme" ? 0.68 : 0.78);
      pts.push([Math.max(36, Math.min(564, cx + Math.cos(ang) * rx * skew)), Math.max(32, Math.min(308, cy + Math.sin(ang) * ry))]);
    }
    resolveTarget(rand);
    poly = pts;
    const minX = Math.min(...pts.map((p) => p[0]));
    const maxX = Math.max(...pts.map((p) => p[0]));
    trueX = solveCutX(pts, activeLeftFrac);
    lineX = (minX + maxX) / 2;
    revealed = false;
    resultBox.classList.add("hidden");
    btnLock.classList.remove("hidden"); btnNext.classList.add("hidden");
    const lp = (activeLeftFrac * 100).toFixed(1).replace(/\.0$/, "");
    const rp = ((1 - activeLeftFrac) * 100).toFixed(1).replace(/\.0$/, "");
    statusEl.textContent = `Slide the line for a ${activeLabel} split (${lp}% blue / ${rp}% amber).`;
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

    // Left/Right tint (Extreme hides split color tint until reveal!)
    if (difficulty === "extreme" && !revealed) {
      ctx.fillStyle = "rgba(30,41,59,0.22)";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    } else {
      ctx.fillStyle = "rgba(2,132,199,0.52)";
      ctx.fillRect(0, 0, lineX, canvas.height);
      ctx.fillStyle = "rgba(217,119,6,0.45)";
      ctx.fillRect(lineX, 0, canvas.width - lineX, canvas.height);
    }
    ctx.restore();

    ctx.strokeStyle = "#1e293b"; ctx.lineWidth = 2.5;
    ctx.beginPath();
    poly.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
    ctx.closePath(); ctx.stroke();

    if (revealed) {
      ctx.strokeStyle = "#15803d"; ctx.lineWidth = 4; ctx.setLineDash([7, 5]);
      ctx.beginPath(); ctx.moveTo(trueX, 24); ctx.lineTo(trueX, canvas.height - 16); ctx.stroke(); ctx.setLineDash([]);
      ctx.fillStyle = "#15803d"; ctx.font = "bold 12px Consolas, monospace"; ctx.textAlign = "center";
      ctx.fillText(`TRUE ${Math.round(activeLeftFrac * 100)}/${100 - Math.round(activeLeftFrac * 100)}`, Math.max(52, Math.min(canvas.width - 52, trueX)), 16);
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
    const targetPct = activeLeftFrac * 100;
    const diff = Math.abs(leftPct - targetPct);
    const sigma = DIFFS[difficulty].sigma;
    const score = Math.round(100 * Math.exp(-0.5 * (diff / sigma) ** 2));
    const grade = gradeOf(score);
    lastResult = { score, grade, label: `${activeLabel} · ${DIFFS[difficulty].label}`, leftPct: leftPct.toFixed(1), targetPct: targetPct.toFixed(1), diff: diff.toFixed(1) };
    draw();
    btnLock.classList.add("hidden"); btnNext.classList.remove("hidden");
    resultBox.innerHTML = `Score <strong>${score}/100 (${grade})</strong><br>Yours: ${leftPct.toFixed(1)}% / ${(100 - leftPct).toFixed(1)}% &middot; Target (${activeLabel}): ${targetPct.toFixed(1)}% / ${(100 - targetPct).toFixed(1)}% (off by ${diff.toFixed(1)}%)`;
    resultBox.classList.remove("hidden");
    statusEl.textContent = diff <= 1.5 ? "Pinpoint balance!" : "Notice how wider lobes carry far more mass than narrow spikes.";
    const st = loadStats();
    st.played += 1; st.total += score; st.best = Math.max(st.best, score); st.streak = score >= 70 ? st.streak + 1 : 0;
    saveStats(st);
  });
  document.querySelectorAll(".diff-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      difficulty = btn.dataset.diff;
      document.querySelectorAll(".diff-btn").forEach((b) => {
        const active = b === btn;
        b.classList.toggle("active", active);
        b.setAttribute("aria-pressed", String(active));
      });
      makeShape();
    });
  });
  document.querySelectorAll(".ratio-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      ratioMode = btn.dataset.ratio;
      flipped = false;
      document.querySelectorAll(".ratio-btn").forEach((b) => {
        const active = b === btn;
        b.classList.toggle("active", active);
        b.setAttribute("aria-pressed", String(active));
      });
      makeShape();
    });
  });
  btnFlip.addEventListener("click", () => {
    if (ratioMode === "half" || ratioMode === "mix") return;
    flipped = !flipped;
    if (!revealed) {
      resolveTarget(() => 0);
      trueX = solveCutX(poly, activeLeftFrac);
      const lp = (activeLeftFrac * 100).toFixed(1).replace(/\.0$/, "");
      const rp = ((1 - activeLeftFrac) * 100).toFixed(1).replace(/\.0$/, "");
      statusEl.textContent = `Flipped! Slide for a ${activeLabel} split (${lp}% blue / ${rp}% amber).`;
      draw();
    } else {
      makeShape();
    }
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
      ? `Area Balance (${lastResult.label}) — ${lastResult.score}/100 (${lastResult.grade}) · ${lastResult.leftPct}/${(100 - Number(lastResult.leftPct)).toFixed(1)} (target ${lastResult.targetPct}%)\nhttps://rabsum.github.io/area-balance/`
      : `Area Balance — Visual area proportion game (50/50, 1:2, 1:3, 2:3, Golden, 1:4, Mix)\nhttps://rabsum.github.io/area-balance/`;
    navigator.clipboard?.writeText(txt).then(() => { statusEl.textContent = "Result copied to clipboard!"; }, () => {});
  });

  saveStats(loadStats());
  makeShape();
})();
