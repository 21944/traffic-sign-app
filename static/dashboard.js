/* Testing Dashboard for Weather-Robust Traffic Sign Recognition. */
(() => {
  const $ = (id) => document.getElementById(id);
  const SUITES = ["parity", "unseen", "invalid", "timing"];
  const NAMES = { parity: "Parity", unseen: "Unseen signs", invalid: "Invalid input", timing: "CPU timing" };
  const results = {};          // suite -> response from /api/dashboard/run/<suite>
  let filter = "all", busy = false, config = null;

  Chart.defaults.color = "#8b93ab";
  Chart.defaults.borderColor = "#262c40";
  Chart.defaults.font.family = "Inter, system-ui, sans-serif";

  /* ---------- helpers ---------- */
  const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const now = () => new Date().toLocaleTimeString("en-GB");
  function log(msg, kind = "info") {
    const el = document.createElement("div");
    el.innerHTML = `<span class="t">${now()}</span><span class="${kind}">${esc(msg)}</span>`;
    $("log").prepend(el);
  }
  function toast(msg, kind = "ok") {
    const el = document.createElement("div");
    el.className = `toast-x ${kind}`;
    el.textContent = msg;
    $("toasts").append(el);
    setTimeout(() => el.remove(), 3500);
  }
  function setStatus(kind, text) { $("status").className = `status-pill ${kind}`; $("statusText").textContent = text; }
  setInterval(() => ($("clock").textContent = now()), 1000);
  $("clock").textContent = now();

  /* ---------- charts ---------- */
  const pfChart = new Chart($("pfChart"), {
    type: "doughnut",
    data: { labels: ["Passed", "Failed"], datasets: [{ data: [0, 0], backgroundColor: ["#23d18b", "#ff4d5e"], borderWidth: 0 }] },
    options: { maintainAspectRatio: false, cutout: "68%", plugins: { legend: { position: "bottom" } } },
  });
  const confChart = new Chart($("confChart"), {
    type: "bar",
    data: { labels: [], datasets: [{ data: [], backgroundColor: [], borderRadius: 6 }] },
    options: { maintainAspectRatio: false, plugins: { legend: { display: false } },
      scales: { y: { min: 0, max: 1, title: { display: true, text: "top-1 probability" } }, x: { ticks: { maxRotation: 45, font: { size: 10 } } } } },
  });
  const timeChart = new Chart($("timeChart"), {
    type: "line",
    data: { labels: [], datasets: [{ data: [], borderColor: "#4f7cff", backgroundColor: "rgba(79,124,255,.15)", fill: true, tension: .3, pointRadius: 0 }] },
    options: { maintainAspectRatio: false, plugins: { legend: { display: false } },
      scales: { x: { title: { display: true, text: "run" } }, y: { beginAtZero: true, title: { display: true, text: "ms" } } } },
  });
  const topkChart = new Chart($("topkChart"), {
    type: "bar",
    data: { labels: [], datasets: [{ data: [], backgroundColor: "#9b5cff", borderRadius: 5 }] },
    options: { indexAxis: "y", maintainAspectRatio: false, plugins: { legend: { display: false } },
      scales: { x: { min: 0, max: 1 }, y: { ticks: { font: { size: 10 } } } } },
  });

  /* ---------- model info ---------- */
  async function loadInfo() {
    try {
      const r = await fetch("/api/dashboard/info");
      const info = await r.json();
      config = info.config;
      $("sAcc").textContent = (config.validation_accuracy * 100).toFixed(1) + "%";
      $("sF1").textContent = config.validation_macro_f1.toFixed(3);
      for (const [k, v] of Object.entries(info.counts)) document.querySelectorAll(`[data-count="${k}"]`).forEach((e) => (e.textContent = v));
      setStatus("online", "Model loaded");
      log(`Model ready: ${config.model_name}, ${config.num_classes} classes, ${config.image_size}×${config.image_size} px input`, "ok");
    } catch (e) {
      setStatus("offline", "Server offline");
      log("Could not reach the Flask server. Is python app.py running?", "err");
    }
  }

  /* ---------- single prediction ---------- */
  const drop = $("drop"), file = $("file");
  ["dragenter", "dragover"].forEach((ev) => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.add("over"); }));
  ["dragleave", "drop"].forEach((ev) => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.remove("over"); }));
  drop.addEventListener("drop", (e) => e.dataTransfer.files[0] && predict(e.dataTransfer.files[0]));
  file.addEventListener("change", () => file.files[0] && predict(file.files[0]));

  async function predict(f) {
    $("predErr").hidden = true;
    $("predOut").hidden = true;
    const isImg = f.type.startsWith("image/");
    $("preview").hidden = !isImg;
    $("dropText").hidden = isImg;
    if (isImg) $("preview").src = URL.createObjectURL(f);
    const fd = new FormData();
    fd.append("image", f, f.name);
    log(`Uploading ${f.name} (${(f.size / 1024).toFixed(1)} KB)`);
    try {
      const r = await fetch("/api/predict", { method: "POST", body: fd });
      const data = await r.json();
      if (!r.ok) {
        $("predErr").innerHTML = `<i class="bi bi-x-octagon"></i> ${esc(data.error)}`;
        $("predErr").hidden = false;
        $("preview").hidden = true; $("dropText").hidden = false;
        log(`Rejected ${f.name}: ${data.error}`, "warn");
        toast("Invalid input handled with a message", "err");
        return;
      }
      $("predClass").textContent = `Class ${data.class_id}`;
      $("predLabel").textContent = data.label;
      $("predConf").textContent = `Confidence ${(data.confidence * 100).toFixed(1)}%`;
      $("predMs").textContent = `${data.inference_ms} ms on CPU`;
      $("predLow").hidden = !data.low_confidence;
      topkChart.data.labels = data.top_k.map((t) => `${t.class_id} ${t.label}`.slice(0, 34));
      topkChart.data.datasets[0].data = data.top_k.map((t) => t.probability);
      topkChart.update();
      $("predOut").hidden = false;
      log(`${f.name} → ${data.class_id} ${data.label} (${data.confidence.toFixed(3)}, ${data.inference_ms} ms)`, data.low_confidence ? "warn" : "ok");
    } catch (e) {
      $("predErr").textContent = "Could not reach the server.";
      $("predErr").hidden = false;
      log("Prediction request failed: server not reachable", "err");
    }
  }

  /* ---------- test suites ---------- */
  function setBusy(b) {
    busy = b;
    document.querySelectorAll(".suite, #runAll, #reset").forEach((el) => (el.disabled = b));
    setStatus(b ? "running" : "online", b ? "Running tests…" : "Model loaded");
    if (b) { $("verdict").className = "verdict ms-auto RUNNING"; $("verdict").textContent = "RUNNING"; }
  }

  async function runSuite(name) {
    const st = document.querySelector(`[data-st="${name}"]`);
    st.className = "st run"; st.textContent = "RUNNING";
    log(`Running ${NAMES[name]} tests…`);
    const r = await fetch(`/api/dashboard/run/${name}`, { method: "POST" });
    const data = await r.json();
    if (!r.ok) throw new Error(data.error || `HTTP ${r.status}`);
    results[name] = data;
    st.className = `st ${data.failed ? "fail" : "pass"}`;
    st.textContent = `${data.passed}/${data.cases.length} PASS`;
    data.cases.forEach((c) => log(`[${NAMES[name]}] ${c.name}: ${c.passed ? "PASS" : "FAIL"} · ${c.detail}`, c.passed ? "ok" : "err"));
    log(`${NAMES[name]}: ${data.passed} passed, ${data.failed} failed in ${data.duration_ms} ms`, data.failed ? "err" : "ok");
    return data;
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
      toast(failed ? `${failed} test(s) failed` : "All tests passed", failed ? "err" : "ok");
    } catch (e) {
      log(`Test run stopped: ${e.message}`, "err");
      toast(e.message, "err");
    } finally {
      setBusy(false);
      render();
    }
  }

  function allCases() {
    return SUITES.flatMap((s) => (results[s] ? results[s].cases.map((c) => ({ ...c, suite: s })) : []));
  }

  function render() {
    const cases = allCases();
    const passed = cases.filter((c) => c.passed).length, failed = cases.length - passed;
    $("sRun").textContent = cases.length; $("sPass").textContent = passed; $("sFail").textContent = failed;
    const timing = results.timing?.cases[0];
    if (timing) $("sMs").textContent = timing.median_ms.toFixed(1);

    // table
    const shown = cases.filter((c) => filter === "all" || c.suite === filter);
    $("rows").innerHTML = shown.length ? shown.map(row).join("") :
      `<tr class="empty"><td colspan="8">No tests run yet. Click <b>Run all tests</b> or one of the suites.</td></tr>`;

    // charts
    pfChart.data.datasets[0].data = [passed, failed]; pfChart.update();
    const withConf = cases.filter((c) => typeof c.confidence === "number");
    const lowT = config?.low_confidence_threshold ?? 0.7;
    confChart.data.labels = withConf.map((c) => c.name.replace(/\.(png|jpg|jpeg)$/i, ""));
    confChart.data.datasets[0].data = withConf.map((c) => c.confidence);
    confChart.data.datasets[0].backgroundColor = withConf.map((c) => (!c.passed ? "#ff4d5e" : c.confidence < lowT ? "#ffc233" : "#4f7cff"));
    confChart.update();
    if (timing) {
      timeChart.data.labels = timing.times_ms.map((_, i) => i + 1);
      timeChart.data.datasets[0].data = timing.times_ms;
      timeChart.update();
    }

    // verdict + report
    const ran = SUITES.filter((s) => results[s]);
    if (!ran.length) { $("verdict").className = "verdict ms-auto"; $("verdict").textContent = "NOT RUN"; $("report").className = "report muted"; $("report").textContent = "Run the tests to produce the report."; $("download").disabled = true; return; }
    const verdict = failed ? "FAIL" : "PASS";
    if (!busy) { $("verdict").className = `verdict ms-auto ${verdict}`; $("verdict").textContent = verdict; }
    $("download").disabled = false;
    $("report").className = "report";
    $("report").innerHTML = `
      <div class="big ${verdict}">${verdict}</div>
      <div class="text-secondary small">${passed} of ${cases.length} checks passed · ${ran.length} of 4 suites run · ${now()}</div>
      <table>
        ${SUITES.map((s) => `<tr><td>${NAMES[s]}</td><td>${results[s] ? `${results[s].passed}/${results[s].cases.length} ${results[s].failed ? "✗" : "✓"}` : "not run"}</td></tr>`).join("")}
        ${timing ? `<tr><td>CPU time, one prediction</td><td>median ${timing.median_ms} ms · p95 ${timing.p95_ms} ms</td></tr>` : ""}
        ${results.parity ? `<tr><td>Largest parity difference</td><td>${Math.max(...results.parity.cases.map((c) => c.max_diff)).toExponential(1)}</td></tr>` : ""}
        ${config ? `<tr><td>Validation accuracy / macro F1</td><td>${(config.validation_accuracy * 100).toFixed(1)}% / ${config.validation_macro_f1.toFixed(3)}</td></tr>` : ""}
      </table>`;
  }

  function row(c) {
    const lowT = config?.low_confidence_threshold ?? 0.7;
    const thumb = c.thumb ? `<img class="thumb" src="${c.thumb}" alt="">` : `<i class="bi bi-file-earmark-x me-2 text-secondary"></i>`;
    const truth = c.true_class != null ? `${c.true_class} ${esc(c.true_label)}` : c.input ? esc(c.input) : "–";
    const pred = c.predicted != null ? `${c.predicted} ${esc(c.label)}` : c.suite === "invalid" ? "Rejected" : "–";
    const conf = typeof c.confidence === "number"
      ? `<span class="bar ${c.confidence < lowT ? "low" : ""}"><span style="width:${(c.confidence * 100).toFixed(0)}%"></span></span><span class="mono">${c.confidence.toFixed(3)}</span>` : "–";
    const ms = c.median_ms ?? c.ms;
    return `<tr><td><span class="tag">${NAMES[c.suite]}</span></td>
      <td class="text-nowrap">${thumb}${esc(c.name)}</td><td>${truth}</td><td>${pred}</td><td class="text-nowrap">${conf}</td>
      <td class="mono">${ms != null ? Number(ms).toFixed(1) : "–"}</td><td class="detail">${esc(c.detail)}</td>
      <td><span class="res ${c.passed ? "pass" : "fail"}">${c.passed ? "PASS" : "FAIL"}</span></td></tr>`;
  }

  /* ---------- controls ---------- */
  document.querySelectorAll(".suite").forEach((b) => b.addEventListener("click", () => run([b.dataset.suite])));
  $("runAll").addEventListener("click", () => run(SUITES));
  $("reset").addEventListener("click", () => {
    SUITES.forEach((s) => { delete results[s]; const st = document.querySelector(`[data-st="${s}"]`); st.className = "st"; st.textContent = ""; });
    $("progress").style.width = "0%"; $("sMs").textContent = "–";
    timeChart.data.labels = []; timeChart.data.datasets[0].data = []; timeChart.update();
    render(); log("Results reset", "warn");
  });
  $("filters").addEventListener("click", (e) => {
    if (!e.target.dataset.f) return;
    filter = e.target.dataset.f;
    document.querySelectorAll("#filters button").forEach((b) => b.classList.toggle("active", b === e.target));
    render();
  });
  $("clearLog").addEventListener("click", () => ($("log").innerHTML = ""));
  $("download").addEventListener("click", () => {
    const report = { generated: new Date().toISOString(), model: config, results: Object.fromEntries(SUITES.filter((s) => results[s]).map((s) => [s, { ...results[s], cases: results[s].cases.map(({ thumb, ...c }) => c) }])) };
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([JSON.stringify(report, null, 2)], { type: "application/json" }));
    a.download = "traffic_sign_test_report.json";
    a.click();
  });

  loadInfo();
})();
