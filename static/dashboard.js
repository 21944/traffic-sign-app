/* Weather-Robust Traffic Sign Recognition: single-page application. */
(() => {
  const $ = (id) => document.getElementById(id);
  const SUITES = ["parity", "unseen", "invalid", "timing"];
  const NAMES = { parity: "Parity", unseen: "Unseen", invalid: "Invalid input", timing: "CPU timing" };
  const results = {};      // suite -> response from /api/dashboard/run/<suite>
  const history = [];      // recent predictions, newest first
  let current = null;      // last prediction shown
  let filter = "all", busy = false, config = null, thr = parseFloat($("threshold").value);

  Chart.defaults.color = "#7d8592";
  Chart.defaults.borderColor = "#1e232c";
  Chart.defaults.font.family = "Inter, system-ui, sans-serif";

  /* ---------- helpers ---------- */
  const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const now = () => new Date().toLocaleTimeString("en-GB");
  const pct = (p) => (p * 100).toFixed(1) + "%";
  function log(msg, kind = "info") {
    const el = document.createElement("div");
    el.innerHTML = `<span class="t">${now()}</span><span class="${kind}">${esc(msg)}</span>`;
    $("log").prepend(el);
    while ($("log").children.length > 200) $("log").lastChild.remove();
  }
  function toast(msg, kind = "ok") {
    const el = document.createElement("div");
    el.className = `toast-x ${kind}`;
    el.textContent = msg;
    $("toasts").append(el);
    setTimeout(() => el.remove(), 3000);
  }
  function setStatus(kind, text) { $("status").className = `status-pill ${kind}`; $("statusText").textContent = text; }
  setInterval(() => ($("clock").textContent = now()), 1000);
  $("clock").textContent = now();

  /* ---------- live server status ---------- */
  async function ping() {
    if (busy) return;
    const t = performance.now();
    try {
      const r = await fetch("/health", { cache: "no-store" });
      if (!r.ok) throw new Error();
      setStatus("online", `Online · ${Math.round(performance.now() - t)} ms`);
    } catch (e) {
      setStatus("offline", "Server offline");
    }
  }
  setInterval(ping, 5000);

  /* ---------- charts ---------- */
  const confChart = new Chart($("confChart"), {
    data: { labels: [], datasets: [
      { type: "bar", data: [], backgroundColor: [], borderRadius: 4, label: "Top-1 probability" },
      { type: "line", data: [], borderColor: "#ffffff", borderDash: [6, 4], borderWidth: 1.5, pointRadius: 0, label: "Threshold" },
    ] },
    options: { maintainAspectRatio: false, animation: { duration: 250 }, plugins: { legend: { display: false } },
      scales: { y: { min: 0, max: 1 }, x: { ticks: { maxRotation: 40, font: { size: 10 } } } } },
  });
  const timeChart = new Chart($("timeChart"), {
    type: "line",
    data: { labels: [], datasets: [{ data: [], borderColor: "#3b82f6", backgroundColor: "rgba(59,130,246,.12)", fill: true, tension: .3, pointRadius: 0 }] },
    options: { maintainAspectRatio: false, plugins: { legend: { display: false } },
      scales: { x: { title: { display: true, text: "run" } }, y: { beginAtZero: true } } },
  });

  /* ---------- confidence threshold ---------- */
  try { const saved = localStorage.getItem("threshold"); if (saved) $("threshold").value = saved; } catch (e) { /* storage unavailable */ }
  $("threshold").addEventListener("input", () => {
    thr = parseFloat($("threshold").value);
    try { localStorage.setItem("threshold", thr); } catch (e) { /* storage unavailable */ }
    applyThreshold();
  });
  $("threshold").addEventListener("change", () => log(`Confidence threshold set to ${thr.toFixed(2)}`));
  function applyThreshold() {
    $("thrValue").textContent = thr.toFixed(2);
    $("sThr").textContent = thr.toFixed(2);
    renderPrediction();
    renderHistory();
    render();
  }

  /* ---------- model info ---------- */
  async function loadInfo() {
    try {
      const info = await (await fetch("/api/dashboard/info")).json();
      config = info.config;
      $("sAcc").textContent = pct(config.validation_accuracy);
      $("sF1").textContent = config.validation_macro_f1.toFixed(3);
      for (const [k, v] of Object.entries(info.counts)) document.querySelectorAll(`[data-count="${k}"]`).forEach((e) => (e.textContent = v));
      log(`Model loaded: ${config.model_name}, ${config.num_classes} classes`, "ok");
      await ping();
      return true;
    } catch (e) {
      setStatus("offline", "Server offline");
      log("Could not reach the server. Is python app.py running?", "err");
      return false;
    }
  }

  /* ---------- classify ---------- */
  const drop = $("drop"), file = $("file");
  ["dragenter", "dragover"].forEach((ev) => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.add("over"); }));
  ["dragleave", "drop"].forEach((ev) => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.remove("over"); }));
  drop.addEventListener("drop", (e) => e.dataTransfer.files[0] && predict(e.dataTransfer.files[0]));
  file.addEventListener("change", () => { if (file.files[0]) predict(file.files[0]); file.value = ""; });

  async function predict(f) {
    $("predErr").hidden = true;
    const isImg = f.type.startsWith("image/");
    const url = isImg ? URL.createObjectURL(f) : null;
    if (url) { $("preview").src = url; $("preview").hidden = false; $("dropText").hidden = true; }
    drop.classList.remove("locked");
    drop.classList.add("scanning");
    const minScan = new Promise((res) => setTimeout(res, 700));   // let the scan animation be seen
    const fd = new FormData();
    fd.append("image", f, f.name);
    const t = performance.now();
    try {
      const r = await fetch("/api/predict", { method: "POST", body: fd });
      const data = await r.json();
      const roundtrip = Math.round(performance.now() - t);   // measured before the animation pause
      await minScan;
      drop.classList.remove("scanning");
      if (!r.ok) {
        $("preview").hidden = true; $("dropText").hidden = false;
        current = null; $("predOut").hidden = true; $("predEmpty").hidden = true;
        $("predErr").innerHTML = `<i class="bi bi-x-octagon"></i> ${esc(data.error)}`;
        $("predErr").hidden = false;
        log(`Rejected ${f.name}: ${data.error}`, "warn");
        return;
      }
      current = { ...data, name: f.name, url, roundtrip, time: now() };
      drop.classList.add("locked");
      history.unshift(current);
      if (history.length > 20) history.pop();
      $("sCount").textContent = history.length;
      renderPrediction();
      renderHistory();
      log(`${f.name} → ${data.class_id} ${data.label} (${pct(data.confidence)}, ${data.inference_ms} ms)`, data.confidence < thr ? "warn" : "ok");
    } catch (e) {
      drop.classList.remove("scanning");
      $("predErr").textContent = "Could not reach the server.";
      $("predErr").hidden = false;
      log("Prediction failed: server not reachable", "err");
    }
  }

  function renderPrediction() {
    $("predEmpty").hidden = !!current;
    $("predOut").hidden = !current;
    if (!current) return;
    const low = current.confidence < thr;
    $("predClass").textContent = `Class ${current.class_id}`;
    $("predLabel").textContent = current.label;
    $("decision").className = `decision ${low ? "low" : "ok"}`;
    $("decision").textContent = low ? "Uncertain" : "Confident";
    $("confBar").style.width = pct(current.confidence);
    $("confBar").className = low ? "low" : "";
    $("thrMark").style.left = `calc(${pct(thr)} - 1px)`;
    $("predConf").textContent = pct(current.confidence);
    $("predMeta").textContent = `${current.name} · model ${current.inference_ms} ms · round trip ${current.roundtrip} ms · ${current.time}`;
    $("topk").innerHTML = current.top_k.map((t) =>
      `<div><span>${t.class_id} · ${esc(t.label)}</span><span class="b"><span style="width:${pct(t.probability)}"></span></span><span class="p">${pct(t.probability)}</span></div>`).join("");
  }

  function renderHistory() {
    if (!history.length) { $("history").innerHTML = `<div class="empty-state">No predictions yet.</div>`; return; }
    $("history").innerHTML = history.map((h) => {
      const low = h.confidence < thr;
      return `<div class="h-item">${h.url ? `<img src="${h.url}" alt="">` : "<span></span>"}
        <div><div class="n">${h.class_id} · ${esc(h.label)}</div><div class="s">${esc(h.name)} · ${h.time}</div></div>
        <div class="c">${pct(h.confidence)}<br><span class="decision ${low ? "low" : "ok"}">${low ? "Uncertain" : "Confident"}</span></div></div>`;
    }).join("");
  }
  $("clearHist").addEventListener("click", () => { history.length = 0; $("sCount").textContent = 0; renderHistory(); });

  /* ---------- tests ---------- */
  function setBusy(b) {
    busy = b;
    document.querySelectorAll(".suite, #runAll").forEach((el) => (el.disabled = b));
    if (b) { setStatus("running", "Running tests…"); $("verdict").className = "verdict ms-auto RUNNING"; $("verdict").textContent = "RUNNING"; }
    else ping();
  }

  async function runSuite(name) {
    const st = document.querySelector(`[data-st="${name}"]`);
    st.className = "st run"; st.textContent = "Running…";
    const r = await fetch(`/api/dashboard/run/${name}`, { method: "POST" });
    const data = await r.json();
    if (!r.ok) throw new Error(data.error || `HTTP ${r.status}`);
    results[name] = data;
    st.className = `st ${data.failed ? "fail" : "pass"}`;
    st.textContent = `${data.passed}/${data.cases.length} passed`;
    data.cases.filter((c) => !c.passed).forEach((c) => log(`[${NAMES[name]}] ${c.name}: FAIL · ${c.detail}`, "err"));
    log(`${NAMES[name]}: ${data.passed}/${data.cases.length} passed (${data.duration_ms} ms)`, data.failed ? "err" : "ok");
  }

  async function run(names) {
    if (busy) return;
    setBusy(true);
    $("progress").style.width = "0%";
    try {
      for (let i = 0; i < names.length; i++) {
        await runSuite(names[i]);
        $("progress").style.width = `${((i + 1) / names.length) * 100}%`;
        render();
      }
      const failed = Object.values(results).reduce((s, r) => s + r.failed, 0);
      toast(failed ? `${failed} check(s) failed` : "All checks passed", failed ? "err" : "ok");
    } catch (e) {
      log(`Test run stopped: ${e.message}`, "err");
    } finally {
      setBusy(false);
      render();
    }
  }

  const allCases = () => SUITES.flatMap((s) => (results[s] ? results[s].cases.map((c) => ({ ...c, suite: s })) : []));

  function render() {
    const cases = allCases();
    const passed = cases.filter((c) => c.passed).length, failed = cases.length - passed;
    if (cases.length) { $("sPass").textContent = passed; $("sTotal").textContent = ` / ${cases.length}`; }
    const timing = results.timing?.cases[0];
    if (timing) { $("sMs").textContent = timing.median_ms.toFixed(1); $("hMs").textContent = timing.median_ms.toFixed(1); }

    const shown = cases.filter((c) => filter === "all" || c.suite === filter);
    if (shown.length) $("rows").innerHTML = shown.map(row).join("");

    const withConf = cases.filter((c) => typeof c.confidence === "number");
    confChart.data.labels = withConf.map((c) => c.name.replace(/\.(png|jpg|jpeg)$/i, ""));
    confChart.data.datasets[0].data = withConf.map((c) => c.confidence);
    confChart.data.datasets[0].backgroundColor = withConf.map((c) => (!c.passed ? "#ef4444" : c.confidence < thr ? "#f59e0b" : "#22c55e"));
    confChart.data.datasets[1].data = withConf.map(() => thr);
    confChart.update();
    if (timing && timeChart.data.datasets[0].data !== timing.times_ms) {
      timeChart.data.labels = timing.times_ms.map((_, i) => i + 1);
      timeChart.data.datasets[0].data = timing.times_ms;
      timeChart.update();
    }

    const ran = SUITES.filter((s) => results[s]);
    if (!ran.length) return;
    const verdict = failed ? "FAIL" : "PASS";
    if (!busy) { $("verdict").className = `verdict ms-auto ${verdict}`; $("verdict").textContent = verdict; }
    $("download").disabled = false;
    const above = withConf.filter((c) => c.confidence >= thr).length;
    $("report").className = "report";
    $("report").innerHTML = `
      <div class="big ${verdict}">${verdict}</div>
      <div class="hint">${passed} of ${cases.length} checks passed · ${ran.length} of 4 test groups</div>
      <table>
        ${SUITES.map((s) => `<tr><td>${NAMES[s]}</td><td>${results[s] ? `${results[s].passed}/${results[s].cases.length}` : "–"}</td></tr>`).join("")}
        ${timing ? `<tr><td>CPU time (median / p95)</td><td>${timing.median_ms} / ${timing.p95_ms} ms</td></tr>` : ""}
        ${results.parity ? `<tr><td>Largest parity difference</td><td>${Math.max(...results.parity.cases.map((c) => c.max_diff)).toExponential(1)}</td></tr>` : ""}
        <tr><td>Test images ≥ threshold ${thr.toFixed(2)}</td><td>${above} / ${withConf.length}</td></tr>
      </table>`;
  }

  function row(c) {
    const thumb = c.thumb ? `<img class="thumb" src="${c.thumb}" alt="">` : "";
    const truth = c.true_class != null ? `${c.true_class} ${esc(c.true_label)}` : c.input ? esc(c.input) : "–";
    const pred = c.predicted != null ? `${c.predicted} ${esc(c.label)}` : c.suite === "invalid" ? "Rejected" : "–";
    const conf = typeof c.confidence === "number"
      ? `<span class="bar ${c.confidence < thr ? "low" : ""}"><span style="width:${pct(c.confidence)}"></span></span><span class="mono">${c.confidence.toFixed(3)}</span>` : "–";
    const ms = c.median_ms ?? c.ms;
    return `<tr><td><span class="tag">${NAMES[c.suite]}</span></td>
      <td class="text-nowrap">${thumb}${esc(c.name)}</td><td>${truth}</td><td>${pred}</td><td class="text-nowrap">${conf}</td>
      <td class="mono">${ms != null ? Number(ms).toFixed(1) : "–"}</td><td class="detail">${esc(c.detail)}</td>
      <td><span class="res ${c.passed ? "pass" : "fail"}">${c.passed ? "PASS" : "FAIL"}</span></td></tr>`;
  }

  /* ---------- controls ---------- */
  document.querySelectorAll(".suite").forEach((b) => b.addEventListener("click", () => run([b.dataset.suite])));
  $("runAll").addEventListener("click", () => run(SUITES));
  $("filters").addEventListener("click", (e) => {
    if (!e.target.dataset.f) return;
    filter = e.target.dataset.f;
    document.querySelectorAll("#filters button").forEach((b) => b.classList.toggle("active", b === e.target));
    render();
  });
  $("clearLog").addEventListener("click", () => ($("log").innerHTML = ""));
  $("download").addEventListener("click", () => {
    const report = { generated: new Date().toISOString(), confidence_threshold: thr, model: config,
      results: Object.fromEntries(SUITES.filter((s) => results[s]).map((s) => [s, { ...results[s], cases: results[s].cases.map(({ thumb, ...c }) => c) }])) };
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([JSON.stringify(report, null, 2)], { type: "application/json" }));
    a.download = "traffic_sign_test_report.json";
    a.click();
  });

  thr = parseFloat($("threshold").value);
  applyThreshold();
  /* ---------- sidebar: highlight the section in view ---------- */
  const links = [...document.querySelectorAll("#nav a")];
  if ("IntersectionObserver" in window) {
    const spy = new IntersectionObserver((entries) => {
      entries.filter((e) => e.isIntersecting).forEach((e) =>
        links.forEach((a) => a.classList.toggle("active", a.getAttribute("href") === `#${e.target.id}`)));
    }, { rootMargin: "-30% 0px -60% 0px" });
    links.forEach((a) => { const sec = document.querySelector(a.getAttribute("href")); if (sec) spy.observe(sec); });
  }

  loadInfo().then((ok) => ok && run(SUITES));   // tests run automatically when the page opens
})();
