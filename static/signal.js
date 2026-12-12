// Traffic Signal Testing Dashboard: polls the Flask controller and renders the single page.
(() => {
  const $ = (id) => document.getElementById(id);
  const NEXT = { RED: "GREEN", GREEN: "YELLOW", YELLOW: "RED" };
  const COLORS = { RED: "#ff3b4e", YELLOW: "#ffc233", GREEN: "#23d18b" };
  const CIRC = 2 * Math.PI * 52;
  let since = 0, logCount = 0, last = {}, busy = false, failures = 0;

  // ---------- clock
  const tickClock = () => {
    const d = new Date();
    $("clockDate").textContent = d.toLocaleDateString(undefined, { weekday: "short", day: "2-digit", month: "short", year: "numeric" });
    $("clockTime").textContent = d.toLocaleTimeString(undefined, { hour12: false });
  };
  tickClock(); setInterval(tickClock, 1000);

  // ---------- charts
  Chart.defaults.color = "#8b93ab"; Chart.defaults.font.family = "Inter";
  const donut = new Chart($("donut"), {
    type: "doughnut",
    data: { labels: ["Passed", "Failed"], datasets: [{ data: [0, 0], backgroundColor: ["#23d18b", "#ff3b4e"], borderWidth: 0, hoverOffset: 4 }] },
    options: { cutout: "74%", plugins: { legend: { display: false } }, animation: { duration: 500 } },
  });
  const ctx = $("respChart").getContext("2d");
  const grad = ctx.createLinearGradient(0, 0, 0, 140);
  grad.addColorStop(0, "rgba(155,92,255,.45)"); grad.addColorStop(1, "rgba(79,124,255,0)");
  const resp = new Chart(ctx, {
    type: "line",
    data: { labels: [], datasets: [{ label: "Response (ms)", data: [], borderColor: "#7d6bff", backgroundColor: grad, fill: true, tension: .35, pointRadius: 2 }] },
    options: { maintainAspectRatio: false, plugins: { legend: { display: false }, title: { display: true, text: "Controller response time (ms)", font: { size: 11, weight: "600" } } },
      scales: { x: { display: false }, y: { beginAtZero: true, grid: { color: "#22283b" } } }, animation: { duration: 400 } },
  });

  // ---------- helpers
  const toast = (msg, kind = "") => {
    const t = document.createElement("div"); t.className = `toastx ${kind}`; t.textContent = msg;
    $("toasts").appendChild(t); setTimeout(() => t.remove(), 4000);
  };
  const fmtTime = (s) => new Date(s * 1000).toLocaleTimeString(undefined, { hour12: false });
  const setNum = (id, v) => { const el = $(id); if (el.textContent !== String(v)) { el.textContent = v; el.classList.remove("bump"); void el.offsetWidth; el.classList.add("bump"); } };

  async function api(path, opts = {}) {
    const r = await fetch(path, { headers: { "Content-Type": "application/json" }, ...opts });
    let body = {};
    try { body = await r.json(); } catch { /* non-JSON error page */ }
    if (!r.ok) throw new Error(body.error || `Server error (${r.status})`);
    return body;
  }
  async function command(path, payload) {
    if (busy) return; busy = true;
    try {
      const res = await api(path, { method: "POST", body: payload ? JSON.stringify(payload) : undefined });
      if (res.report) renderReport(res.report);
      if (path.endsWith("reset")) { since = 0; logCount = 0; $("log").innerHTML = ""; renderReport(null); resp.data.labels = []; resp.data.datasets[0].data = []; resp.update(); }
      await poll();
    } catch (e) { toast(e.message); } finally { busy = false; }
  }

  // ---------- render
  function render(s) {
    ["RED", "YELLOW", "GREEN"].forEach((l) => $("lamp" + l).classList.toggle("on", s.light === l));
    const name = $("signalName"); name.textContent = s.light; name.className = "signal-name " + s.light;
    $("nextLight").textContent = NEXT[s.light];
    document.querySelectorAll(".seq-step").forEach((el) => el.classList.toggle("active", el.dataset.l === s.light));

    const ring = $("ringFg"); ring.style.stroke = COLORS[s.light];
    if (s.remaining === null) { $("countdown").textContent = "--"; ring.style.strokeDashoffset = CIRC; }
    else { $("countdown").textContent = Math.ceil(s.remaining); ring.style.strokeDashoffset = CIRC * (1 - s.remaining / s.durations[s.light]); }

    const badge = $("modeBadge"); badge.textContent = s.mode.toUpperCase(); badge.className = "mode-badge ms-auto " + s.mode;
    const pill = $("statusPill");
    pill.className = "status-pill " + (s.mode === "auto" ? "running" : "online");
    $("statusText").textContent = s.mode === "auto" ? "Test running" : s.mode === "manual" ? "Manual control" : "System online";

    $("btnStart").disabled = s.mode === "auto";
    $("btnStop").disabled = s.mode === "idle";
    document.querySelectorAll(".btn-m").forEach((b) => (b.disabled = s.mode === "auto" || b.dataset.light === s.light));
    $("manualHint").textContent = s.mode === "auto" ? "(locked while the automatic test runs)" : "(available — automatic test stopped)";

    const st = s.stats;
    setNum("stCycles", st.cycles); setNum("stPassed", st.passed); setNum("stFailed", st.failed);
    setNum("stResp", st.avg_response_ms === null ? "—" : st.avg_response_ms);
    $("passRate").textContent = st.pass_rate === null ? "—" : st.pass_rate + "%";
    const v = $("verdict"); v.textContent = st.verdict; v.className = "verdict ms-auto " + st.verdict.split(" ")[0];
    if (donut.data.datasets[0].data[0] !== st.passed || donut.data.datasets[0].data[1] !== st.failed) {
      donut.data.datasets[0].data = st.total ? [st.passed, st.failed] : [0, 0]; donut.update();
    }
    $("checkList").innerHTML = ["sequence", "duration", "response"].map((k) => {
      const c = st.checks[k] || { passed: 0, failed: 0 };
      return `<div class="check"><b>${k}</b><span class="p">${c.passed} pass</span> · <span class="f">${c.failed} fail</span></div>`;
    }).join("");
    if (s.response_series.length !== resp.data.datasets[0].data.length || s.response_series.at(-1) !== resp.data.datasets[0].data.at(-1)) {
      resp.data.labels = s.response_series.map((_, i) => i + 1); resp.data.datasets[0].data = s.response_series; resp.update();
    }

    for (const e of s.events) addLog(e);
    if (s.events.length) since = s.events.at(-1).id;
    last = s;
  }

  function addLog(e) {
    const div = document.createElement("div");
    let tag = `<span class="tag SYS">SYSTEM</span>`, detail = "";
    if (e.case) {
      const c = e.case;
      div.className = "entry " + c.to;
      tag = `<span class="tag ${c.passed ? "PASS" : "FAIL"}">${c.passed ? "PASS" : "FAIL"}</span>`;
      detail = Object.entries(c.checks).map(([k, v]) => `${v.passed ? "✓" : "✗"} ${v.detail}`).join(" · ");
    } else div.className = "entry system";
    div.innerHTML = `<span class="t">${fmtTime(e.time)}</span><div><div>${e.message}</div>${detail ? `<div class="d">${detail}</div>` : ""}</div>${tag}`;
    const log = $("log"); log.prepend(div);
    while (log.children.length > 200) log.lastChild.remove();
    logCount += 1; $("logCount").textContent = `${logCount} events`;
  }

  function renderReport(r) {
    const body = $("reportBody");
    if (!r) { body.className = "empty"; body.innerHTML = "Stop a test to generate the final report."; return; }
    body.className = "";
    const icon = r.verdict === "PASS" ? "bi-patch-check-fill" : r.verdict === "FAIL" ? "bi-exclamation-octagon-fill" : "bi-dash-circle";
    const cls = r.verdict === "NO TESTS" ? "NO" : r.verdict;
    const checks = Object.entries(r.checks).map(([k, c]) => `<div>${k} <b>${c.passed}/${c.passed + c.failed}</b></div>`).join("");
    const fails = r.failures.length ? `<div class="rep-fail"><b>Failed cases:</b><br>${r.failures.map((f) => `#${f.id} ${f.source} ${f.from} → ${f.to}: ${Object.values(f.checks).filter((c) => !c.passed).map((c) => c.detail).join("; ")}`).join("<br>")}</div>` : "";
    body.innerHTML = `
      <div class="rep-verdict ${cls}"><i class="bi ${icon}"></i><div><b>${r.verdict === "NO TESTS" ? "No transitions tested" : "Overall result: " + r.verdict}</b>
        <span>${r.total} transitions · ${r.passed} passed · ${r.failed} failed</span></div></div>
      <div class="rep-grid">
        <div>Test cycles <b>${r.cycles}</b></div><div>Pass rate <b>${r.pass_rate ?? "—"}${r.pass_rate === null ? "" : "%"}</b></div>
        <div>Avg response <b>${r.avg_response_ms ?? "—"}${r.avg_response_ms === null ? "" : " ms"}</b></div><div>Generated <b>${new Date().toLocaleTimeString(undefined, { hour12: false })}</b></div>
        ${checks}
      </div>${fails}`;
  }

  // ---------- polling
  async function poll() {
    try {
      render(await api(`/api/signal/state?since=${since}`));
      if (failures) toast("Connection restored.", "info");
      failures = 0;
    } catch (e) {
      failures += 1;
      $("statusPill").className = "status-pill offline"; $("statusText").textContent = "Server offline";
      if (failures === 1) toast("Cannot reach the Flask server: " + e.message);
    }
  }
  setInterval(() => { if (!busy) poll(); }, 250);
  poll();

  // ---------- controls
  $("btnStart").onclick = () => command("/api/signal/start");
  $("btnStop").onclick = () => command("/api/signal/stop");
  $("btnReset").onclick = () => command("/api/signal/reset");
  document.querySelectorAll(".btn-m").forEach((b) => (b.onclick = () => command("/api/signal/manual", { light: b.dataset.light })));
})();
