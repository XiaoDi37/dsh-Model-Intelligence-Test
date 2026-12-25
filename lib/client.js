(() => {
  // client-metrics.js
  var finite = (value) => typeof value === "number" && Number.isFinite(value);
  function stableIdentity(value) {
    if (value == null) return "legacy-unrecorded";
    if (typeof value !== "object") return String(value);
    if (Array.isArray(value)) return "[" + value.map(stableIdentity).join(",") + "]";
    return "{" + Object.keys(value).sort().map((key) => JSON.stringify(key) + ":" + stableIdentity(value[key])).join(",") + "}";
  }
  function validVisual(stat) {
    return !!stat && finite(stat.score) && stat.score >= 0 && stat.score <= 100 && stat.scored > 0 && !!stat.referenceSignature && !!stat.scorerSignature;
  }
  function metricValue(stat, metric) {
    if (!stat) return null;
    if (metric === "visual") return validVisual(stat) ? stat.score : null;
    if (metric === "rate") return finite(stat.ok) && finite(stat.count) && stat.count > 0 ? 100 * stat.ok / stat.count : null;
    if (metric === "seconds") return stat.ok > 0 && finite(stat.ms) ? stat.ms / 1e3 : null;
    return finite(stat[metric]) ? stat[metric] : null;
  }
  function buildTrend(runs, { metric = "auto", model = "", limit = 30, failureMode = "all" } = {}) {
    const data = runs.slice().sort((a, b) => b.at - a.at).slice(0, Math.max(1, Math.min(200, Number(limit) || 30))).reverse();
    const visible = (stat) => (!model || stat.id === model) && (failureMode === "hide" ? stat.ok > 0 : failureMode === "only" ? stat.ok < stat.count : true);
    const allowed = (run) => (run.stats || []).filter(visible);
    const effectiveMetric = metric === "auto" ? data.some((run) => (run.visualStats || []).some((s) => allowed(run).some((a) => a.id === s.id) && validVisual(s))) ? "visual" : "rate" : metric;
    const series = /* @__PURE__ */ new Map();
    data.forEach((run, index) => {
      const available = allowed(run);
      const stats = effectiveMetric === "visual" ? (run.visualStats || []).filter((s) => available.some((a) => a.id === s.id)) : available;
      for (const stat of stats) {
        const original = available.find((s) => s.id === stat.id) || stat;
        const identity = stableIdentity(stat.identity ?? original.identity);
        const reference = effectiveMetric === "visual" ? stat.referenceSignature || "missing-reference" : "";
        const scorer = effectiveMetric === "visual" ? stat.scorerSignature || "missing-scorer" : "";
        const signature = run.signature || "legacy-run:" + run.id;
        const key = JSON.stringify([run.task || "", signature, stat.id, identity, reference, scorer]);
        if (!series.has(key)) series.set(key, { key, model: stat.id, label: stat.label || original.label || stat.id, task: run.task, signature, identity, reference, scorer, points: data.map(() => null) });
        series.get(key).points[index] = { value: metricValue(stat, effectiveMetric), at: run.at, run: run.id, scored: stat.scored || 0, count: stat.count || 0, stale: stat.stale || 0 };
      }
    });
    const result = [...series.values()].map((entry) => {
      const points = entry.points.filter((point) => point && point.value != null);
      const latest = points.at(-1), previous = points.at(-2);
      return { ...entry, valid: points.length, latest: latest || null, previous: previous || null, delta: latest && previous ? latest.value - previous.value : null, mean: points.length ? points.reduce((sum, point) => sum + point.value, 0) / points.length : null, scored: points.reduce((sum, point) => sum + point.scored, 0) };
    });
    return { data, metric: effectiveMetric, series: result, hasValues: result.some((s) => s.valid > 0), visibleModelCount: new Set(result.map((s) => s.model)).size };
  }
  function galleryRevision(history, busy = [], job = null) {
    return JSON.stringify([history.map((run) => [run.id, run.at, run.visualRevision ?? null, run.visualStats || []]), [...busy].sort(), job ? [!!job.busy, job.total, job.done, job.failed] : null]);
  }
  function visualCandidates(items, busy = []) {
    const pending = new Set(busy);
    return items.filter((item) => !item.error && !!item.raw && /<svg\b[\s\S]*?<\/svg\s*>/i.test(item.raw) && !pending.has(item.id) && !item.visualBusy && !(item.visualReview && !item.visualReview.stale && finite(item.visualReview.score))).slice(0, 48);
  }

  // client.jsx
  var pkg = "@dsh-local/view-659b965b-3848-4591-a162-46eadb8286da";
  window.__ModuleLoader__.load({ id: pkg, factory(require2) {
    const React = require2("react"), { useState: state, useEffect, useRef } = React;
    const tabs = { home: "\u76D1\u6D4B\u603B\u89C8", gallery: "SVG \u4F5C\u54C1\u5899", scorer: "\u89C6\u89C9\u81EA\u52A8\u8BC4\u5206", models: "\u4F9B\u5E94\u5546\u4E0E\u6A21\u578B", questions: "\u63D0\u793A\u8BCD\u9898\u5E93", tasks: "\u6D4B\u8BD5\u4EFB\u52A1", history: "\u6267\u884C\u5386\u53F2" }, rules = { exact: "\u5B8C\u5168\u4E00\u81F4", contains: "\u5305\u542B\u7B54\u6848", all: "\u5305\u542B\u5168\u90E8\u5173\u952E\u8BCD\uFF08\u6BCF\u884C\u4E00\u4E2A\uFF09", fold: "\u5FFD\u7565\u5927\u5C0F\u5199\u4E00\u81F4" }, names = { models: "\u6A21\u578B", questions: "\u9898\u76EE", tasks: "\u4EFB\u52A1" };
    const fmt = (x, s = "") => x == null ? "\u2014" : Number(x.toFixed(1)).toLocaleString() + s, date = (t) => new Date(t).toLocaleString("zh-CN", { hour12: false }), label = (m) => m.name + " / " + m.model + (m.effort ? " \xB7 " + m.effort : "");
    const css = `.mm659{--line:var(--dsw-alias-border-l1);--muted:var(--dsw-alias-label-secondary);--brand:var(--dsw-alias-brand-primary);--card:var(--dsw-alias-bg-layer-1);--soft:color-mix(in srgb,var(--brand) 9%,transparent);height:100%;min-height:0;flex:1;min-width:0;overflow:auto;background:var(--dsw-alias-bg-base);color:var(--dsw-alias-label-primary);font-size:14px;line-height:1.6;font-variant-numeric:tabular-nums;container-type:inline-size}.mm659 *{box-sizing:border-box}.mm659 article{max-width:1250px;margin:auto;padding:28px 4% 80px;display:grid;gap:18px;grid-template-columns:minmax(0,1fr)}.mm659 :is(h1,h2,h3,p,pre){margin:0}.mm659 h1{font-size:23px;font-weight:650;letter-spacing:.02em}.mm659 h2{font-size:16px;font-weight:600}.mm659 :is(small,p,th){color:var(--muted);font-size:13px}.mm659 .row,.mm659 nav{display:flex;align-items:center;flex-wrap:wrap;gap:10px}.mm659 .spread{justify-content:space-between}.mm659 .fill{flex:1;min-width:155px;overflow-wrap:anywhere}.mm659 :is(button,input,select,textarea){border:1px solid var(--dsw-alias-border-l2);background:var(--card);color:inherit;font:inherit;border-radius:8px;padding:6px 11px;max-width:100%;min-width:0}.mm659 button{cursor:pointer;white-space:nowrap}.mm659 button:hover,.mm659 button.on{background:var(--soft);color:var(--brand);border-color:var(--brand)}.mm659 button:disabled{opacity:.5;cursor:default}.mm659 button.primary{background:var(--soft);color:var(--brand);border-color:var(--brand)}.mm659 nav{border-bottom:1px solid var(--line);gap:4px}.mm659 nav button{border-radius:0;border:none;border-bottom:2px solid transparent;background:none;padding:10px 13px;color:var(--muted)}.mm659 .box{background:var(--card);border:1px solid var(--line);border-radius:14px;padding:18px;overflow-wrap:anywhere;min-width:0}.mm659 .grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,190px),1fr));gap:12px}.mm659 .kpi{font-size:26px;font-weight:600;line-height:1.35;margin-top:6px}.mm659 .stack{display:grid;gap:12px;grid-template-columns:minmax(0,1fr)}.mm659 label{display:grid;gap:5px;font-size:13px}.mm659 label.row{display:flex;cursor:pointer}.mm659 input[type=checkbox]{accent-color:var(--brand);width:16px;height:16px}.mm659 textarea{resize:vertical;min-height:88px}.mm659 .pill{background:var(--soft);color:var(--brand);padding:3px 9px;border-radius:12px;font-size:12px}.mm659 .bad{color:var(--dsw-alias-state-error-primary)}.mm659 .good{color:var(--dsw-alias-state-success-primary)}.mm659 .scroll{overflow:auto}.mm659 table{border-collapse:collapse;width:100%;white-space:nowrap;text-align:left}.mm659 :is(td,th){padding:11px 12px;border-bottom:1px solid var(--line);font-weight:400}.mm659 td:first-child{font-weight:600}.mm659 .empty{text-align:center;padding:36px 16px;color:var(--muted);background:var(--soft);border-radius:12px}.mm659 pre{white-space:pre-wrap;overflow-wrap:anywhere;font:inherit;user-select:text}.mm659 .strip{display:grid;grid-auto-flow:column;grid-auto-columns:minmax(min(300px,85%),1fr);gap:12px;overflow:auto;align-items:start}.mm659 .notice{padding:10px 14px;background:var(--soft);border-radius:9px}.mm659 .dot{display:inline-block;height:9px;width:9px;border-radius:50%;margin-right:5px}.mm659 .clip{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}.mm659 .stack>label>input{width:100%}@container(max-width:650px){.mm659 article{padding:16px 12px 50px}.mm659 .box{padding:12px}.mm659 nav button{padding:7px;font-size:13px}.mm659 .metrics{grid-template-columns:repeat(2,minmax(0,1fr))}}`;
    async function api(input) {
      const res = await fetch("/model-monitor-659b", { method: "POST", headers: { "Content-Type": "application/json", "X-Model-Monitor": "1" }, body: JSON.stringify(input) });
      const data = await res.json();
      if (!res.ok) throw Error(data.error || "\u8BF7\u5728\u5BBF\u4E3B\u6240\u6709\u8005\u9875\u9762\u6253\u5F00");
      return data;
    }
    function Icon({ size = 20 }) {
      return /* @__PURE__ */ React.createElement("svg", { "aria-hidden": "true", width: size, height: size, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: "1.8", strokeLinecap: "round", strokeLinejoin: "round" }, /* @__PURE__ */ React.createElement("rect", { x: "2", y: "3", width: "20", height: "18", rx: "4" }), /* @__PURE__ */ React.createElement("path", { d: "M5 13h3l3-6 3 10 2-5h3" }));
    }
    const efforts = { "": "\u4F9B\u5E94\u5546\u9ED8\u8BA4\uFF08\u4E0D\u53D1\u9001\uFF09", none: "\u5173\u95ED \xB7 none", minimal: "\u6700\u5C0F \xB7 minimal", low: "\u4F4E \xB7 low", medium: "\u4E2D \xB7 medium", high: "\u9AD8 \xB7 high", xhigh: "\u6781\u9AD8 \xB7 xhigh" };
    const failureModeKey = pkg + ":failure-mode", failureModes = { hide: "\u9690\u85CF\u5931\u8D25", all: "\u663E\u793A\u5168\u90E8", only: "\u53EA\u770B\u5931\u8D25" };
    function readFailureMode() {
      try {
        const value = window.localStorage.getItem(failureModeKey);
        return Object.hasOwn(failureModes, value) ? value : "hide";
      } catch {
        return "hide";
      }
    }
    const visibleStats = (stats, mode) => stats.filter((s) => mode === "hide" ? s.ok > 0 : mode === "only" ? s.ok < s.count : true);
    function FailureFilter({ value, onChange }) {
      return /* @__PURE__ */ React.createElement("div", { className: "row" }, /* @__PURE__ */ React.createElement("label", null, "\u5931\u8D25\u8BB0\u5F55\u663E\u793A ", /* @__PURE__ */ React.createElement("select", { value, onChange: (e) => onChange(e.target.value) }, Object.entries(failureModes).map(([id, name]) => /* @__PURE__ */ React.createElement("option", { value: id, key: id }, name)))), /* @__PURE__ */ React.createElement("small", null, "\u603B\u89C8\u3001\u4F5C\u54C1\u5899\u548C\u5386\u53F2\u5171\u7528\u6B64\u504F\u597D\uFF1B\u4EC5\u9690\u85CF\uFF0C\u4E0D\u4F1A\u5220\u9664\u8BB0\u5F55\u6216\u5F71\u54CD\u8BA1\u5212\u6267\u884C\u3001\u81EA\u52A8\u5206\u53CA\u771F\u5B9E\u6210\u529F\u7387\u3002"));
    }
    function DeleteFailedRun({ id, at, onDelete, disabled = false, artwork = false }) {
      const [confirm, setConfirm] = state(false), [pending, wait] = state(false), [error, say] = state(""), lock = useRef(false);
      async function remove() {
        if (lock.current || disabled) return;
        lock.current = true;
        wait(true);
        say("");
        try {
          await onDelete({ op: "deleteFailedRun", id });
        } catch (e) {
          say(e.message || "\u5220\u9664\u5931\u8D25\uFF0C\u8BF7\u91CD\u8BD5\u3002");
        } finally {
          lock.current = false;
          wait(false);
        }
      }
      return /* @__PURE__ */ React.createElement("section", { className: "stack", "aria-label": "\u5220\u9664\u5168\u5931\u8D25\u8F6E\u6B21" }, !confirm ? /* @__PURE__ */ React.createElement("button", { type: "button", disabled: disabled || pending, onClick: () => setConfirm(true) }, artwork ? "\u5220\u9664\u672C\u8F6E\u5931\u8D25\u8BB0\u5F55" : "\u5220\u9664\u5931\u8D25\u8BB0\u5F55") : /* @__PURE__ */ React.createElement("div", { className: "notice stack" }, /* @__PURE__ */ React.createElement("b", null, "\u786E\u8BA4\u5220\u9664", at ? " " + date(at) : "", " \u8FD9\u4E00\u6574\u8F6E\u5931\u8D25\u8BB0\u5F55\uFF1F"), /* @__PURE__ */ React.createElement("p", null, "\u4E0D\u662F\u53EA\u5220\u9664\u5F53\u524D\u5361\u7247\uFF1A\u672C\u8F6E\u6240\u6709\u6A21\u578B\u3001\u9898\u76EE\u4E0E\u91C7\u6837\u7684\u5931\u8D25\u8BB0\u5F55\u90FD\u5C06\u5220\u9664\uFF0C\u4E14\u4E0D\u53EF\u6062\u590D\u3002\u4EC5\u5141\u8BB8\u6574\u8F6E\u5168\u90E8\u5931\u8D25\uFF1B\u6DF7\u5408\u8F6E\u6B21\u4F1A\u88AB\u62D2\u7EDD\uFF0C\u4E0D\u4F1A\u5220\u9664\u6210\u529F\u8BB0\u5F55\u6216\u5B9A\u65F6\u4EFB\u52A1\u8BA1\u5212\u3002"), /* @__PURE__ */ React.createElement("div", { className: "row" }, /* @__PURE__ */ React.createElement("button", { type: "button", disabled: disabled || pending, onClick: remove }, pending ? "\u6B63\u5728\u5220\u9664\u2026" : "\u786E\u8BA4\u5220\u9664\u6574\u8F6E\u5931\u8D25\u8BB0\u5F55"), /* @__PURE__ */ React.createElement("button", { type: "button", disabled: pending || disabled, onClick: () => setConfirm(false) }, "\u53D6\u6D88"))), error && /* @__PURE__ */ React.createElement("p", { className: "bad", role: "alert" }, "\u5220\u9664\u5931\u8D25\uFF1A", error));
    }
    function Picker({ old, c, v, set }) {
      const [ids, list] = state([]), [message, say] = state(""), [search, filter] = state(""), [loading, load] = state(false), seq = useRef(0);
      async function get() {
        const i = ++seq.current;
        load(true);
        say("\u6B63\u5728\u8BFB\u53D6\u6A21\u578B\u2026");
        try {
          const a = await api({ op: "discover", kind: "models", id: old?.id, rev: c.rev, data: { url: v.url, key: v.key, clear: v.clear } });
          if (i === seq.current) {
            list(a.ids);
            say(`\u5DF2\u83B7\u53D6 ${a.ids.length} \u4E2A\u6A21\u578B`);
          }
        } catch (e) {
          if (i === seq.current) {
            list([]);
            say(e.message);
          }
        } finally {
          if (i === seq.current) load(false);
        }
      }
      useEffect(() => {
        seq.current++;
        load(false);
        list([]);
        say("");
        if (!v.url || !v.key && !old?.configured || v.clear && !v.key || old && old.url !== v.url && !v.key) return;
        const timer = setTimeout(get, 900);
        return () => {
          seq.current++;
          clearTimeout(timer);
        };
      }, [v.url, v.key, v.clear]);
      const selected = [v.model, ...v.extra || []].filter(Boolean);
      return /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("div", { className: "row" }, /* @__PURE__ */ React.createElement("button", { type: "button", disabled: !v.url || loading, onClick: get }, "\u83B7\u53D6\u6A21\u578B\u5217\u8868"), /* @__PURE__ */ React.createElement("small", { role: "status" }, message)), /* @__PURE__ */ React.createElement("label", null, "\u4E3B\u6A21\u578B ID \xB7 \u53EF\u624B\u586B", /* @__PURE__ */ React.createElement("input", { required: true, value: v.model || "", onChange: (e) => set({ ...v, model: e.target.value, extra: (v.extra || []).filter((id) => id !== e.target.value.trim()) }) })), !!ids.length && /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("label", null, "\u7B5B\u9009\u6A21\u578B \xB7 \u5DF2\u9009 ", selected.length, /* @__PURE__ */ React.createElement("input", { type: "search", value: search, onChange: (e) => filter(e.target.value), placeholder: "\u8F93\u5165\u6A21\u578B\u540D\u79F0" })), /* @__PURE__ */ React.createElement("div", { style: { maxHeight: 230, overflow: "auto" } }, ids.filter((id) => id.toLowerCase().includes(search.toLowerCase())).map((id) => /* @__PURE__ */ React.createElement("label", { className: "row", key: id }, /* @__PURE__ */ React.createElement("input", { type: "checkbox", checked: selected.includes(id), onChange: (e) => {
        const [model, ...extra] = e.target.checked ? [...selected, id] : selected.filter((a) => a !== id);
        set({ ...v, model: model || "", extra });
      } }), id)))), /* @__PURE__ */ React.createElement("p", null, "\u66F4\u6539\u5730\u5740\u6216\u5BC6\u94A5\u540E\u9700\u91CD\u65B0\u52FE\u9009\u9644\u52A0\u6A21\u578B\u3002\u9996\u9009\u9879\u4E3A\u4E3B\u6A21\u578B\uFF0C\u5176\u4F59\u53E6\u5B58\u4E3A\u72EC\u7ACB\u6A21\u578B\uFF0C\u53EF\u5728\u4EFB\u52A1\u4E2D\u52FE\u9009\u3002\u7F16\u8F91\u65F6\u66F4\u6362\u4E3B\u6A21\u578B\u4F1A\u5F71\u54CD\u5173\u8054\u4EFB\u52A1\u3002"));
    }
    function Answer({ a, q, compact = false }) {
      const raw = a.raw || "", svg = raw.match(/<svg\b[\s\S]*?<\/svg\s*>/i)?.[0], [bad, fail] = state(false);
      useEffect(() => fail(false), [raw]);
      if (!svg) return /* @__PURE__ */ React.createElement(React.Fragment, null, raw && (q.format === "svg" || /svg/i.test(q.prompt)) && /* @__PURE__ */ React.createElement("p", { className: "bad" }, "\u672A\u627E\u5230\u5B8C\u6574 SVG\uFF0C\u68C0\u67E5\u8F93\u51FA\u4E0A\u9650\u6216\u539F\u6587\u3002"), compact ? /* @__PURE__ */ React.createElement("details", null, /* @__PURE__ */ React.createElement("summary", null, "\u67E5\u770B\u5B8C\u6574\u56DE\u7B54 / \u6E90\u7801"), /* @__PURE__ */ React.createElement("pre", null, raw)) : /* @__PURE__ */ React.createElement("pre", null, raw));
      const doc = new DOMParser().parseFromString(svg, "image/svg+xml"), root = doc.documentElement, invalid = root.localName !== "svg" || doc.querySelector("parsererror");
      if (!invalid && !root.hasAttribute("xmlns")) root.setAttribute("xmlns", "http://www.w3.org/2000/svg");
      return /* @__PURE__ */ React.createElement(React.Fragment, null, invalid || bad ? /* @__PURE__ */ React.createElement("p", { className: "bad" }, "SVG \u89E3\u6790\u6216\u52A0\u8F7D\u5931\u8D25\uFF0C\u8BF7\u68C0\u67E5\u6E90\u7801\u3002") : /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("img", { alt: "\u6A21\u578B\u8F93\u51FA\u7684 SVG \u56FE\u50CF", style: { width: "100%", height: compact ? 190 : void 0, maxHeight: compact ? 190 : 480, objectFit: "contain", background: "var(--soft)" }, src: "data:image/svg+xml;charset=utf-8," + encodeURIComponent(new XMLSerializer().serializeToString(root)), onError: () => fail(true) }), /* @__PURE__ */ React.createElement("small", null, "SVG \u53EF\u89E3\u6790 \xB7 ", doc.querySelector("animate,animateTransform,animateMotion") ? "\u542B\u58F0\u660E\u5F0F\u52A8\u753B" : "\u8BF7\u4EBA\u5DE5\u6838\u9A8C\u753B\u9762\u53CA\u52A8\u6548", " \xB7 \u56FE\u7247\u6A21\u5F0F\u4E0D\u6267\u884C\u811A\u672C")), /* @__PURE__ */ React.createElement("details", null, /* @__PURE__ */ React.createElement("summary", null, "\u5B8C\u6574\u56DE\u7B54\u4E0E SVG \u6E90\u7801"), /* @__PURE__ */ React.createElement("pre", null, raw)));
    }
    const galleryCss = `.mm659 article.wide{max-width:1840px}.mm659 .galleryFilters{display:flex;gap:10px;flex-wrap:wrap;align-items:end}.mm659 .galleryFilters label{display:grid;gap:4px;flex:1 1 155px;min-width:0;font-size:12px;color:var(--muted)}.mm659 .galleryFilters select{width:100%}.mm659 .galleryBoard{display:flex;gap:14px;overflow:auto;max-height:800px;padding:2px 2px 14px;align-items:flex-start;overscroll-behavior-x:contain;isolation:isolate}.mm659 .galleryBoard.full{max-height:calc(100vh - 310px);min-height:360px}.mm659 .galleryReference{flex:0 0 320px;width:320px;padding:12px;background:var(--card);z-index:2}.mm659 .galleryReference .referenceImage{height:280px;max-height:280px;object-fit:contain}.mm659 .hourColumn{flex:0 0 320px;width:320px;display:grid;gap:12px;min-width:0}.mm659 .hourHeading{padding:10px 12px;border-bottom:2px solid var(--brand);background:var(--card)}.mm659 .hourHeading small{display:block}.mm659 .artCard{padding:12px;display:grid;gap:9px}.mm659 .artCard label{display:grid;gap:4px;font-size:12px;color:var(--muted)}.mm659 .artCard textarea{min-height:66px;width:100%;resize:vertical}.mm659 .artCard input[type=number]{width:100%}.mm659 .artCard .row{gap:7px}.mm659 .artCard code{font-size:11px;white-space:pre-wrap;overflow-wrap:anywhere}.mm659 .reviewDivider{padding-top:10px;border-top:1px solid var(--line);display:grid;gap:8px}.mm659 .reviewDivider .check{display:flex;align-items:flex-start;gap:7px}.mm659 .referenceImage{display:block;width:100%;max-height:310px;object-fit:contain;background:var(--soft);border:1px solid var(--line);border-radius:8px}.mm659 .referenceDraft{max-width:430px}.mm659 .referenceUpload{border:1px dashed var(--line);padding:14px;border-radius:10px}.mm659 .referenceUpload input{width:100%}.mm659 .galleryToast{position:fixed;bottom:22px;left:50%;transform:translateX(-50%);z-index:20;max-width:min(90vw,600px);padding:10px 18px;border:1px solid var(--brand);border-radius:10px;background:var(--card);color:var(--brand);box-shadow:0 4px 24px color-mix(in srgb,var(--brand) 12%,transparent)}.mm659 .noArtwork{padding:24px 14px;text-align:center;border:1px dashed var(--line);border-radius:8px;color:var(--muted)}.mm659 .galleryPrompt{max-height:100px;overflow:auto;white-space:pre-wrap}.mm659 .modelHeading{font-size:12px;font-weight:600;overflow-wrap:anywhere;color:var(--muted)}.mm659 .galleryGap{flex:0 0 180px;padding:18px;border:1px dashed var(--line);border-radius:12px;color:var(--muted)}.mm659 .reviewStatus{font-size:12px;overflow-wrap:anywhere}.mm659 .referenceScore{font-size:24px;font-weight:650;color:var(--brand)}@container (min-width:850px){.mm659 .galleryReference{position:sticky;left:0;top:0}}@container (max-width:550px){.mm659 .hourColumn{flex-basis:285px;width:285px}.mm659 .galleryReference{flex-basis:285px;width:285px}.mm659 .galleryBoard.full{max-height:780px}}`;
    const enhancementCss = `.mm659 .galleryBoard{--hour-limit:590px;overflow-x:auto;overflow-y:hidden;max-height:none;align-items:flex-start;padding-bottom:12px}.mm659 .galleryBoard.full{--hour-limit:min(760px,75vh);max-height:none;min-height:0}.mm659 .galleryReference.stack{position:sticky;left:0;align-content:start;grid-auto-rows:max-content;align-self:flex-start;gap:8px;max-height:var(--hour-limit);overflow:auto;box-shadow:4px 0 0 var(--card)}.mm659 .galleryReference .referenceImage{height:auto;max-height:190px}.mm659 .galleryReference .referenceScore{font-size:21px}.mm659 .galleryPrompt{max-height:110px;overflow:auto}.mm659 .hourColumn{display:flex;flex-direction:column;gap:0;max-height:var(--hour-limit);min-height:0;align-self:flex-start}.mm659 .hourHeading{flex:none;margin-bottom:8px;padding:7px 10px}.mm659 .hourItems{display:grid;grid-auto-rows:max-content;align-content:start;gap:10px;overflow-y:auto;min-height:0;padding-right:4px;overscroll-behavior-y:contain;scrollbar-gutter:stable}.mm659 .artCard{align-content:start;gap:7px;padding:10px}.mm659 .artCard details{min-width:0}.mm659 summary{cursor:pointer;color:var(--brand)}.mm659 .artCard pre{max-height:260px;overflow:auto}.mm659 .visualScore{font-size:23px;line-height:1.25;color:var(--brand);font-weight:650}.mm659 .visualReview{display:grid;gap:5px;border-top:1px solid var(--line);padding-top:8px}.mm659 .reviewDivider{align-content:start}.mm659 .scorerForm label{display:grid;gap:5px;color:var(--muted)}.mm659 .scorerForm label.check{display:flex;align-items:flex-start;gap:8px}.mm659 .scorerForm input:not([type=checkbox]),.mm659 .scorerForm select{width:100%}.mm659 .trendPlot{overflow-x:auto}.mm659 .trendPlot svg{display:block;width:100%;height:auto;min-width:680px}.mm659 .trendSummary{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,235px),1fr));gap:10px}.mm659 .trendSummary>div{border:1px solid var(--line);border-radius:9px;padding:10px;min-width:0}.mm659 .trendLegend{max-height:140px;overflow:auto}.mm659 .scoreConsent{border:1px solid var(--brand);padding:12px;border-radius:9px;background:var(--soft)}@container (max-width:700px){.mm659 .galleryReference{flex-basis:260px;width:260px}.mm659 .galleryReference .referenceImage{max-height:150px}.mm659 .galleryBoard{--hour-limit:520px}.mm659 .galleryBoard.full{--hour-limit:65vh}.mm659 .galleryReference.stack{position:sticky;left:0}}`;
    const responsiveGalleryCss = `.mm659 .galleryLayout{--hour-limit:590px;display:grid;grid-template-columns:320px minmax(0,1fr);align-items:start;gap:14px;min-width:0}.mm659 .galleryLayout.full{--hour-limit:min(760px,75vh)}.mm659 .galleryLayout .galleryBoard{--hour-limit:inherit;min-width:0}.mm659 .galleryLayout .galleryReference.stack{position:sticky;left:auto;top:0;width:320px;max-height:var(--hour-limit);box-shadow:none}.mm659 .galleryLayout .galleryBoard.full{--hour-limit:inherit}@container (max-width:700px){.mm659 .galleryLayout{--hour-limit:520px;grid-template-columns:minmax(0,1fr);gap:10px}.mm659 .galleryLayout.full{--hour-limit:65vh}.mm659 .galleryLayout .galleryReference.stack{position:relative;top:auto;left:auto;width:100%;max-height:none;display:grid;grid-template-columns:minmax(0,1fr) 96px;gap:4px 10px;padding:10px;overflow:visible}.mm659 .galleryLayout .galleryReference .referenceImage{grid-column:2;grid-row:1 / span 2;height:90px;max-height:90px;width:96px}.mm659 .galleryLayout .galleryReference .referenceScore{font-size:17px}.mm659 .galleryLayout .galleryReference>details{grid-column:1 / -1}.mm659 .galleryLayout .galleryReference .noArtwork{min-height:60px}.mm659 .galleryLayout .galleryBoard{padding-top:0}}`;
    const disclosure = "\u9ED8\u8BA4\u672C\u5730\u4FDD\u5B58\uFF1B\u5F00\u542F\u81EA\u52A8\u8BC4\u5206\u6216\u70B9\u51FB\u8BC4\u5206\uFF0C\u4F1A\u5C06\u57FA\u51C6\u56FE\u3001\u4F5C\u54C1\u9759\u6001\u56FE\u548C\u9898\u76EE\u53D1\u9001\u7ED9\u72EC\u7ACB\u8BC4\u5206\u4F9B\u5E94\u5546\u5E76\u4EA7\u751F\u8D39\u7528\uFF0C\u4E0D\u53D1\u9001\u7ED9\u751F\u6210\u6A21\u578B\u3002\u8BC4\u5206\u4F7F\u7528\u56FA\u5B9A Noto Sans CJK SC \u5B57\u4F53\u3001\u957F\u8FB9\u6700\u591A 768px \u7684\u5B89\u5168\u9759\u6001 PNG\uFF0C\u53EF\u80FD\u4E0E\u4F5C\u54C1\u5899\u6D4F\u89C8\u5668\u539F SVG \u7684\u5B57\u4F53\u3001\u6392\u7248\u548C\u52A8\u753B\u4E0D\u540C\u3002\u9759\u6001\u76F8\u4F3C\u5EA6 0\u2013100 \u662F\u6A21\u578B\u4F30\u8BA1\uFF0C\u5E76\u975E\u5BA2\u89C2\u667A\u529B\uFF1B\u52A8\u753B\u4E0E\u4EA4\u4E92\u52A8\u6548\u4E0D\u8BC4\u5206\u3002";
    const scorerDraft = (scorer) => ({ name: scorer?.name || "", url: scorer?.url || "", model: scorer?.model || "", effort: scorer?.effort || "", timeout: scorer?.timeout ?? 120, max_tokens: scorer?.max_tokens ?? 2048, auto: !!scorer?.auto, key: "", clear: false });
    function ScorerSettings({ c, pending, request }) {
      const [v, setV] = state(() => scorerDraft(c.scorer)), [dirty, setDirty] = state(false), [ids, setIds] = state([]), [search, setSearch] = state(""), [message, say] = state(""), [busy, wait] = state(false), [consent, setConsent] = state(false), [testConsent, setTestConsent] = state(false), seq = useRef(0), mounted = useRef(true), draftRev = useRef(c.rev);
      const testSnapshot = useRef(""), testContext = JSON.stringify([c.rev, c.scorer]), requiresConsent = v.auto && (!c.scorer?.auto || ["url", "model", "effort", "timeout", "max_tokens"].some((k) => v[k] !== scorerDraft(c.scorer)[k]) || !!v.key || v.clear), conflict = dirty && draftRev.current !== c.rev;
      useEffect(() => {
        mounted.current = true;
        return () => {
          mounted.current = false;
          seq.current++;
        };
      }, []);
      useEffect(() => {
        if (!dirty) {
          setV(scorerDraft(c.scorer));
          draftRev.current = c.rev;
        }
      }, [c.scorer, dirty, c.rev]);
      useEffect(() => {
        setTestConsent(false);
        testSnapshot.current = "";
        setConsent(false);
      }, [testContext]);
      function resetDraft() {
        if (dirty && !window.confirm("\u653E\u5F03\u672A\u4FDD\u5B58\u7684\u8BC4\u5206\u914D\u7F6E\u548C\u5BC6\u94A5\u8F93\u5165\uFF0C\u52A0\u8F7D\u5F53\u524D\u5DF2\u4FDD\u5B58\u914D\u7F6E\uFF1F")) return;
        setV(scorerDraft(c.scorer));
        setDirty(false);
        draftRev.current = c.rev;
        setConsent(false);
        setTestConsent(false);
        say("\u5DF2\u8F7D\u5165\u5F53\u524D\u914D\u7F6E\uFF1B\u672A\u4FDD\u5B58\u5BC6\u94A5\u5DF2\u4E22\u5F03\u3002");
      }
      function change(k, value) {
        if (!dirty) draftRev.current = c.rev;
        setDirty(true);
        setV((old) => ({ ...old, [k]: value }));
        say("");
        setConsent(false);
        setTestConsent(false);
        if (["url", "key", "clear"].includes(k)) {
          seq.current++;
          setIds([]);
        }
      }
      async function save(e) {
        e.preventDefault();
        if (busy || pending || conflict) return;
        if (requiresConsent && !consent) {
          say("\u8BF7\u660E\u786E\u786E\u8BA4\u5916\u53D1\u4E0E\u8BA1\u8D39\u540E\u518D\u5F00\u542F\u81EA\u52A8\u8BC4\u5206\u3002");
          return;
        }
        wait(true);
        say("");
        try {
          const result = await request("saveScorer", { ...v }, draftRev.current);
          if (mounted.current) {
            setV(scorerDraft(result.scorer ?? result.state?.scorer));
            setDirty(false);
            setConsent(false);
            setTestConsent(false);
            say("\u8BC4\u5206\u4F9B\u5E94\u5546\u5DF2\u4FDD\u5B58\uFF1B\u5BC6\u94A5\u8F93\u5165\u5DF2\u6E05\u7A7A\u3002\u65E7\u4F5C\u54C1\u4E0D\u4F1A\u81EA\u52A8\u8865\u8BC4\u3002");
          }
        } catch (e2) {
          if (mounted.current) say(e2.message + "\uFF08\u672A\u4FDD\u5B58\u8F93\u5165\u5DF2\u4FDD\u7559\uFF09");
        } finally {
          if (mounted.current) wait(false);
        }
      }
      async function discover() {
        if (busy || pending) return;
        const n = ++seq.current;
        wait(true);
        say("\u6B63\u5728\u83B7\u53D6\u8BC4\u5206\u6A21\u578B\u5217\u8868\u2026");
        try {
          const result = await api({ op: "discoverScorer", rev: c.rev, data: { url: v.url, key: v.key, clear: v.clear } });
          if (mounted.current && n === seq.current) {
            setIds(result.ids || []);
            say("\u5DF2\u83B7\u53D6 " + (result.ids?.length || 0) + " \u4E2A\u6A21\u578B\uFF1B\u8BF7\u9009\u62E9\u652F\u6301\u56FE\u7247\u8F93\u5165\u7684\u6A21\u578B\u3002");
          }
        } catch (e) {
          if (mounted.current && n === seq.current) say(e.message);
        } finally {
          if (mounted.current) wait(false);
        }
      }
      async function test() {
        if (busy || pending || dirty || !testConsent || testSnapshot.current !== testContext) return;
        wait(true);
        say("\u6B63\u5728\u53D1\u9001\u4E24\u5F20\u6D4B\u8BD5\u56FE\u7ED9\u5DF2\u4FDD\u5B58\u7684\u8BC4\u5206\u4F9B\u5E94\u5546\u2026");
        try {
          const result = await request("testScorer", void 0, c.rev);
          if (mounted.current) {
            say(result.message || "\u8FDE\u63A5\u6D4B\u8BD5\u5DF2\u5B8C\u6210\u3002");
            setTestConsent(false);
          }
        } catch (e) {
          if (mounted.current) say(e.message);
        } finally {
          if (mounted.current) wait(false);
        }
      }
      const disabled = busy || pending, field = (key, title, type = "text", hint = "") => /* @__PURE__ */ React.createElement("label", null, title, /* @__PURE__ */ React.createElement("input", { type, required: type !== "password", autoComplete: type === "password" ? "new-password" : "off", value: v[key], placeholder: hint, min: key === "timeout" ? 15 : key === "max_tokens" ? 128 : void 0, max: key === "timeout" ? 600 : key === "max_tokens" ? 16384 : void 0, step: type === "number" ? 1 : void 0, disabled, onChange: (e) => change(key, type === "number" && e.target.value !== "" ? Number(e.target.value) : e.target.value) }));
      return /* @__PURE__ */ React.createElement("section", { className: "box stack scorerForm" }, /* @__PURE__ */ React.createElement("div", null, /* @__PURE__ */ React.createElement("h2", null, "\u72EC\u7ACB\u89C6\u89C9\u81EA\u52A8\u8BC4\u5206\u4F9B\u5E94\u5546"), /* @__PURE__ */ React.createElement("p", null, "100 \u5206\u53C2\u8003\u56FE\u81EA\u52A8\u6BD4\u8F83\uFF0C\u4E0D\u4F9D\u8D56\u4EBA\u5DE5\u8BC4\u5206\uFF1B\u4E0E\u751F\u6210\u4F9B\u5E94\u5546\u7684\u5730\u5740\u3001\u6A21\u578B\u548C\u5BC6\u94A5\u5B8C\u5168\u5206\u5F00\u914D\u7F6E\u3002")), /* @__PURE__ */ React.createElement("div", { className: "notice" }, disclosure), conflict && /* @__PURE__ */ React.createElement("div", { className: "notice stack" }, /* @__PURE__ */ React.createElement("b", null, "\u8BC4\u5206\u914D\u7F6E\u5DF2\u5728\u5176\u4ED6\u4F4D\u7F6E\u66F4\u65B0"), /* @__PURE__ */ React.createElement("p", null, "\u4F60\u7684\u672A\u4FDD\u5B58\u8F93\u5165\u5DF2\u4FDD\u7559\uFF0C\u4F46\u4E0D\u80FD\u8986\u76D6\u65B0\u7248\u672C\u3002\u8BF7\u5148\u52A0\u8F7D\u5F53\u524D\u914D\u7F6E\uFF0C\u518D\u91CD\u65B0\u586B\u5199\u9700\u8981\u7684\u6539\u52A8\u3002"), /* @__PURE__ */ React.createElement("button", { type: "button", disabled: busy || pending, onClick: resetDraft }, "\u653E\u5F03\u672A\u4FDD\u5B58\u8F93\u5165 / \u5BC6\u94A5\uFF0C\u52A0\u8F7D\u5F53\u524D\u914D\u7F6E")), /* @__PURE__ */ React.createElement("form", { className: "stack", onSubmit: save }, field("name", "\u8BC4\u5206\u4F9B\u5E94\u5546\u540D\u79F0"), field("url", "Base URL \xB7 \u81EA\u52A8\u8FFD\u52A0 /chat/completions", "url", "https://api.example.com/v1"), field("key", "\u72EC\u7ACB API Key \xB7 \u4FDD\u5B58\u540E\u6E05\u7A7A\u8F93\u5165", "password", c.scorer?.configured ? "\u7559\u7A7A\u4FDD\u6301\u5DF2\u4FDD\u5B58\u5BC6\u94A5" : "\u672C\u673A\u514D\u5BC6\u670D\u52A1\u53EF\u7559\u7A7A"), c.scorer?.configured && /* @__PURE__ */ React.createElement("label", { className: "check" }, /* @__PURE__ */ React.createElement("input", { type: "checkbox", checked: v.clear, disabled, onChange: (e) => change("clear", e.target.checked) }), "\u6E05\u9664\u539F\u8BC4\u5206\u5BC6\u94A5"), /* @__PURE__ */ React.createElement("p", null, "\u66F4\u6362\u5730\u5740\u5FC5\u987B\u91CD\u65B0\u8F93\u5165\u5BC6\u94A5\uFF0C\u6216\u660E\u786E\u52FE\u9009\u6E05\u9664\u65E7\u5BC6\u94A5\uFF1B\u5BC6\u94A5\u4E0D\u4F1A\u653E\u5165\u6D4F\u89C8\u5668\u5B58\u50A8\u3002"), /* @__PURE__ */ React.createElement("div", { className: "row" }, /* @__PURE__ */ React.createElement("button", { type: "button", disabled: disabled || !v.url, onClick: discover }, "\u83B7\u53D6\u8BC4\u5206\u6A21\u578B\u5217\u8868"), /* @__PURE__ */ React.createElement("small", null, "\u4EC5\u83B7\u53D6\u5217\u8868\uFF0C\u4E0D\u53D1\u6D4B\u8BD5\u56FE\u7247")), ids.length > 0 && /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("label", null, "\u7B5B\u9009\u6A21\u578B", /* @__PURE__ */ React.createElement("input", { type: "search", disabled, value: search, onChange: (e) => setSearch(e.target.value) })), /* @__PURE__ */ React.createElement("label", null, "\u9009\u62E9\u6A21\u578B", /* @__PURE__ */ React.createElement("select", { value: v.model, disabled, onChange: (e) => change("model", e.target.value) }, /* @__PURE__ */ React.createElement("option", { value: v.model }, v.model || "\u8BF7\u9009\u62E9\u652F\u6301\u89C6\u89C9\u8F93\u5165\u7684\u6A21\u578B"), ids.filter((id) => id !== v.model && id.toLowerCase().includes(search.toLowerCase())).map((id) => /* @__PURE__ */ React.createElement("option", { key: id, value: id }, id))))), field("model", "\u89C6\u89C9\u8BC4\u5206\u6A21\u578B ID \xB7 \u53EF\u624B\u586B"), /* @__PURE__ */ React.createElement("div", { className: "grid" }, /* @__PURE__ */ React.createElement("label", null, "\u601D\u8003\u5F3A\u5EA6", /* @__PURE__ */ React.createElement("select", { value: v.effort, disabled, onChange: (e) => change("effort", e.target.value) }, Object.entries(efforts).map(([id, name]) => /* @__PURE__ */ React.createElement("option", { key: id, value: id }, name)))), field("timeout", "\u8BC4\u5206\u8D85\u65F6 \xB7 \u79D2", "number"), field("max_tokens", "\u8BC4\u5206\u8F93\u51FA Token \u4E0A\u9650", "number")), /* @__PURE__ */ React.createElement("label", { className: "check" }, /* @__PURE__ */ React.createElement("input", { type: "checkbox", checked: v.auto, disabled, onChange: (e) => change("auto", e.target.checked) }), "\u5BF9\u4FDD\u5B58\u914D\u7F6E\u540E\u65B0\u751F\u6210\u7684\u6210\u529F SVG \u81EA\u52A8\u8BC4\u5206\uFF08\u9ED8\u8BA4\u5173\u95ED\uFF09"), requiresConsent && /* @__PURE__ */ React.createElement("label", { className: "check scoreConsent" }, /* @__PURE__ */ React.createElement("input", { type: "checkbox", checked: consent, disabled, onChange: (e) => setConsent(e.target.checked) }), "\u6211\u540C\u610F\u81EA\u52A8\u5916\u53D1\u57FA\u51C6\u56FE\u3001\u4F5C\u54C1\u9759\u6001\u56FE\u53CA\u9898\u76EE\uFF0C\u5E76\u627F\u62C5\u8BC4\u5206\u4F9B\u5E94\u5546\u8D39\u7528\u3002\u65E7\u4F5C\u54C1\u4EC5\u5728\u4E3B\u52A8\u70B9\u51FB\u8865\u8BC4\u65F6\u53D1\u9001\u3002"), /* @__PURE__ */ React.createElement("div", { className: "row" }, /* @__PURE__ */ React.createElement("button", { type: "submit", className: "primary", disabled: disabled || conflict || requiresConsent && !consent }, busy ? "\u5904\u7406\u4E2D\u2026" : "\u4FDD\u5B58\u8BC4\u5206\u914D\u7F6E"), /* @__PURE__ */ React.createElement("small", null, dirty ? "\u6709\u672A\u4FDD\u5B58\u4FEE\u6539\uFF1B\u540E\u53F0\u5237\u65B0\u4E0D\u4F1A\u8986\u76D6\u8F93\u5165\u3002" : c.scorer?.url ? "\u5F53\u524D\u4E3A\u5DF2\u4FDD\u5B58\u914D\u7F6E" : "\u5C1A\u672A\u914D\u7F6E\u8BC4\u5206\u4F9B\u5E94\u5546"))), /* @__PURE__ */ React.createElement("div", { className: "reviewDivider" }, /* @__PURE__ */ React.createElement("b", null, "\u4E3B\u52A8\u6D4B\u8BD5\u89C6\u89C9\u8FDE\u63A5"), /* @__PURE__ */ React.createElement("p", null, "\u4FDD\u5B58\u540E\u518D\u6D4B\u8BD5\uFF1B\u4F1A\u53D1\u9001\u4E24\u5F20\u5185\u7F6E\u6D4B\u8BD5\u56FE\u5E76\u8BA1\u8D39\uFF0C\u4E0D\u4F1A\u8FD0\u884C\u751F\u6210\u4EFB\u52A1\u6216\u8BC4\u5206\u5386\u53F2\u4F5C\u54C1\u3002"), !testConsent ? /* @__PURE__ */ React.createElement("button", { type: "button", disabled: disabled || dirty || !c.scorer?.url || !c.scorer?.model, onClick: () => {
        testSnapshot.current = testContext;
        setTestConsent(true);
      } }, "\u51C6\u5907\u53D1\u9001\u4E24\u5F20\u6D4B\u8BD5\u56FE\uFF08\u8BA1\u8D39\uFF09") : /* @__PURE__ */ React.createElement("div", { className: "scoreConsent stack" }, /* @__PURE__ */ React.createElement("p", null, "\u786E\u8BA4\u5411\u5DF2\u4FDD\u5B58\u7684\u8BC4\u5206\u4F9B\u5E94\u5546 ", c.scorer?.name, " \u53D1\u9001\u4E24\u5F20\u6D4B\u8BD5\u56FE\u5E76\u4EA7\u751F\u8D39\u7528\uFF1F"), /* @__PURE__ */ React.createElement("div", { className: "row" }, /* @__PURE__ */ React.createElement("button", { type: "button", disabled: disabled || dirty, onClick: test }, "\u786E\u8BA4\u53D1\u9001\u5E76\u6D4B\u8BD5"), /* @__PURE__ */ React.createElement("button", { type: "button", disabled, onClick: () => setTestConsent(false) }, "\u53D6\u6D88")))), c.visualJob?.busy && /* @__PURE__ */ React.createElement("div", { className: "notice", role: "status" }, "\u89C6\u89C9\u8BC4\u5206\u8FDB\u884C\u4E2D\uFF1A", c.visualJob.done, "/", c.visualJob.total, "\uFF0C\u5931\u8D25 ", c.visualJob.failed, "\u3002", c.visualJob.message), message && /* @__PURE__ */ React.createElement("p", { role: "status" }, message));
    }
    function ReferenceImage({ asset, alt = "\u53C2\u8003\u56FE", className = "referenceImage", onReady }) {
      const [bad, fail] = state(false);
      useEffect(() => fail(false), [asset?.dataUrl]);
      return !asset?.dataUrl ? /* @__PURE__ */ React.createElement("p", null, "\u53C2\u8003\u56FE\u5C1A\u672A\u8F7D\u5165\u3002") : bad ? /* @__PURE__ */ React.createElement("p", { className: "bad" }, "\u56FE\u7247\u65E0\u6CD5\u9884\u89C8\uFF0C\u8BF7\u68C0\u67E5\u6587\u4EF6\u6216\u91CD\u65B0\u4E0A\u4F20\uFF1B\u4EBA\u5DE5\u5BF9\u6BD4\u4FDD\u5B58\u5DF2\u6682\u505C\uFF0C\u81EA\u52A8\u8BC4\u5206\u4ECD\u7531\u670D\u52A1\u5668\u9A8C\u8BC1\u539F\u56FE\u3002") : /* @__PURE__ */ React.createElement("img", { className, src: asset.dataUrl, alt, onLoad: () => onReady?.(true, asset.id), onError: () => {
        fail(true);
        onReady?.(false, asset.id);
      } });
    }
    function ReferenceEditor({ value, setValue, pending, onBusy }) {
      const [asset, setAsset] = state(null), [loading, load] = state(false), [error, say] = state(""), reader = useRef(null), request = useRef(0), fileRequest = useRef(0), id = value.reference?.id;
      useEffect(() => {
        const n = ++request.current;
        if (!id || value.clearReference || value.referenceUpload) {
          setAsset(null);
          load(false);
          return;
        }
        let live = true;
        load(true);
        say("");
        api({ op: "asset", id }).then((a) => {
          if (live && n === request.current) setAsset(a);
        }).catch((e) => {
          if (live && n === request.current) say(e.message);
        }).finally(() => {
          if (live && n === request.current) load(false);
        });
        return () => {
          live = false;
        };
      }, [id, value.clearReference, value.referenceUpload]);
      useEffect(() => () => {
        fileRequest.current++;
        reader.current?.abort();
      }, []);
      useEffect(() => {
        onBusy?.(loading);
      }, [loading, onBusy]);
      function choose(e) {
        const file = e.target.files?.[0];
        e.target.value = "";
        if (!file) return;
        const mime = file.type || { "png": "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp", svg: "image/svg+xml" }[file.name.split(".").pop().toLowerCase()];
        if (!["image/png", "image/jpeg", "image/webp", "image/svg+xml"].includes(mime)) {
          say("\u4EC5\u652F\u6301 PNG\u3001JPEG\u3001WebP \u6216 SVG \u56FE\u7247\u3002");
          return;
        }
        if (file.size > 2 * 1024 * 1024) {
          say("\u5355\u5F20\u53C2\u8003\u56FE\u4E0D\u80FD\u8D85\u8FC7 2 MiB\u3002");
          return;
        }
        const n = ++fileRequest.current;
        request.current++;
        reader.current?.abort();
        const r = new FileReader();
        reader.current = r;
        say("");
        load(true);
        onBusy?.(true);
        r.onerror = () => {
          if (n === fileRequest.current) {
            say("\u8BFB\u53D6\u56FE\u7247\u5931\u8D25\uFF0C\u8BF7\u91CD\u8BD5\u3002");
            load(false);
          }
        };
        r.onload = () => {
          if (n !== fileRequest.current) return;
          const dataUrl = String(r.result || "");
          if (!/^data:image\/(?:png|jpeg|webp|svg\+xml);base64,/i.test(dataUrl)) {
            say("\u65E0\u6CD5\u8BC6\u522B\u56FE\u7247\u6570\u636E\uFF0C\u8BF7\u91CD\u65B0\u9009\u62E9\u3002");
            load(false);
            return;
          }
          setValue((v) => ({ ...v, referenceUpload: { name: file.name, dataUrl }, clearReference: false }));
          load(false);
        };
        r.readAsDataURL(new Blob([file], { type: mime }));
      }
      const preview = value.referenceUpload || (!value.clearReference ? asset : null), has = !!(value.referenceUpload || !value.clearReference && value.reference);
      return /* @__PURE__ */ React.createElement("section", { className: "referenceUpload stack" }, /* @__PURE__ */ React.createElement("div", { className: "row spread" }, /* @__PURE__ */ React.createElement("b", null, "100 \u5206\u89C6\u89C9\u53C2\u8003\u56FE"), has && /* @__PURE__ */ React.createElement("button", { type: "button", disabled: pending || loading, onClick: () => {
        fileRequest.current++;
        reader.current?.abort();
        setValue((v) => ({ ...v, referenceUpload: void 0, clearReference: true }));
        say("");
        load(false);
      } }, "\u79FB\u9664\u53C2\u8003\u56FE")), /* @__PURE__ */ React.createElement("label", null, "\u4E0A\u4F20\u56FE\u7247 \xB7 PNG / JPEG / WebP / SVG\uFF0C\u5355\u5F20 \u2264 2 MiB", /* @__PURE__ */ React.createElement("input", { type: "file", accept: "image/png,image/jpeg,image/webp,image/svg+xml,.svg", disabled: pending, onChange: choose })), loading && /* @__PURE__ */ React.createElement("small", { role: "status" }, "\u6B63\u5728\u8BFB\u53D6\u53C2\u8003\u56FE\u2026"), error && /* @__PURE__ */ React.createElement("p", { role: "alert", className: "bad" }, error), preview && /* @__PURE__ */ React.createElement("div", { className: "referenceDraft stack" }, /* @__PURE__ */ React.createElement(ReferenceImage, { asset: preview }), /* @__PURE__ */ React.createElement("small", null, preview.name || value.reference?.name)), value.referenceUpload ? /* @__PURE__ */ React.createElement("p", null, "\u65B0\u56FE\u5DF2\u5728\u672C\u9875\u9884\u89C8\uFF0C\u70B9\u51FB\u4E0B\u65B9\u300C\u4FDD\u5B58\u9898\u76EE\u300D\u540E\u624D\u4F1A\u4E0A\u4F20\u5E76\u751F\u6548\uFF1B\u53D6\u6D88\u7F16\u8F91\u4E0D\u4F1A\u4E0A\u4F20\u3002") : value.clearReference ? /* @__PURE__ */ React.createElement("p", null, "\u5C06\u4E8E\u4FDD\u5B58\u9898\u76EE\u65F6\u79FB\u9664\u539F\u53C2\u8003\u56FE\u3002\u65E7\u4EBA\u5DE5\u8BC4\u5206\u4FDD\u7559\u5E76\u63D0\u793A\u53C2\u8003\u56FE\u5DF2\u53D8\u5316\u3002") : /* @__PURE__ */ React.createElement("p", null, "\u53C2\u8003\u56FE\u4FDD\u5B58\u5728\u672C\u5730\u9898\u5E93\uFF1B\u4E0D\u6539\u53D8\u539F\u6587\u672C\u81EA\u52A8\u5206\u548C\u4EBA\u5DE5\u5206\u3002"), /* @__PURE__ */ React.createElement("small", null, disclosure));
    }
    const reviewDraftCache = /* @__PURE__ */ new Map(), reviewDraft = (r, referenceId = null) => ({ score: r?.score == null ? "" : String(r.score), note: r?.note || "", revision: r?.revision ?? 0, referenceId });
    function ManualReview({ item, reference, referenceReady, onSaved, onNotice }) {
      const [draft, setDraft] = state(() => reviewDraftCache.get(item.id)?.draft || reviewDraft(item.review, reference?.id ?? null)), [dirty, setDirty] = state(() => reviewDraftCache.get(item.id)?.dirty || false), [ack, acknowledge] = state(false), [busy, wait] = state(false), [message, say] = state(""), mounted = useRef(true), revision = item.review?.revision ?? 0, currentRef = reference?.id ?? null, changed = item.review?.score != null && (item.review.referenceId ?? null) !== currentRef || dirty && draft.referenceId !== currentRef, conflict = dirty && draft.revision !== revision;
      useEffect(() => {
        mounted.current = true;
        return () => {
          mounted.current = false;
        };
      }, []);
      useEffect(() => {
        if (!dirty) setDraft(reviewDraft(item.review, currentRef));
      }, [revision, dirty, item.id, currentRef]);
      useEffect(() => {
        if (dirty) reviewDraftCache.set(item.id, { draft, dirty: true });
        else reviewDraftCache.delete(item.id);
      }, [item.id, draft, dirty]);
      useEffect(() => acknowledge(false), [currentRef, item.review?.referenceId]);
      function update(k, v) {
        const next = { ...draft, [k]: v };
        reviewDraftCache.set(item.id, { draft: next, dirty: true });
        setDraft(next);
        setDirty(true);
        say("");
      }
      async function save(clear = false) {
        if (busy) return;
        const score = clear ? null : Number(draft.score);
        if (!clear && (draft.score.trim() === "" || !Number.isFinite(score) || score < 0 || score > 100)) {
          say("\u8BF7\u8F93\u5165 0\u2013100 \u4E4B\u95F4\u7684\u4EBA\u5DE5\u5206\u6570\u3002");
          return;
        }
        if (!referenceReady) {
          say("\u53C2\u8003\u56FE\u6B63\u5728\u66F4\u65B0\uFF0C\u8BF7\u5237\u65B0\u4F5C\u54C1\u540E\u518D\u4FDD\u5B58\u3002");
          return;
        }
        if (!clear && changed && !ack) {
          say("\u8BF7\u5148\u786E\u8BA4\u5DF2\u6839\u636E\u5F53\u524D\u53C2\u8003\u56FE\u91CD\u65B0\u4EBA\u5DE5\u5BF9\u6BD4\u3002");
          return;
        }
        wait(true);
        say("");
        try {
          const review = await api({ op: "review", id: item.id, data: { run: item.run, model: item.model, question: item.q.id, sample: item.i, score, note: clear ? "" : draft.note, referenceId: currentRef, expectedRevision: draft.revision } });
          reviewDraftCache.delete(item.id);
          if (!mounted.current) return;
          onSaved(item.id, review);
          setDraft(reviewDraft(review, currentRef));
          setDirty(false);
          acknowledge(false);
          say(clear ? "\u4EBA\u5DE5\u8BC4\u5206\u5DF2\u6E05\u9664\u3002" : "\u4EBA\u5DE5\u8BC4\u5206\u4E0E\u5907\u6CE8\u5DF2\u4FDD\u5B58\u3002");
          onNotice(clear ? "\u5DF2\u6E05\u9664\u4EBA\u5DE5\u8BC4\u5206" : "\u4EBA\u5DE5\u8BC4\u5206\u4E0E\u5907\u6CE8\u5DF2\u4FDD\u5B58");
        } catch (e) {
          if (mounted.current) say(e.message + "\uFF08\u8F93\u5165\u5DF2\u4FDD\u7559\uFF09");
        } finally {
          if (mounted.current) wait(false);
        }
      }
      return /* @__PURE__ */ React.createElement("section", { className: "reviewDivider" }, /* @__PURE__ */ React.createElement("div", { className: "row spread" }, /* @__PURE__ */ React.createElement("b", null, "\u4EBA\u5DE5\u89C6\u89C9\u5206 \xB7 0\u2013100"), item.review?.score != null && /* @__PURE__ */ React.createElement("span", { className: "pill" }, "\u5DF2\u5B58 ", fmt(item.review.score), " \u5206")), /* @__PURE__ */ React.createElement("small", null, "\u72EC\u7ACB\u4EBA\u5DE5\u8BB0\u5F55\uFF0C\u4E0D\u5E76\u5165\u81EA\u52A8\u80FD\u529B\u5F97\u5206\u3002\u672A\u4FDD\u5B58\u8349\u7A3F\u4EC5\u672C\u6B21\u9875\u9762\u4F1A\u8BDD\u4FDD\u7559\uFF0C\u5237\u65B0\u9875\u9762\u4F1A\u6E05\u9664\u3002"), changed && /* @__PURE__ */ React.createElement("div", { className: "notice" }, /* @__PURE__ */ React.createElement("b", { className: "bad" }, "\u53C2\u8003\u56FE\u5DF2\u53D8\u5316"), /* @__PURE__ */ React.createElement("p", null, item.review?.score != null ? "\u539F\u8BC4\u5206\u4F9D\u636E\uFF1A" + (item.review.referenceName || "\u65E0\u53C2\u8003\u56FE") : "\u672C\u5730\u672A\u4FDD\u5B58\u8F93\u5165\u6240\u4F9D\u636E\u7684\u53C2\u8003\u56FE\u5DF2\u53D8\u5316", "\u3002\u5F53\u524D\uFF1A", reference?.name || "\u65E0\u53C2\u8003\u56FE", "\u3002\u539F\u8BC4\u5206\u6CA1\u6709\u6309\u65B0\u56FE\u81EA\u52A8\u91CD\u6807\u3002"), /* @__PURE__ */ React.createElement("label", { className: "check" }, /* @__PURE__ */ React.createElement("input", { type: "checkbox", checked: ack, disabled: busy, onChange: (e) => acknowledge(e.target.checked) }), "\u6211\u5DF2\u6309\u5F53\u524D\u53C2\u8003\u56FE\u91CD\u65B0\u4EBA\u5DE5\u5BF9\u6BD4\uFF0C\u4FDD\u5B58\u4E3A\u65B0\u7248\u672C\u3002")), !referenceReady && /* @__PURE__ */ React.createElement("p", { className: "bad" }, "\u9898\u5E93\u53C2\u8003\u56FE\u4E0E\u5F53\u524D\u753B\u9762\u4E0D\u540C\uFF0C\u6B63\u5728\u5237\u65B0\uFF1B\u6682\u4E0D\u53EF\u4FDD\u5B58\u3002"), conflict && /* @__PURE__ */ React.createElement("p", { className: "bad" }, "\u6B64\u8BC4\u5206\u5DF2\u6709\u66F4\u65B0\u3002\u4F60\u7684\u8F93\u5165\u5DF2\u4FDD\u7559\uFF1B\u4FDD\u5B58\u5C06\u68C0\u67E5\u7248\u672C\uFF0C\u907F\u514D\u8986\u76D6\u4ED6\u4EBA\u4FEE\u6539\u3002"), /* @__PURE__ */ React.createElement("div", { className: "grid" }, /* @__PURE__ */ React.createElement("label", null, "\u4EBA\u5DE5\u5206\u6570", /* @__PURE__ */ React.createElement("input", { type: "number", min: "0", max: "100", step: "any", value: draft.score, disabled: busy, onChange: (e) => update("score", e.target.value), placeholder: "0\u2013100" }))), /* @__PURE__ */ React.createElement("label", null, "\u4EBA\u5DE5\u5907\u6CE8 \xB7 ", draft.note.length, "/1000", /* @__PURE__ */ React.createElement("textarea", { maxLength: 1e3, value: draft.note, disabled: busy, onChange: (e) => update("note", e.target.value), placeholder: "\u8BB0\u5F55\u76F8\u4F3C\u5EA6\u3001\u6784\u56FE\u3001\u7EC6\u8282\u6216\u52A8\u6548\u5DEE\u5F02" })), /* @__PURE__ */ React.createElement("div", { className: "row" }, /* @__PURE__ */ React.createElement("button", { type: "button", className: "primary", disabled: busy || !referenceReady || changed && !ack || conflict, onClick: () => save() }, busy ? "\u4FDD\u5B58\u4E2D\u2026" : "\u4FDD\u5B58\u4EBA\u5DE5\u8BC4\u5206"), item.review?.score != null && /* @__PURE__ */ React.createElement("button", { type: "button", disabled: busy || !referenceReady || conflict, onClick: () => {
        if (window.confirm("\u6E05\u9664\u6B64\u4F5C\u54C1\u7684\u4EBA\u5DE5\u5206\u6570\u548C\u5907\u6CE8\uFF1F\u539F\u81EA\u52A8\u5206\u6570\u4E0D\u53D7\u5F71\u54CD\u3002")) save(true);
      } }, "\u6E05\u9664"), (dirty || conflict) && /* @__PURE__ */ React.createElement("button", { type: "button", disabled: busy, onClick: () => {
        if (window.confirm("\u653E\u5F03\u672C\u5730\u672A\u4FDD\u5B58\u8F93\u5165\uFF0C\u8BFB\u53D6\u6700\u65B0\u5DF2\u5B58\u8BC4\u5206\uFF1F")) {
          reviewDraftCache.delete(item.id);
          setDraft(reviewDraft(item.review, currentRef));
          setDirty(false);
          say("");
          acknowledge(false);
        }
      } }, "\u91CD\u7F6E\u8F93\u5165")), message && /* @__PURE__ */ React.createElement("div", { className: "reviewStatus", role: "status" }, message), item.review?.score != null && /* @__PURE__ */ React.createElement("small", null, "\u8BC4\u5206\u4FDD\u5B58\u4E8E ", date(item.review.at), " \xB7 \u7248\u672C ", item.review.revision));
    }
    function VisualReview({ item, reference, referenceReady, c, onNotice, onVisualChange, go }) {
      const [confirm, setConfirm] = state(false), [pending, wait] = state(false), [error, say] = state(""), [queued, setQueued] = state(false), lock = useRef(false), mounted = useRef(true), confirmed = useRef(""), review = item.visualReview, busy = !!item.visualBusy || (c.visualBusy || []).includes(item.id), valid = review?.score != null && !review.stale, ready = !!(c.scorer?.url && c.scorer?.model && reference && referenceReady), hasSvg = /<svg\b[\s\S]*?<\/svg\s*>/i.test(item.raw || "");
      useEffect(() => {
        mounted.current = true;
        return () => {
          mounted.current = false;
        };
      }, []);
      useEffect(() => {
        if (!busy) setQueued(false);
      }, [busy, review?.revision, c.visualJob?.done, c.visualJob?.busy]);
      const context = JSON.stringify([c.rev, c.scorer, reference?.id, item.id]);
      useEffect(() => {
        setConfirm(false);
        confirmed.current = "";
      }, [context, referenceReady]);
      async function score() {
        if (lock.current || busy || queued || !ready || !confirm || confirmed.current !== context) return;
        lock.current = true;
        wait(true);
        say("");
        try {
          await api({ op: "scoreVisual", id: item.id, rev: c.rev, data: { run: item.run, model: item.model, question: item.q.id, sample: item.i, force: !!review, referenceId: reference.id } });
          if (mounted.current) {
            setQueued(true);
            setConfirm(false);
            onNotice("\u89C6\u89C9\u8BC4\u5206\u5DF2\u6392\u961F\uFF1B\u5B8C\u6210\u540E\u81EA\u52A8\u66F4\u65B0\uFF0C\u4E0D\u4F1A\u6539\u53D8\u4EBA\u5DE5\u5206\u6216\u6587\u672C\u5206\u3002");
            onVisualChange();
          }
        } catch (e) {
          if (mounted.current) say(e.message);
        } finally {
          lock.current = false;
          if (mounted.current) wait(false);
        }
      }
      return /* @__PURE__ */ React.createElement("section", { className: "visualReview" }, /* @__PURE__ */ React.createElement("div", { className: "row spread" }, /* @__PURE__ */ React.createElement("b", null, "\u81EA\u52A8\u89C6\u89C9\u76F8\u4F3C\u5EA6"), review?.score != null && /* @__PURE__ */ React.createElement("span", { className: "visualScore" }, fmt(review.score), /* @__PURE__ */ React.createElement("small", null, " / 100"))), review?.score != null ? /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("small", null, review.stale ? "\u65E7\u7248\u672C\u8BC4\u5206 \xB7 \u4E0D\u8FDB\u5165\u5F53\u524D\u8D8B\u52BF" : "\u5F53\u524D\u57FA\u51C6\u6709\u6548\u8BC4\u5206", " \xB7 ", review.referenceName || "\u53C2\u8003\u56FE", " \xB7 ", review.scorerName || review.scorerModel), review.stale && /* @__PURE__ */ React.createElement("p", { className: "bad" }, "\u53C2\u8003\u56FE\u6216\u8BC4\u5206\u5668\u5DF2\u53D8\u66F4\uFF1B\u8BF7\u91CD\u65B0\u8BC4\u5206\uFF0C\u4E0D\u6CBF\u7528\u65E7\u5206\u6BD4\u8F83\u3002"), /* @__PURE__ */ React.createElement("details", null, /* @__PURE__ */ React.createElement("summary", null, "\u8BC4\u5206\u7406\u7531\u4E0E\u7248\u672C"), /* @__PURE__ */ React.createElement("p", null, review.reason || "\u672A\u8FD4\u56DE\u7406\u7531"), /* @__PURE__ */ React.createElement("small", null, date(review.at), " \xB7 \u8BC4\u5206\u5668 ", review.scorerModel, " \xB7 \u89C4\u5219 ", review.rubricVersion, " \xB7 \u8BB0\u5F55\u7248\u672C ", review.revision))) : /* @__PURE__ */ React.createElement("small", null, "\u5C1A\u65E0\u6709\u6548\u81EA\u52A8\u89C6\u89C9\u8BC4\u5206\uFF1B\u672A\u8BC4\u5206\u4E0D\u662F 0 \u5206\u3002"), review?.error && /* @__PURE__ */ React.createElement("p", { className: "bad" }, "\u6700\u8FD1\u8BC4\u5206\u5931\u8D25\uFF1A", review.error, valid ? "\uFF1B\u4E0A\u6B21\u6709\u6548\u5206\u4ECD\u4FDD\u7559\uFF0C\u4E0D\u8BA1\u4E3A 0 \u5206\u3002" : "\uFF1B\u672A\u4EA7\u751F\u65B0\u5206\u3002"), !hasSvg ? /* @__PURE__ */ React.createElement("small", null, "\u672A\u627E\u5230\u5B8C\u6574 SVG\uFF0C\u6682\u4E0D\u53EF\u8BC4\u5206\u3002") : !c.scorer?.url || !c.scorer?.model ? /* @__PURE__ */ React.createElement("button", { type: "button", onClick: () => go("scorer") }, "\u914D\u7F6E\u89C6\u89C9\u8BC4\u5206\u4F9B\u5E94\u5546") : !reference ? /* @__PURE__ */ React.createElement("small", null, "\u6B64\u9898\u8FD8\u6CA1\u6709\u53C2\u8003\u56FE\uFF0C\u8BF7\u5148\u5728\u9898\u5E93\u4E0A\u4F20\u3002") : !referenceReady ? /* @__PURE__ */ React.createElement("small", null, "\u6B63\u5728\u540C\u6B65\u5F53\u524D\u53C2\u8003\u56FE\u2026") : busy || queued ? /* @__PURE__ */ React.createElement("small", { role: "status" }, "\u89C6\u89C9\u8BC4\u5206\u5DF2\u6392\u961F / \u8FDB\u884C\u4E2D\uFF0C\u5B8C\u6210\u540E\u81EA\u52A8\u5237\u65B0\u2026") : confirm ? /* @__PURE__ */ React.createElement("div", { className: "scoreConsent stack" }, /* @__PURE__ */ React.createElement("p", null, "\u786E\u8BA4\u5C06\u672C\u5F20\u4F5C\u54C1\u9759\u6001\u56FE\u3001\u57FA\u51C6\u56FE\u4E0E\u9898\u76EE\u53D1\u7ED9 ", c.scorer.name || c.scorer.model, "\uFF0C\u5E76\u4EA7\u751F\u8BC4\u5206\u8D39\u7528\uFF1F", review ? "\u91CD\u65B0\u8BC4\u5206\u5C06\u4FDD\u5B58\u65B0\u7248\u672C\u3002" : ""), /* @__PURE__ */ React.createElement("div", { className: "row" }, /* @__PURE__ */ React.createElement("button", { type: "button", disabled: pending, onClick: score }, pending ? "\u63D0\u4EA4\u4E2D\u2026" : "\u786E\u8BA4\u5916\u53D1\u5E76\u8BC4\u5206"), /* @__PURE__ */ React.createElement("button", { type: "button", disabled: pending, onClick: () => setConfirm(false) }, "\u53D6\u6D88"))) : /* @__PURE__ */ React.createElement("button", { type: "button", disabled: pending || !!c.visualJob?.busy, onClick: () => {
        confirmed.current = context;
        setConfirm(true);
      } }, review ? "\u91CD\u65B0\u81EA\u52A8\u8BC4\u5206\uFF08\u8BA1\u8D39\uFF09" : "\u81EA\u52A8\u89C6\u89C9\u8BC4\u5206\uFF08\u8BA1\u8D39\uFF09"), error && /* @__PURE__ */ React.createElement("p", { role: "alert", className: "bad" }, error));
    }
    function Artwork({ item, reference, referenceReady, manualReferenceReady, onSaved, onNotice, onDelete, deletePending, c, go, onVisualChange }) {
      const identity = typeof item.identity === "string" ? item.identity : JSON.stringify(item.identity ?? "\u672A\u8BB0\u5F55");
      return /* @__PURE__ */ React.createElement("div", { className: "box artCard" }, /* @__PURE__ */ React.createElement("div", null, /* @__PURE__ */ React.createElement("b", null, item.label || item.model, " \xB7 \u91C7\u6837 #", item.i), /* @__PURE__ */ React.createElement("p", null, date(item.at)), /* @__PURE__ */ React.createElement("small", null, item.taskName || item.task, " \xB7 ", item.ms ?? "\u2014", " ms \xB7 ", fmt(item.tokens), " Token")), item.error && /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("div", { className: "notice bad", role: "status" }, "\u6267\u884C\u5931\u8D25\uFF1A", item.error), item.fullyFailed ? /* @__PURE__ */ React.createElement(DeleteFailedRun, { id: item.run, at: item.at, onDelete, disabled: deletePending, artwork: true }) : /* @__PURE__ */ React.createElement("small", null, "\u672C\u8F6E\u542B\u6210\u529F\u6837\u672C\u6216\u672A\u786E\u8BA4\u6574\u8F6E\u5931\u8D25\uFF0C\u4E0D\u80FD\u6574\u8F6E\u5220\u9664\uFF1B\u4FDD\u7559\u6210\u529F\u7ED3\u679C\u3002")), item.raw ? /* @__PURE__ */ React.createElement(Answer, { a: item, q: item.q, compact: true }) : /* @__PURE__ */ React.createElement("div", { className: "noArtwork" }, item.error ? "\u672C\u6B21\u6267\u884C\u5931\u8D25\uFF0C\u65E0\u53EF\u9884\u89C8\u4F5C\u54C1" : "\u6B64\u6837\u672C\u65E0\u4F5C\u54C1\u8BB0\u5F55 / \u65E0\u56DE\u7B54\u5185\u5BB9"), !item.error && item.raw && /* @__PURE__ */ React.createElement(VisualReview, { ...{ item, reference, referenceReady, c, onNotice, onVisualChange, go } }), /* @__PURE__ */ React.createElement("details", null, /* @__PURE__ */ React.createElement("summary", null, "\u6267\u884C\u53C2\u6570 / \u8EAB\u4EFD / \u539F\u6587\u672C\u5206"), item.returned && /* @__PURE__ */ React.createElement("p", null, "\u4F9B\u5E94\u5546\u8FD4\u56DE\u6A21\u578B\uFF1A", item.returned), /* @__PURE__ */ React.createElement("code", null, identity), /* @__PURE__ */ React.createElement("p", null, item.source || "\u5386\u53F2\u6267\u884C", item.params ? ` \xB7 \u6E29\u5EA6 ${item.params.temperature ?? "\u2014"} / Top P ${item.params.top_p ?? "\u2014"} / \u8F93\u51FA\u4E0A\u9650 ${item.params.max_tokens ?? "\u2014"}` : " \xB7 \u5386\u53F2\u53C2\u6570\u672A\u8BB0\u5F55"), /* @__PURE__ */ React.createElement("code", null, item.params ? JSON.stringify(item.params, null, 2) : ""), /* @__PURE__ */ React.createElement("p", null, "\u539F\u6587\u672C\u81EA\u52A8\u5206\uFF1A", fmt(item.score), " \xB7 ", item.reason || "\u65E0\u6807\u51C6\u7B54\u6848\u65F6\u4E0D\u8BA1\u5206")), !item.error && item.raw && /* @__PURE__ */ React.createElement("details", null, /* @__PURE__ */ React.createElement("summary", null, "\u4EBA\u5DE5\u8BC4\u5206\uFF08\u5907\u7528\uFF09", item.review?.score != null ? " \xB7 " + fmt(item.review.score) + " \u5206" : ""), /* @__PURE__ */ React.createElement(ManualReview, { ...{ item, reference, referenceReady: manualReferenceReady, onSaved, onNotice } })));
    }
    function BatchVisual({ items, c, referenceReady, hasReference, referenceId, onChange, go }) {
      const [confirm, setConfirm] = state(false), [pending, wait] = state(false), [message, say] = state(""), lock = useRef(false), eligible = visualCandidates(items, c.visualBusy || []), ids = eligible.map((a) => a.id).join("|"), snapshot = useRef(""), configured = !!(c.scorer?.url && c.scorer?.model), busy = !!c.visualJob?.busy;
      const context = JSON.stringify([ids, c.rev, c.scorer, referenceId]);
      useEffect(() => {
        setConfirm(false);
        snapshot.current = "";
      }, [context, referenceReady]);
      async function score() {
        if (lock.current || !confirm || snapshot.current !== context || !eligible.length || busy) return;
        lock.current = true;
        wait(true);
        say("");
        try {
          const result = await api({ op: "scoreVisualBatch", rev: c.rev, data: { items: eligible.map((a) => ({ id: a.id, run: a.run, model: a.model, question: a.q.id, sample: a.i })), force: false, referenceId } });
          setConfirm(false);
          say(`\u5DF2\u63D0\u4EA4 ${result.total ?? eligible.length} \u5F20\uFF0C\u8DF3\u8FC7 ${result.skipped ?? 0} \u5F20\uFF1B\u8BC4\u5206\u5B8C\u6210\u540E\u81EA\u52A8\u66F4\u65B0\u3002`);
          onChange();
        } catch (e) {
          say(e.message);
        } finally {
          lock.current = false;
          wait(false);
        }
      }
      return /* @__PURE__ */ React.createElement("section", { className: "reviewDivider" }, /* @__PURE__ */ React.createElement("div", { className: "row spread" }, /* @__PURE__ */ React.createElement("div", null, /* @__PURE__ */ React.createElement("b", null, "\u4E3A\u65E7\u4F5C\u54C1\u8865\u505A\u81EA\u52A8\u89C6\u89C9\u8BC4\u5206"), /* @__PURE__ */ React.createElement("p", null, "\u4EC5\u5BF9\u5F53\u524D\u7B5B\u9009\u5DF2\u52A0\u8F7D\u4F5C\u54C1\u4E2D\u6700\u65B0\u7684 ", eligible.length, " \u5F20\u5F85\u8BC4\u6210\u529F SVG \u5916\u53D1\uFF0C\u5355\u6B21\u6700\u591A 48 \u5F20\uFF1B\u4E0D\u91CD\u590D\u5F53\u524D\u6709\u6548\u5206\u3001\u4E0D\u53D1\u9001\u5931\u8D25\u8BB0\u5F55\u3002\u66F4\u591A\u6837\u672C\u53EF\u5206\u6279\u8865\u8BC4\u6216\u7EE7\u7EED\u52A0\u8F7D\u3002")), !configured ? /* @__PURE__ */ React.createElement("button", { type: "button", onClick: () => go("scorer") }, "\u914D\u7F6E\u72EC\u7ACB\u8BC4\u5206\u4F9B\u5E94\u5546") : /* @__PURE__ */ React.createElement("button", { type: "button", disabled: pending || busy || !referenceReady || !hasReference || !eligible.length, onClick: () => {
        snapshot.current = context;
        setConfirm(true);
        say("");
      } }, "\u8865\u8BC4\u8FD9 ", eligible.length, " \u5F20\uFF08\u8BA1\u8D39\uFF09")), !hasReference && /* @__PURE__ */ React.createElement("small", null, "\u5148\u4E3A\u5F53\u524D\u9898\u76EE\u4E0A\u4F20\u53C2\u8003\u56FE\uFF0C\u624D\u80FD\u81EA\u52A8\u5BF9\u6BD4\u3002"), confirm && /* @__PURE__ */ React.createElement("div", { className: "scoreConsent stack" }, /* @__PURE__ */ React.createElement("b", null, "\u786E\u8BA4\u5916\u53D1\u8FD9 ", eligible.length, " \u5F20\u4F5C\u54C1\u5E76\u8BA1\u8D39\uFF1F"), /* @__PURE__ */ React.createElement("p", null, disclosure, " \u63A5\u6536\u65B9\uFF1A", c.scorer?.name || c.scorer?.model, "\u3002"), /* @__PURE__ */ React.createElement("div", { className: "row" }, /* @__PURE__ */ React.createElement("button", { type: "button", disabled: pending || busy || snapshot.current !== context, onClick: score }, pending ? "\u63D0\u4EA4\u4E2D\u2026" : "\u786E\u8BA4\u5916\u53D1\u5E76\u8865\u8BC4"), /* @__PURE__ */ React.createElement("button", { type: "button", disabled: pending, onClick: () => setConfirm(false) }, "\u53D6\u6D88"))), c.visualJob && /* @__PURE__ */ React.createElement("small", { role: "status" }, c.visualJob.busy ? "\u89C6\u89C9\u8BC4\u5206\u8FDB\u884C\u4E2D" : "\u6700\u8FD1\u89C6\u89C9\u8BC4\u5206", "\uFF1A", c.visualJob.done, "/", c.visualJob.total, "\uFF0C\u5931\u8D25 ", c.visualJob.failed, "\u3002", c.visualJob.message), message && /* @__PURE__ */ React.createElement("p", { role: "status" }, message));
    }
    function Gallery({ c, go, failureMode, onDelete, deletePending, deletedRunIds, full = false }) {
      const svgQuestions = c.questions.filter((q) => q.format === "svg" || /svg/i.test(q.prompt || "")), initialTask = c.history[0]?.task || c.tasks[0]?.id || "", initialIds = c.tasks.find((t) => t.id === initialTask)?.questions || [], [task, setTask] = state(initialTask), [question, setQuestion] = state(() => svgQuestions.find((q) => initialIds.includes(q.id))?.id || svgQuestions[0]?.id || ""), [model, setModel] = state(""), [from, setFrom] = state(""), [to, setTo] = state(""), [feed, setFeed] = state({ key: "", items: [], total: 0, nextCursor: null, reference: null, question: null, zone: "" }), [loading, load] = state(false), [error, say] = state(""), [toast, notify] = state(""), [referencePreview, setReferencePreview] = state(""), [reload, refresh] = state(0), request = useRef(0), feedRef = useRef(feed), toastTimer = useRef(null);
      feedRef.current = feed;
      const board = useRef(null), resetBoard = useRef(true), lastBoardKey = useRef(""), currentQuestion = c.questions.find((q) => q.id === question), referenceId = currentQuestion?.reference?.id ?? null, historyKey = galleryRevision(c.history, c.visualBusy || [], c.visualJob) + ":" + (c.visualRevision ?? ""), query = { task, question, model, status: failureMode, order: "desc", from: from ? +new Date(from) : void 0, to: to ? +new Date(to) + 59999 : void 0 }, key = JSON.stringify(query), deletionRevision = deletedRunIds.length, countsStale = feed.key === key && (feed.deletionRevision ?? 0) !== deletionRevision, invalidRange = !!(from && to && query.from > query.to), taskOptions = [...new Map([...c.history.slice().reverse().map((r) => [r.task, r.name]), ...c.tasks.map((t) => [t.id, t.name])])], modelOptions = [...new Map([...c.history.flatMap((r) => r.stats.map((s) => [s.id, s.label])), ...c.models.map((m) => [m.id, label(m)])])], referenceReady = feed.key === key && !loading && (feed.reference?.id ?? null) === referenceId;
      useEffect(() => {
        if (question && !svgQuestions.some((q) => q.id === question)) {
          setQuestion(svgQuestions[0]?.id || "");
          return;
        }
        if (!question && svgQuestions.length) setQuestion(svgQuestions.find((q) => c.tasks.find((t) => t.id === task)?.questions.includes(q.id))?.id || svgQuestions[0].id);
      }, [question, svgQuestions.map((q) => q.id).join("|"), task]);
      useEffect(() => () => {
        request.current++;
        clearTimeout(toastTimer.current);
      }, []);
      useEffect(() => {
        if (feed.key !== key) return;
        if (lastBoardKey.current !== key || resetBoard.current) {
          if (board.current) board.current.scrollLeft = 0;
          lastBoardKey.current = key;
          resetBoard.current = false;
        }
      }, [feed, key]);
      useEffect(() => {
        const n = ++request.current;
        let live = true;
        if (!question || invalidRange) {
          load(false);
          return;
        }
        const previous = feedRef.current, keep = previous.key === key, target = keep ? previous.nextCursor == null ? Infinity : Math.max(48, previous.items.length) : 48;
        load(true);
        say("");
        if (!keep) setFeed({ key, deletionRevision, items: [], total: 0, nextCursor: null, reference: null, question: null, zone: "" });
        (async () => {
          try {
            let cursor = 0, items2 = [], response, range = { ...query };
            do {
              response = await api({ op: "gallery", data: { ...range, cursor, limit: 48 } });
              range = { ...query, from: response.from, to: response.to };
              if (!live || n !== request.current) return;
              items2.push(...response.items || []);
              const next = response.nextCursor;
              if (next == null || next === cursor || items2.length >= target) break;
              cursor = next;
            } while (true);
            if (live && n === request.current) setFeed({ key, deletionRevision, items: [...new Map(items2.map((a) => [a.id, a])).values()], total: response.total, matchedTotal: response.matchedTotal, failedTotal: response.failedTotal, nextCursor: response.nextCursor, reference: response.reference, question: response.question, zone: response.zone, range: { from: response.from, to: response.to } });
          } catch (e) {
            if (live && n === request.current) say(e.message);
          } finally {
            if (live && n === request.current) load(false);
          }
        })();
        return () => {
          live = false;
        };
      }, [key, historyKey, referenceId, reload, deletionRevision]);
      async function more() {
        const old = feedRef.current;
        if (loading || old.key !== key || old.nextCursor == null || (old.deletionRevision ?? 0) !== deletionRevision) return;
        const n = ++request.current;
        load(true);
        say("");
        try {
          const a = await api({ op: "gallery", data: { ...query, ...old.range, cursor: old.nextCursor, limit: 48 } });
          if (n === request.current) setFeed((prev) => prev.key !== key ? prev : { ...prev, items: [...new Map([...prev.items, ...a.items || []].map((x) => [x.id, x])).values()], total: a.total, matchedTotal: a.matchedTotal, failedTotal: a.failedTotal, nextCursor: a.nextCursor, reference: a.reference, question: a.question, zone: a.zone });
        } catch (e) {
          if (n === request.current) say(e.message);
        } finally {
          if (n === request.current) load(false);
        }
      }
      function notice(text) {
        notify(text);
        clearTimeout(toastTimer.current);
        toastTimer.current = setTimeout(() => notify(""), 4500);
      }
      function saved(id, review) {
        setFeed((f) => ({ ...f, items: f.items.map((a) => a.id === id ? { ...a, review } : a) }));
      }
      function refreshLatest() {
        resetBoard.current = true;
        refresh((n) => n + 1);
      }
      function shortcut(days) {
        resetBoard.current = true;
        if (days === 1) {
          setFrom("");
          setTo("");
          refresh((n) => n + 1);
          return;
        }
        const d = new Date(Date.now() - days * 864e5);
        d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
        setFrom(d.toISOString().slice(0, 16));
        setTo("");
      }
      function changeTask(id) {
        setTask(id);
        const ids = c.tasks.find((t) => t.id === id)?.questions;
        if (ids?.length && !ids.includes(question)) setQuestion(svgQuestions.find((q) => ids.includes(q.id))?.id || svgQuestions[0]?.id || "");
      }
      const items = feed.key === key && !invalidRange ? feed.items.filter((item) => !deletedRunIds.includes(item.run)) : [], models = model ? [model] : [.../* @__PURE__ */ new Set([...c.tasks.find((t) => t.id === task)?.models || [], ...items.map((a) => a.model)])], modelName = (id) => modelOptions.find(([m]) => m === id)?.[1] || items.find((a) => a.model === id)?.label || id, buckets = /* @__PURE__ */ new Map();
      for (const item of items) {
        const d = new Date(item.at), hour = [d.getFullYear(), d.getMonth() + 1, d.getDate(), d.getHours(), d.getTimezoneOffset()].join(":");
        if (!buckets.has(hour)) buckets.set(hour, { id: hour, at: item.at, items: [] });
        buckets.get(hour).items.push(item);
      }
      const hours = [...buckets.values()].sort((a, b) => b.at - a.at), columns = [];
      for (let i = 0; i < hours.length; i++) {
        const h = hours[i], prev = hours[i - 1], gap = prev ? Math.round((new Date(prev.at).setMinutes(0, 0, 0) - new Date(h.at).setMinutes(0, 0, 0)) / 36e5) - 1 : 0;
        if (gap > 0) columns.push({ gap, from: prev.at, to: h.at, id: "gap" + h.id });
        columns.push(h);
      }
      return /* @__PURE__ */ React.createElement("section", { className: "box stack", "aria-label": "\u6309\u5C0F\u65F6\u7684 SVG \u4F5C\u54C1\u5899" }, /* @__PURE__ */ React.createElement("div", { className: "row spread" }, /* @__PURE__ */ React.createElement("div", null, /* @__PURE__ */ React.createElement("h2", null, "SVG \u5C0F\u65F6\u4F5C\u54C1\u5899"), /* @__PURE__ */ React.createElement("p", null, "100 \u5206\u53C2\u8003\u56FE\u72EC\u7ACB\u5E38\u9A7B\u5DE6\u4FA7\uFF0C\u7A84\u5C4F\u79FB\u5230\u4F5C\u54C1\u533A\u4E0A\u65B9\uFF1B\u6700\u65B0\u5C0F\u65F6\u4ECE\u4F5C\u54C1\u533A\u6700\u5DE6\u5F00\u59CB\u3002\u6A2A\u5411\u770B\u66F4\u65E9\u5C0F\u65F6\uFF0C\u6BCF\u5C0F\u65F6\u72EC\u7ACB\u5411\u4E0B\u6D4F\u89C8\u5168\u90E8\u5DF2\u52A0\u8F7D\u6837\u672C\u3002\u8BE6\u60C5\u548C\u4EBA\u5DE5\u8BC4\u5206\u9ED8\u8BA4\u6298\u53E0\u3002")), /* @__PURE__ */ React.createElement("div", { className: "row" }, !full && /* @__PURE__ */ React.createElement("button", { type: "button", onClick: () => go("gallery") }, "\u5C55\u5F00\u4F5C\u54C1\u5899"), /* @__PURE__ */ React.createElement("button", { type: "button", disabled: loading || !question || invalidRange, onClick: refreshLatest }, loading ? "\u6B63\u5728\u52A0\u8F7D\u2026" : "\u5237\u65B0\u4F5C\u54C1"))), /* @__PURE__ */ React.createElement("div", { className: "galleryFilters" }, /* @__PURE__ */ React.createElement("label", null, "\u4EFB\u52A1", /* @__PURE__ */ React.createElement("select", { value: task, onChange: (e) => changeTask(e.target.value) }, /* @__PURE__ */ React.createElement("option", { value: "" }, "\u5168\u90E8\u4EFB\u52A1"), taskOptions.map(([id, name]) => /* @__PURE__ */ React.createElement("option", { value: id, key: id }, name)))), /* @__PURE__ */ React.createElement("label", null, "SVG \u9898\u76EE", /* @__PURE__ */ React.createElement("select", { value: question, onChange: (e) => setQuestion(e.target.value) }, !svgQuestions.length && /* @__PURE__ */ React.createElement("option", { value: "" }, "\u6682\u65E0 SVG \u9898\u76EE"), svgQuestions.map((q) => /* @__PURE__ */ React.createElement("option", { value: q.id, key: q.id }, q.category, " \xB7 ", q.prompt.slice(0, 58))))), /* @__PURE__ */ React.createElement("label", null, "\u6A21\u578B", /* @__PURE__ */ React.createElement("select", { value: model, onChange: (e) => setModel(e.target.value) }, /* @__PURE__ */ React.createElement("option", { value: "" }, "\u5168\u90E8\u6A21\u578B\u4E0E\u91C7\u6837"), modelOptions.map(([id, name]) => /* @__PURE__ */ React.createElement("option", { value: id, key: id }, name)))), /* @__PURE__ */ React.createElement("label", null, "\u8D77\u59CB\u65E5\u671F / \u65F6\u95F4", /* @__PURE__ */ React.createElement("input", { type: "datetime-local", value: from, onChange: (e) => setFrom(e.target.value) })), /* @__PURE__ */ React.createElement("label", null, "\u7ED3\u675F\u65E5\u671F / \u65F6\u95F4", /* @__PURE__ */ React.createElement("input", { type: "datetime-local", value: to, onChange: (e) => setTo(e.target.value) }))), /* @__PURE__ */ React.createElement("div", { className: "row" }, /* @__PURE__ */ React.createElement("button", { type: "button", onClick: () => shortcut(1) }, "\u6700\u8FD1 24 \u5C0F\u65F6"), /* @__PURE__ */ React.createElement("button", { type: "button", onClick: () => shortcut(3) }, "\u6700\u8FD1 3 \u5929\u81F3\u4ECA"), /* @__PURE__ */ React.createElement("button", { type: "button", onClick: () => shortcut(7) }, "\u6700\u8FD1 7 \u5929\u81F3\u4ECA"), /* @__PURE__ */ React.createElement("small", null, !from && !to ? "\u9ED8\u8BA4\u6EDA\u52A8\u663E\u793A\u6700\u8FD1 24 \u5C0F\u65F6\uFF1B\u65B0\u6267\u884C\u5B8C\u6210\u540E\u81EA\u52A8\u66F4\u65B0\u3002" : !to ? "\u7ED3\u675F\u65F6\u95F4\u7559\u7A7A = \u6BCF\u6B21\u5237\u65B0\u65F6\u7684\u5F53\u524D\u65F6\u95F4\u3002" : "\u5DF2\u4F7F\u7528\u81EA\u5B9A\u4E49\u65E5\u671F\u8303\u56F4\u3002")), /* @__PURE__ */ React.createElement("small", null, "\u7B5B\u9009\u4E0E\u4F5C\u54C1\u65F6\u95F4\u6309\u6D4F\u89C8\u5668\u672C\u5730\u65F6\u533A\u663E\u793A\uFF08", Intl.DateTimeFormat().resolvedOptions().timeZone, "\uFF09\uFF1B\u4EFB\u52A1\u65F6\u533A\uFF1A", feed.zone || c.zone, "\u3002\u4F5C\u54C1\u6309\u5B9E\u9645\u6267\u884C\u65F6\u95F4\u5012\u5E8F\uFF0C\u7B2C\u4E00\u9875\u4ECE\u6700\u65B0 48 \u4E2A\u7B26\u5408\u6761\u4EF6\u7684\u6837\u672C\u5F00\u59CB\uFF1B\u4E0D\u5408\u5E76\u540C\u5C0F\u65F6\u591A\u6B21\u6267\u884C\u3002\u81EA\u52A8\u66F4\u65B0\u4E0D\u4F1A\u5F3A\u5236\u8DF3\u56DE\u5DE6\u4FA7\uFF0C\u624B\u52A8\u5237\u65B0\u4F1A\u56DE\u5230\u6700\u65B0\u3002"), invalidRange && /* @__PURE__ */ React.createElement("p", { className: "bad", role: "alert" }, "\u7ED3\u675F\u65F6\u95F4\u4E0D\u80FD\u65E9\u4E8E\u8D77\u59CB\u65F6\u95F4\u3002"), error && /* @__PURE__ */ React.createElement("div", { className: "notice bad", role: "alert" }, "\u52A0\u8F7D\u5931\u8D25\uFF1A", error, "\u3002\u5DF2\u52A0\u8F7D\u4F5C\u54C1\u4E0E\u672A\u4FDD\u5B58\u7684\u8BC4\u5206\u8F93\u5165\u4E0D\u4F1A\u6E05\u9664\u3002", /* @__PURE__ */ React.createElement("button", { type: "button", onClick: () => refresh((n) => n + 1) }, "\u91CD\u8BD5")), !question ? /* @__PURE__ */ React.createElement("div", { className: "empty" }, "\u9898\u5E93\u4E2D\u6682\u65E0 SVG \u9898\u76EE\u3002", /* @__PURE__ */ React.createElement("button", { type: "button", onClick: () => go("questions") }, "\u53BB\u9898\u5E93\u6DFB\u52A0\u9898\u76EE\u4E0E\u53C2\u8003\u56FE")) : /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("div", { className: "galleryLayout" + (full ? " full" : "") }, /* @__PURE__ */ React.createElement("aside", { className: "box galleryReference stack" }, /* @__PURE__ */ React.createElement("div", null, /* @__PURE__ */ React.createElement("h3", null, "\u89C6\u89C9\u53C2\u8003"), /* @__PURE__ */ React.createElement("div", { className: "referenceScore" }, "100 \u5206\u57FA\u51C6"), /* @__PURE__ */ React.createElement("small", null, "\u9759\u6001\u89C6\u89C9\u76F8\u4F3C\u5EA6\u5BF9\u6BD4\u6807\u5C3A")), feed.reference && feed.key === key ? /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement(ReferenceImage, { key: feed.reference.id, asset: feed.reference, onReady: (ok, id) => setReferencePreview(ok ? id : "") }), /* @__PURE__ */ React.createElement("b", null, feed.reference.name)) : loading ? /* @__PURE__ */ React.createElement("p", { role: "status" }, "\u53C2\u8003\u56FE\u52A0\u8F7D\u4E2D\u2026") : /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("div", { className: "noArtwork" }, "\u6B64\u9898\u5C1A\u65E0\u53C2\u8003\u56FE"), /* @__PURE__ */ React.createElement("button", { type: "button", onClick: () => go("questions") }, "\u53BB\u9898\u5E93\u4E0A\u4F20\u53C2\u8003\u56FE")), /* @__PURE__ */ React.createElement("details", null, /* @__PURE__ */ React.createElement("summary", null, "\u5B8C\u6574\u63D0\u793A\u8BCD / \u5916\u53D1\u8BF4\u660E"), /* @__PURE__ */ React.createElement("p", { className: "galleryPrompt" }, feed.question?.prompt || currentQuestion?.prompt), /* @__PURE__ */ React.createElement("small", null, disclosure))), /* @__PURE__ */ React.createElement("div", { ref: board, className: "galleryBoard" + (full ? " full" : ""), tabIndex: 0, "aria-label": "\u53EF\u6A2A\u5411\u6EDA\u52A8\u7684\u5C0F\u65F6\u4F5C\u54C1\uFF0C\u53C2\u8003\u56FE\u72EC\u7ACB\u663E\u793A" }, !hours.length && /* @__PURE__ */ React.createElement("div", { className: "hourColumn box stack" }, /* @__PURE__ */ React.createElement("h3", null, loading ? "\u6B63\u5728\u8BFB\u53D6\u4F5C\u54C1\u2026" : "\u5F53\u524D\u89C6\u56FE\u65E0\u53EF\u663E\u793A\u4F5C\u54C1"), /* @__PURE__ */ React.createElement("div", { className: "noArtwork" }, loading ? "\u6B63\u5728\u8BFB\u53D6\uFF0C\u8BF7\u7A0D\u5019" : invalidRange ? "\u8BF7\u5148\u4FEE\u6B63\u65E5\u671F\u8303\u56F4\u3002" : failureMode === "hide" ? "\u5F53\u524D\u89C6\u56FE\u65E0\u53EF\u663E\u793A\u4F5C\u54C1\uFF0C\u8BF7\u663E\u793A\u5168\u90E8\u67E5\u770B\u5931\u8D25\u8BB0\u5F55\u3002" : failureMode === "only" ? "\u5F53\u524D\u8303\u56F4\u65E0\u5931\u8D25\u4F5C\u54C1\uFF1B\u6210\u529F\u8BB0\u5F55\u4E0D\u5728\u6B64\u89C6\u56FE\u4E2D\u3002" : "\u8BE5\u4EFB\u52A1\u3001\u9898\u76EE\u3001\u6A21\u578B\u4E0E\u65E5\u671F\u8303\u56F4\u5185\uFF0C\u65E0\u53EF\u663E\u793A\u6837\u672C\u3002"), /* @__PURE__ */ React.createElement("p", null, "\u65E0\u53EF\u663E\u793A\u4F5C\u54C1\u4E0D\u4EE3\u8868\u672A\u6267\u884C\u3002\u9690\u85CF\u5931\u8D25\u4EC5\u5F71\u54CD\u663E\u793A\uFF1B\u672C\u9875\u4E0D\u4F1A\u4E3A\u4E86\u663E\u793A\u4F5C\u54C1\u800C\u8C03\u7528\u6A21\u578B\u3002")), columns.map((h) => h.gap ? /* @__PURE__ */ React.createElement("div", { className: "galleryGap", key: h.id }, /* @__PURE__ */ React.createElement("b", null, "\u95F4\u9694\u7EA6 ", h.gap, " \u4E2A\u5C0F\u65F6"), /* @__PURE__ */ React.createElement("p", null, "\u6B64\u65F6\u6BB5\u65E0\u53EF\u663E\u793A\u8BB0\u5F55\uFF08\u53EF\u80FD\u9690\u85CF\u5931\u8D25\uFF09\uFF1B\u4E0D\u4EE3\u8868\u4EFB\u52A1\u672A\u6267\u884C\u3002")) : /* @__PURE__ */ React.createElement("section", { className: "hourColumn", key: h.id }, /* @__PURE__ */ React.createElement("header", { className: "hourHeading" }, /* @__PURE__ */ React.createElement("b", null, new Date(h.at).toLocaleDateString("zh-CN"), " \xB7 ", String(new Date(h.at).getHours()).padStart(2, "0"), ":00\u2013:59"), /* @__PURE__ */ React.createElement("small", null, h.items.length, " \u4E2A\u6837\u672C \xB7 ", new Set(h.items.map((a) => a.model)).size, " \u4E2A\u6A21\u578B \xB7 UTC", new Date(h.at).getTimezoneOffset() <= 0 ? "+" : "\u2212", String(Math.floor(Math.abs(new Date(h.at).getTimezoneOffset()) / 60)).padStart(2, "0"), ":", String(Math.abs(new Date(h.at).getTimezoneOffset()) % 60).padStart(2, "0"))), /* @__PURE__ */ React.createElement("div", { className: "hourItems", tabIndex: 0, "aria-label": date(h.at) + " \u5C0F\u65F6\u5185\u5168\u90E8\u5DF2\u52A0\u8F7D\u6837\u672C" }, h.items.slice().sort((a, b) => b.at - a.at || b.i - a.i).map((item) => /* @__PURE__ */ React.createElement(Artwork, { key: item.id, ...{ item, reference: feed.reference, referenceReady, manualReferenceReady: referenceReady && (!feed.reference || referencePreview === feed.reference.id), onSaved: saved, onNotice: notice, onDelete, deletePending, c, go, onVisualChange: () => refresh((n) => n + 1) } })), models.filter((id) => !h.items.some((a) => a.model === id)).length > 0 && /* @__PURE__ */ React.createElement("details", { className: "box" }, /* @__PURE__ */ React.createElement("summary", null, "\u672C\u5C0F\u65F6\u672A\u663E\u793A\u7684\u6A21\u578B"), models.filter((id) => !h.items.some((a) => a.model === id)).map((id) => /* @__PURE__ */ React.createElement("p", { key: id }, modelName(id), "\uFF1A\u672C\u5C0F\u65F6\u65E0\u53EF\u663E\u793A\u7684\u5DF2\u52A0\u8F7D\u8BB0\u5F55\uFF08\u53EF\u80FD\u9690\u85CF\u5931\u8D25\uFF09")))))))), /* @__PURE__ */ React.createElement(BatchVisual, { items, c, referenceReady, hasReference: !!feed.reference, referenceId: feed.reference?.id, onChange: () => refresh((n) => n + 1), go }), /* @__PURE__ */ React.createElement("div", { className: "row spread" }, /* @__PURE__ */ React.createElement("small", { role: "status" }, countsStale ? "\u8BB0\u5F55\u5DF2\u79FB\u9664\uFF0C\u6570\u91CF\u5F85\u5237\u65B0\u3002" : /* @__PURE__ */ React.createElement(React.Fragment, null, "\u5DF2\u52A0\u8F7D ", items.length, " / ", feed.key === key ? feed.total : 0, " \u4E2A\u53EF\u663E\u793A\u6837\u672C\uFF1B\u5F53\u524D\u4EFB\u52A1\u3001\u9898\u76EE\u3001\u6A21\u578B\u4E0E\u65F6\u95F4\u8303\u56F4\u5171 ", feed.key === key ? feed.matchedTotal ?? 0 : 0, " \u4E2A\u6837\u672C\uFF0C\u5176\u4E2D ", feed.key === key ? feed.failedTotal ?? 0 : 0, " \u4E2A\u5931\u8D25\u3002", feed.nextCursor != null ? "\u66F4\u65E9\u5C0F\u65F6\u6216\u6837\u672C\u8BF7\u7EE7\u7EED\u52A0\u8F7D\uFF0C\u5DF2\u6709\u9875\u4E0D\u4F1A\u4E22\u5931\u3002" : "\u5F53\u524D\u7B5B\u9009\u8BB0\u5F55\u5DF2\u5168\u90E8\u52A0\u8F7D\u3002")), feed.nextCursor != null && !countsStale && /* @__PURE__ */ React.createElement("button", { type: "button", className: "primary", disabled: loading || invalidRange, onClick: more }, loading ? "\u6B63\u5728\u52A0\u8F7D\u2026" : "\u52A0\u8F7D\u66F4\u65E9\u5C0F\u65F6 / \u6837\u672C"))), toast && /* @__PURE__ */ React.createElement("div", { className: "galleryToast", role: "status", "aria-live": "polite" }, toast));
    }
    function Editor({ kind, old, c, save, close, pending }) {
      const [uploading, setUploading] = state(false), [v, set] = state(old ? { ...old, ...kind === "tasks" ? { timeout: old.timeout ?? 600 } : {} } : { models: {}, questions: { rule: "exact", weight: 1 }, tasks: { models: [], questions: [], temperature: 0, top_p: 1, max_tokens: 8192, timeout: 600, mode: "interval", minutes: 60, time: "09:00", samples: 1, threshold: 10, streak: 2 } }[kind]);
      const change = (k, x) => set({ ...v, [k]: x, ...["url", "key", "clear"].includes(k) ? { extra: [] } : {} });
      const field = (k, title, type = "text", hint = "") => /* @__PURE__ */ React.createElement("label", null, title, /* @__PURE__ */ React.createElement("input", { required: type !== "password", type, value: v[k] ?? "", autoComplete: type === "password" ? "new-password" : "off", step: type === "number" ? "any" : void 0, placeholder: hint, onChange: (e) => change(k, type === "number" && e.target.value !== "" ? +e.target.value : e.target.value) }));
      const choice = (k, title, items) => /* @__PURE__ */ React.createElement("label", null, title, /* @__PURE__ */ React.createElement("select", { value: v[k] || "", onChange: (e) => change(k, e.target.value) }, Object.entries(items).map(([id, t]) => /* @__PURE__ */ React.createElement("option", { key: id, value: id }, t))));
      const checks = (k) => /* @__PURE__ */ React.createElement("div", { className: "stack" }, /* @__PURE__ */ React.createElement("b", null, "\u9009\u62E9", names[k], " \xB7 ", v[k].length), !c[k].length && /* @__PURE__ */ React.createElement("p", null, "\u8BF7\u5148\u5728\u300C", tabs[k], "\u300D\u4E2D\u6DFB\u52A0", names[k]), c[k].map((a) => /* @__PURE__ */ React.createElement("label", { key: a.id, className: "row" }, /* @__PURE__ */ React.createElement("input", { type: "checkbox", checked: v[k].includes(a.id), onChange: (e) => set({ ...v, [k]: e.target.checked ? [...v[k], a.id] : v[k].filter((i) => i !== a.id), control: a.id === v.control ? "" : v.control }) }), /* @__PURE__ */ React.createElement("span", { className: "fill clip" }, k === "models" ? label(a) : a.category + " \xB7 " + a.prompt))));
      return /* @__PURE__ */ React.createElement("form", { className: "box stack", onSubmit: (e) => {
        e.preventDefault();
        if (!pending && !uploading) save(v);
      } }, /* @__PURE__ */ React.createElement("div", { className: "row spread" }, /* @__PURE__ */ React.createElement("h2", null, old ? "\u7F16\u8F91" : "\u6DFB\u52A0", names[kind]), /* @__PURE__ */ React.createElement("button", { type: "button", onClick: close }, "\u53D6\u6D88")), kind === "models" ? /* @__PURE__ */ React.createElement(React.Fragment, null, field("name", "\u4F9B\u5E94\u5546\u540D\u79F0"), field("url", "Base URL \xB7 \u81EA\u52A8\u8FFD\u52A0 /chat/completions", "url", "https://api.example.com/v1"), field("key", "API Key \xB7 \u4FDD\u5B58\u5230\u5BBF\u4E3B\u51ED\u636E\u5E93", "password", old?.configured ? "\u2022\u2022\u2022\u2022\u2022\u2022\u2022\u2022 \u7559\u7A7A\u4FDD\u6301\u539F\u503C" : "\u672C\u673A\u514D\u5BC6\u670D\u52A1\u53EF\u7559\u7A7A"), old?.configured && /* @__PURE__ */ React.createElement("label", { className: "row" }, /* @__PURE__ */ React.createElement("input", { type: "checkbox", checked: !!v.clear, onChange: (e) => change("clear", e.target.checked) }), "\u6E05\u9664\u65E7\u5BC6\u94A5"), /* @__PURE__ */ React.createElement(Picker, { ...{ old, c, v, set } }), choice("effort", "\u601D\u8003\u5F3A\u5EA6 \xB7 reasoning_effort", efforts), /* @__PURE__ */ React.createElement("p", null, "\u6279\u91CF\u6DFB\u52A0\u65F6\u4F7F\u7528\u540C\u4E00\u5F3A\u5EA6\uFF0C\u4FDD\u5B58\u540E\u53EF\u5206\u522B\u7F16\u8F91\u3002\u652F\u6301\u7684\u6863\u4F4D\u7531\u4F9B\u5E94\u5546\u51B3\u5B9A\uFF1B\u6D4B\u8BD5\u8FDE\u63A5\u4EC5\u9A8C\u8BC1\u7B80\u77ED\u56DE\u7B54\u3002")) : kind === "questions" ? /* @__PURE__ */ React.createElement(React.Fragment, null, choice("format", "\u8F93\u51FA\u7C7B\u578B", { "": "\u81EA\u52A8\u8BC6\u522B\u6587\u672C / SVG", svg: "SVG \u7ED8\u56FE\u6216\u52A8\u753B\uFF08\u539F\u6837\u53D1\u9001\u63D0\u793A\u8BCD\uFF09" }), field("category", "\u80FD\u529B\u5206\u7C7B", "text", "\u4F8B\u5982\uFF1A\u903B\u8F91\u63A8\u7406"), /* @__PURE__ */ React.createElement("label", null, "\u63D0\u793A\u8BCD", /* @__PURE__ */ React.createElement("textarea", { required: true, value: v.prompt || "", onChange: (e) => change("prompt", e.target.value) })), /* @__PURE__ */ React.createElement("label", null, "\u6807\u51C6\u7B54\u6848 \xB7 \u7559\u7A7A\u4EC5\u4EBA\u5DE5\u5BF9\u6BD4", /* @__PURE__ */ React.createElement("textarea", { value: v.answer || "", onChange: (e) => change("answer", e.target.value) })), /* @__PURE__ */ React.createElement(ReferenceEditor, { value: v, setValue: set, pending, onBusy: setUploading }), /* @__PURE__ */ React.createElement("div", { className: "grid" }, choice("rule", "\u5339\u914D\u89C4\u5219", rules), field("weight", "\u8BC4\u5206\u6743\u91CD\uFF080.01\u20131000\uFF09", "number")), /* @__PURE__ */ React.createElement("p", null, "\u6BD4\u8F83\u65F6\u53BB\u9664\u9996\u5C3E\u7A7A\u767D\uFF1B\u5339\u914D\u5F97 100 \u5206\uFF0C\u5426\u5219\u4E3A 0 \u5206\u3002\u65E0\u7B54\u6848\u9898\u4E0D\u8BA1\u5206\u3002")) : /* @__PURE__ */ React.createElement(React.Fragment, null, field("name", "\u4EFB\u52A1\u540D\u79F0"), /* @__PURE__ */ React.createElement("div", { className: "grid" }, checks("models"), checks("questions")), choice("control", "\u6A2A\u5411\u5BF9\u7167\u7EC4", { "": "\u4E0D\u6307\u5B9A", ...Object.fromEntries(c.models.filter((m) => v.models.includes(m.id)).map((m) => [m.id, label(m)])) }), /* @__PURE__ */ React.createElement("h2", null, "\u7EDF\u4E00\u8BF7\u6C42\u53C2\u6570"), /* @__PURE__ */ React.createElement("div", { className: "grid" }, field("temperature", "\u6E29\u5EA6\uFF080\u20132\uFF09", "number"), field("top_p", "Top P\uFF080.001\u20131\uFF09", "number"), field("max_tokens", "\u8F93\u51FA Token \u4E0A\u9650", "number"), field("timeout", "\u5355\u6B21\u8D85\u65F6\uFF0815\u20131800 \u79D2\uFF09", "number"), field("samples", "\u6BCF\u9898\u91C7\u6837\uFF081\u201320\uFF09", "number")), /* @__PURE__ */ React.createElement("div", { className: "grid" }, field("threshold", "\u964D\u667A\u9608\u503C\uFF08\u4E0B\u964D\u5206\u6570\uFF09", "number"), field("streak", "\u8FDE\u7EED\u5F02\u5E38\u6B21\u6570", "number"), choice("mode", "\u6267\u884C\u65B9\u5F0F", { interval: "\u56FA\u5B9A\u95F4\u9694", daily: "\u6BCF\u65E5\u6307\u5B9A\u65F6\u95F4" }), v.mode === "interval" ? field("minutes", "\u95F4\u9694\uFF08\u5206\u949F\uFF09", "number") : field("time", "\u6BCF\u65E5\u65F6\u95F4 \xB7 " + c.zone, "time")), /* @__PURE__ */ React.createElement("label", { className: "row" }, /* @__PURE__ */ React.createElement("input", { type: "checkbox", checked: !!v.enabled, onChange: (e) => change("enabled", e.target.checked) }), "\u542F\u7528\u5BBF\u4E3B\u5B9A\u65F6\u6267\u884C"), /* @__PURE__ */ React.createElement("p", null, "\u601D\u8003\u5F3A\u5EA6\u5728\u300C\u4F9B\u5E94\u5546\u4E0E\u6A21\u578B \u2192 \u7F16\u8F91\u300D\u8BBE\u7F6E\u3002\u6BCF\u8F6E ", v.models.length * v.questions.length * v.samples, " \u6B21\u8BF7\u6C42\uFF0C\u53EF\u80FD\u4EA7\u751F\u8D39\u7528\u3002\u5BBF\u4E3B\u8FD0\u884C\u65F6\u9875\u9762\u5173\u95ED\u4ECD\u4F1A\u6267\u884C\uFF1B\u6682\u505C\u4E0D\u6253\u65AD\u5F53\u524D\u8F6E\u6B21\u3002")), /* @__PURE__ */ React.createElement("div", null, /* @__PURE__ */ React.createElement("button", { type: "submit", className: "primary", disabled: pending || uploading }, "\u4FDD\u5B58", kind === "models" ? `${(v.model?.trim() ? 1 : 0) + (v.extra?.length || 0)} \u4E2A\u6A21\u578B` : names[kind])));
    }
    const delta = (s, b) => s == null || b == null ? "\u2014" : (s > b ? "+" : "") + fmt(s - b);
    function Faults({ r }) {
      return r.stats.filter((s) => s.issue).map((s) => {
        const msg = s.issue, code = msg.match(/^HTTP (\d+)/)?.[1];
        const hint = { "429": "\u4F9B\u5E94\u5546\u62D2\u7EDD\u4E86\u672C\u6B21\u8BF7\u6C42\u3002\u7B49\u5F85\u540E\u4ECD\u53CD\u590D\u51FA\u73B0\uFF0C\u8BF7\u6838\u5BF9\u6A21\u578B\u914D\u989D\u3001\u5E76\u53D1\u4E0E\u901F\u7387\u9650\u5236\uFF0C\u6216\u8054\u7CFB\u4F9B\u5E94\u5546\u67E5\u65E5\u5FD7\u3002\u5EF6\u957F\u672C\u5730\u8D85\u65F6\u65E0\u6548\u3002", "401": "\u68C0\u67E5\u5BC6\u94A5\u662F\u5426\u6709\u6548\u3002", "403": "\u786E\u8BA4\u8BE5\u5BC6\u94A5\u6709\u6743\u4F7F\u7528\u6B64\u6A21\u578B\u3002", "404": "\u6838\u5BF9 Base URL \u4E0E\u6A21\u578B ID\u3002", "400": "\u6838\u5BF9\u6A21\u578B\u652F\u6301\u7684\u601D\u8003\u5F3A\u5EA6\u548C\u91C7\u6837\u53C2\u6570\u3002", "422": "\u8BF7\u6838\u5BF9\u8BF7\u6C42\u53C2\u6570\u3002" }[code] || (/超时|中断/.test(msg) ? "\u68C0\u67E5\u4E0A\u6E38\u54CD\u5E94\u65F6\u95F4\u4E0E\u4EFB\u52A1\u8D85\u65F6\u8BBE\u7F6E\u3002" : /截断/.test(msg) ? "\u63D0\u9AD8\u8F93\u51FA\u4E0A\u9650\u6216\u7F29\u77ED\u9898\u76EE\u3002" : "\u67E5\u770B\u672C\u8F6E\u56DE\u7B54\u8BE6\u60C5\uFF0C\u6838\u5BF9\u4F9B\u5E94\u5546\u72B6\u6001\u3002");
        return /* @__PURE__ */ React.createElement("div", { className: "notice", key: s.id, style: { overflowWrap: "anywhere" } }, /* @__PURE__ */ React.createElement("b", { className: "bad" }, s.label, " \xB7 ", s.count - s.ok, "/", s.count, " \u8BF7\u6C42\u5F02\u5E38 \xB7 ", s.count - s.ok > 1 ? "\u9996\u4E2A\u5F02\u5E38 " : "", s.elapsed, " ms"), /* @__PURE__ */ React.createElement("div", null, msg), /* @__PURE__ */ React.createElement("p", null, hint));
      });
    }
    function Table({ r, hideFaults = false }) {
      return /* @__PURE__ */ React.createElement(React.Fragment, null, !hideFaults && /* @__PURE__ */ React.createElement(Faults, { r }), /* @__PURE__ */ React.createElement("div", { className: "scroll" }, /* @__PURE__ */ React.createElement("table", null, /* @__PURE__ */ React.createElement("thead", null, /* @__PURE__ */ React.createElement("tr", null, ["\u6A21\u578B", "\u80FD\u529B\u5F97\u5206", "\u5386\u53F2\u57FA\u7EBF", "\u8F83\u57FA\u7EBF", "\u8F83\u5BF9\u7167\u7EC4", "\u5E73\u5747\u8017\u65F6", "Token", "\u6210\u529F\u7387", "\u5224\u5B9A"].map((x) => /* @__PURE__ */ React.createElement("th", { key: x }, x)))), /* @__PURE__ */ React.createElement("tbody", null, r.stats.map((s) => /* @__PURE__ */ React.createElement("tr", { key: s.id }, /* @__PURE__ */ React.createElement("td", null, s.label, " ", s.id === r.control && /* @__PURE__ */ React.createElement("span", { className: "pill" }, "\u5BF9\u7167")), /* @__PURE__ */ React.createElement("td", null, fmt(s.score)), /* @__PURE__ */ React.createElement("td", null, fmt(s.base)), /* @__PURE__ */ React.createElement("td", null, delta(s.score, s.base)), /* @__PURE__ */ React.createElement("td", null, delta(s.score, s.reference)), /* @__PURE__ */ React.createElement("td", null, fmt(s.ms, " ms")), /* @__PURE__ */ React.createElement("td", null, fmt(s.tokens), s.partial ? "*" : ""), /* @__PURE__ */ React.createElement("td", null, fmt(100 * s.ok / s.count, "%")), /* @__PURE__ */ React.createElement("td", { className: s.chain || s.ok < s.count ? "bad" : "good" }, hideFaults && s.ok < s.count ? "\u542B\u5931\u8D25\uFF08\u8BE6\u60C5\u5DF2\u9690\u85CF\uFF09" : s.issue?.match(/^HTTP \d+/)?.[0] || s.status, s.chain > 0 && ` \xD7${s.chain}`)))))));
    }
    function Detail({ r, back, failureMode, onDelete, deletePending }) {
      const rows = r.rows.filter((a) => failureMode === "hide" ? !a.error : failureMode === "only" ? !!a.error : true), stats = r.stats.filter((s) => rows.some((a) => a.model === s.id)), fullyFailed = r.rows.length > 0 && r.rows.every((a) => !!a.error);
      return /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("div", { className: "row spread" }, /* @__PURE__ */ React.createElement("h2", null, r.name, " \xB7 ", date(r.at)), /* @__PURE__ */ React.createElement("button", { type: "button", onClick: back }, "\u8FD4\u56DE\u5217\u8868")), /* @__PURE__ */ React.createElement("p", null, r.source, " \xB7 \u6E29\u5EA6 ", r.params.temperature, " / Top P ", r.params.top_p, " / \u8F93\u51FA\u4E0A\u9650 ", r.params.max_tokens, " / \u8D85\u65F6 ", r.timeout ?? 120, " \u79D2 \xB7 \u4E0B\u964D \u2265 ", r.threshold, " \u5206\uFF0C\u8FDE\u7EED ", r.streak, " \u6B21\u6807\u8BB0"), /* @__PURE__ */ React.createElement("p", null, "\u8BE6\u60C5\uFF1A", failureModes[failureMode], "\uFF0C\u663E\u793A ", rows.length, " / ", r.rows.length, " \u4E2A\u6837\u672C\u3002\u542B\u5931\u8D25\u7684\u6DF7\u5408\u6A21\u578B\u6458\u8981\u4FDD\u7559\u6574\u8F6E\u771F\u5B9E\u6210\u529F\u7387\u53CA\u539F\u6307\u6807\uFF0C\u4E0D\u56E0\u9690\u85CF\u800C\u91CD\u7B97\uFF1B\u53EF\u5207\u6362\u300C\u663E\u793A\u5168\u90E8\u300D\u67E5\u770B\u5931\u8D25\u6837\u672C\u3002"), stats.length ? /* @__PURE__ */ React.createElement(Table, { r: { ...r, stats }, hideFaults: failureMode === "hide" }) : /* @__PURE__ */ React.createElement("div", { className: "empty" }, "\u672C\u8F6E\u5DF2\u6267\u884C\uFF0C\u5F53\u524D\u504F\u597D\u4E0B\u65E0\u53EF\u663E\u793A\u6837\u672C\uFF1B\u53EF\u5207\u6362\u300C\u663E\u793A\u5168\u90E8\u300D\u67E5\u770B\u8BB0\u5F55\u3002"), failureMode !== "hide" && (fullyFailed ? /* @__PURE__ */ React.createElement(DeleteFailedRun, { id: r.id, at: r.at, onDelete, disabled: deletePending }) : r.rows.some((a) => a.error) && /* @__PURE__ */ React.createElement("p", null, "\u672C\u8F6E\u5305\u542B\u6210\u529F\u6837\u672C\uFF0C\u4E0D\u80FD\u6574\u8F6E\u5220\u9664\uFF1B\u4FDD\u7559\u6210\u529F\u7ED3\u679C\u3002")), r.questions.filter((q) => rows.some((a) => a.q === q.id)).map((q) => /* @__PURE__ */ React.createElement("section", { className: "box stack", key: q.id }, /* @__PURE__ */ React.createElement("h2", null, q.category, " \xB7 \u6743\u91CD ", q.weight), /* @__PURE__ */ React.createElement("pre", null, q.prompt), /* @__PURE__ */ React.createElement("div", { className: "notice" }, /* @__PURE__ */ React.createElement("small", null, q.answer ? "\u6807\u51C6\u7B54\u6848 \xB7 " + rules[q.rule] : "\u4EBA\u5DE5\u5BF9\u6BD4 \xB7 \u4E0D\u8BA1\u5206"), /* @__PURE__ */ React.createElement("pre", null, q.answer)), /* @__PURE__ */ React.createElement("div", { className: "strip" }, stats.filter((s) => rows.some((a) => a.model === s.id && a.q === q.id)).map((s) => /* @__PURE__ */ React.createElement("div", { key: s.id, className: "stack" }, /* @__PURE__ */ React.createElement("b", null, s.label), rows.filter((a) => a.model === s.id && a.q === q.id).map((a) => /* @__PURE__ */ React.createElement("div", { className: "box stack", key: a.i }, /* @__PURE__ */ React.createElement("small", null, "#", a.i, " \xB7 ", a.ms, " ms \xB7 ", fmt(a.tokens), " Token"), /* @__PURE__ */ React.createElement("small", null, a.returned), /* @__PURE__ */ React.createElement(Answer, { a, q }), /* @__PURE__ */ React.createElement("div", { className: a.error || a.score === 0 ? "bad" : a.score == null ? "" : "good" }, a.error || `${fmt(a.score)} \xB7 ${a.reason}`)))))))));
    }
    function Trend({ runs, failureMode, go }) {
      const [metric, pick] = state("auto"), [model, setModel] = state(""), [limit, setLimit] = state(30), view = buildTrend(runs, { metric, model, limit, failureMode }), { data, series } = view, metricNames = { visual: "\u81EA\u52A8\u89C6\u89C9\u76F8\u4F3C\u5EA6", score: "\u539F\u81EA\u52A8\u6587\u672C\u5206", rate: "\u771F\u5B9E\u8BF7\u6C42\u6210\u529F\u7387", seconds: "\u5E73\u5747\u54CD\u5E94\u65F6\u95F4", tokens: "\u5DF2\u62A5\u544A Token \u7528\u91CF" }, unit = view.metric === "rate" ? "%" : view.metric === "seconds" ? " \u79D2" : view.metric === "tokens" ? " Token" : " \u5206", values = series.flatMap((s) => s.points.filter((p) => p?.value != null).map((p) => p.value)), max = ["visual", "score", "rate"].includes(view.metric) ? 100 : Math.max(1, ...values) * 1.12, width = Math.max(680, Math.min(120 * data.length, 3600)), x = (i) => data.length === 1 ? width / 2 : 68 + i * (width - 100) / (data.length - 1), y = (n) => 190 - 160 * n / max, colors = ["var(--brand)", "color-mix(in srgb,var(--brand) 55%,var(--dsw-alias-label-primary))", "var(--dsw-alias-label-primary)", "color-mix(in srgb,var(--brand) 45%,var(--muted))"], color = (i) => colors[i % colors.length], dash = (i) => ["", "7 4", "3 4", "10 4 2 4"][Math.floor(i / colors.length) % 4], options = [...new Map(runs.flatMap((r) => r.stats.map((s) => [s.id, s.label])))], stamp = (at) => new Date(at).toLocaleString("zh-CN", { month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false });
      return /* @__PURE__ */ React.createElement("section", { className: "box stack" }, /* @__PURE__ */ React.createElement("div", { className: "row spread" }, /* @__PURE__ */ React.createElement("div", null, /* @__PURE__ */ React.createElement("h2", null, "\u591A\u6A21\u578B\u8D8B\u52BF \xB7 ", metricNames[view.metric]), /* @__PURE__ */ React.createElement("p", null, "\u6700\u8FD1 ", data.length, " \u4E2A\u771F\u5B9E\u6267\u884C\u8F6E\u6B21 \xB7 ", Intl.DateTimeFormat().resolvedOptions().timeZone)), /* @__PURE__ */ React.createElement("div", { className: "row" }, /* @__PURE__ */ React.createElement("label", null, "\u6307\u6807 ", /* @__PURE__ */ React.createElement("select", { "aria-label": "\u8D8B\u52BF\u6307\u6807", value: metric, onChange: (e) => pick(e.target.value) }, /* @__PURE__ */ React.createElement("option", { value: "auto" }, "\u81EA\u52A8\uFF1A\u89C6\u89C9\u5206\u4F18\u5148\uFF0C\u5426\u5219\u6210\u529F\u7387"), /* @__PURE__ */ React.createElement("option", { value: "visual" }, "\u81EA\u52A8\u89C6\u89C9\u76F8\u4F3C\u5EA6 \xB7 0\u2013100"), /* @__PURE__ */ React.createElement("option", { value: "score" }, "\u539F\u81EA\u52A8\u6587\u672C\u5206 \xB7 0\u2013100"), /* @__PURE__ */ React.createElement("option", { value: "rate" }, "\u6210\u529F\u7387 %"), /* @__PURE__ */ React.createElement("option", { value: "seconds" }, "\u54CD\u5E94\u65F6\u95F4 \xB7 \u79D2"), /* @__PURE__ */ React.createElement("option", { value: "tokens" }, "Token \u7528\u91CF"))), /* @__PURE__ */ React.createElement("label", null, "\u6A21\u578B ", /* @__PURE__ */ React.createElement("select", { "aria-label": "\u8D8B\u52BF\u6A21\u578B", value: model, onChange: (e) => setModel(e.target.value) }, /* @__PURE__ */ React.createElement("option", { value: "" }, "\u5168\u90E8\u6A21\u578B"), options.map(([id, name]) => /* @__PURE__ */ React.createElement("option", { key: id, value: id }, name)))), /* @__PURE__ */ React.createElement("label", null, "\u8303\u56F4 ", /* @__PURE__ */ React.createElement("select", { "aria-label": "\u8D8B\u52BF\u8F6E\u6B21\u8303\u56F4", value: limit, onChange: (e) => setLimit(Number(e.target.value)) }, [15, 30, 60, 120].map((n) => /* @__PURE__ */ React.createElement("option", { key: n, value: n }, "\u6700\u8FD1 ", n, " \u8F6E")))))), /* @__PURE__ */ React.createElement("p", null, metric === "auto" && view.metric === "rate" ? "\u5F53\u524D\u8303\u56F4\u6CA1\u6709\u6709\u6548\u81EA\u52A8\u89C6\u89C9\u5206\uFF0C\u5148\u663E\u793A\u771F\u5B9E\u8BF7\u6C42\u6210\u529F\u7387\uFF0C\u907F\u514D\u628A\u65E0\u6807\u51C6\u7B54\u6848\u7684 SVG \u753B\u6210\u7A7A\u5F97\u5206\u56FE\u3002" : "", " ", view.metric === "visual" ? "\u53EA\u7EB3\u5165\u5F53\u524D\u53C2\u8003\u56FE\u548C\u5F53\u524D\u8BC4\u5206\u5668\u7684\u6709\u6548\u5206\uFF0C\u65E7\u7248\u672C\u4E0D\u53C2\u4E0E\uFF1B\u5206\u6570\u662F\u6A21\u578B\u5BF9\u9759\u6001\u76F8\u4F3C\u5EA6\u7684\u4F30\u8BA1\uFF0C\u4E0D\u662F\u5BA2\u89C2\u667A\u529B\u3002" : view.metric === "score" ? "\u539F\u6587\u672C\u5206\u4EC5\u6765\u81EA\u6709\u6807\u51C6\u7B54\u6848\u7684\u9898\u76EE\uFF0C\u4E0E\u89C6\u89C9\u5206\u3001\u4EBA\u5DE5\u5206\u5206\u5F00\u3002" : view.metric === "seconds" ? "\u53EA\u7EDF\u8BA1\u6210\u529F\u8BF7\u6C42\u7684\u5E73\u5747\u54CD\u5E94\u79D2\u6570\uFF0C\u5931\u8D25\u548C\u672A\u77E5\u8017\u65F6\u4E0D\u662F 0 \u79D2\u3002" : view.metric === "tokens" ? "Token \u4E3A\u5DF2\u62A5\u544A\u7528\u91CF\uFF1B\u4F9B\u5E94\u5546\u7F3A\u62A5\u6216\u90E8\u5206\u7F3A\u62A5\u65F6\u4E0D\u80FD\u89C6\u4E3A\u5B8C\u6574\u6210\u672C\u3002" : "\u6210\u529F\u7387\u4FDD\u7559\u6BCF\u4E2A\u6A21\u578B\u6574\u8F6E\u6210\u529F / \u603B\u8BF7\u6C42\uFF0C\u4E0D\u6309\u9690\u85CF\u504F\u597D\u91CD\u65B0\u8BA1\u7B97\u3002"), /* @__PURE__ */ React.createElement("small", null, "\u663E\u793A\u504F\u597D\uFF1A", failureModes[failureMode], "\uFF1B", failureMode === "hide" ? "\u5168\u5931\u8D25\u6A21\u578B\u70B9\u88AB\u9690\u85CF\uFF0C\u6DF7\u5408\u8F6E\u4FDD\u7559\u771F\u5B9E\u6210\u529F\u7387\u3002" : failureMode === "only" ? "\u53EA\u663E\u793A\u542B\u5931\u8D25\u6A21\u578B\u6458\u8981\uFF0C\u6DF7\u5408\u8F6E\u4ECD\u542B\u6210\u529F\u8BF7\u6C42\u3002" : "\u542B\u5168\u90E8\u6210\u529F\u548C\u5931\u8D25\u6A21\u578B\u6458\u8981\u3002", " \u65F6\u95F4\u8F74\u4ECD\u4FDD\u7559\u6240\u9009\u8303\u56F4\u7684\u5168\u90E8\u6267\u884C\u8F6E\u6B21\uFF0C\u7F3A\u5931\u503C\u65AD\u7EBF\u800C\u4E0D\u662F 0\uFF1B\u6BCF\u6761\u7EBF\u6309\u4EFB\u52A1\u3001\u6A21\u578B\u8EAB\u4EFD\u3001\u53C2\u8003\u56FE\u548C\u8BC4\u5206\u5668\u7248\u672C\u72EC\u7ACB\u5206\u7EC4\uFF0C\u4E0D\u8DE8\u7248\u672C\u8FDE\u7EBF\u3002"), !view.hasValues ? /* @__PURE__ */ React.createElement("div", { className: "notice stack" }, /* @__PURE__ */ React.createElement("b", null, "\u5F53\u524D\u6307\u6807\u6CA1\u6709\u6709\u6548\u89C2\u6D4B\u503C"), /* @__PURE__ */ React.createElement("p", null, view.metric === "visual" ? "\u8BF7\u5148\u914D\u7F6E\u72EC\u7ACB\u8BC4\u5206\u4F9B\u5E94\u5546\uFF0C\u5728\u9898\u5E93\u4E0A\u4F20 100 \u5206\u53C2\u8003\u56FE\uFF0C\u518D\u53BB\u4F5C\u54C1\u5899\u4E3A\u5DF2\u751F\u6210\u7684\u6210\u529F SVG \u70B9\u51FB\u8865\u8BC4\uFF1B\u5F00\u542F\u81EA\u52A8\u8BC4\u5206\u4EC5\u5F71\u54CD\u65B0\u4F5C\u54C1\u3002" : view.metric === "score" ? "\u8BE5\u4EFB\u52A1\u53EF\u80FD\u662F\u65E0\u6807\u51C6\u7B54\u6848\u7684 SVG \u9898\uFF1B\u6539\u770B\u6210\u529F\u7387\uFF0C\u6216\u914D\u7F6E\u89C6\u89C9\u8BC4\u5206\u540E\u770B\u9759\u6001\u89C6\u89C9\u76F8\u4F3C\u5EA6\u3002" : "\u5F53\u524D\u6A21\u578B\u3001\u663E\u793A\u504F\u597D\u6216\u8F6E\u6B21\u8303\u56F4\u6CA1\u6709\u6709\u6548\u503C\uFF1B\u8BF7\u5207\u6362\u663E\u793A\u5168\u90E8\u6216\u6269\u5927\u8303\u56F4\u3002"), /* @__PURE__ */ React.createElement("div", { className: "row" }, /* @__PURE__ */ React.createElement("button", { type: "button", onClick: () => pick("rate") }, "\u770B\u771F\u5B9E\u6210\u529F\u7387"), /* @__PURE__ */ React.createElement("button", { type: "button", onClick: () => go("scorer") }, "\u914D\u7F6E\u89C6\u89C9\u8BC4\u5206"), /* @__PURE__ */ React.createElement("button", { type: "button", onClick: () => go("gallery") }, "\u53BB\u4F5C\u54C1\u5899\u8865\u8BC4"))) : /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("div", { className: "row trendLegend" }, series.map((s, i) => /* @__PURE__ */ React.createElement("small", { key: s.key }, /* @__PURE__ */ React.createElement("i", { className: "dot", style: { background: color(i) } }), i + 1, " \xB7 ", s.label, s.reference ? " \xB7 \u53C2\u8003 / \u8BC4\u5206\u5668\u72EC\u7ACB\u7248\u672C" : ""))), /* @__PURE__ */ React.createElement("div", { className: "trendPlot" }, /* @__PURE__ */ React.createElement("svg", { style: { minWidth: width }, viewBox: `0 0 ${width} 248`, role: "img", "aria-label": metricNames[view.metric] + "\uFF0C\u7F3A\u5931\u6570\u636E\u4E0D\u8FDE\u7EBF\uFF1B\u4E0B\u65B9\u63D0\u4F9B\u6BCF\u7EC4\u6700\u65B0\u503C\u548C\u5747\u503C" }, [0, 0.25, 0.5, 0.75, 1].map((f) => /* @__PURE__ */ React.createElement("g", { key: f }, /* @__PURE__ */ React.createElement("path", { d: `M68 ${y(f * max)}H${width - 24}`, stroke: "var(--line)" }), /* @__PURE__ */ React.createElement("text", { x: "58", y: y(f * max) + 4, fontSize: "11", textAnchor: "end", fill: "var(--muted)" }, fmt(f * max)))), series.map((s, j) => /* @__PURE__ */ React.createElement("g", { key: s.key, fill: color(j) }, s.points.map((point, i) => {
        if (point?.value == null) return null;
        const previous = s.points[i - 1];
        return /* @__PURE__ */ React.createElement("g", { key: data[i].id }, previous?.value != null && /* @__PURE__ */ React.createElement("line", { x1: x(i - 1), y1: y(previous.value), x2: x(i), y2: y(point.value), stroke: color(j), strokeWidth: "2", strokeDasharray: dash(j) }), /* @__PURE__ */ React.createElement("circle", { cx: x(i), cy: y(point.value), r: "4" }, /* @__PURE__ */ React.createElement("title", null, date(point.at), " \xB7 ", s.label, " \xB7 ", fmt(point.value), unit)), s.valid === 1 && /* @__PURE__ */ React.createElement("text", { x: x(i) + 7, y: y(point.value) - 9, fontSize: "11", fill: color(j) }, fmt(point.value), unit));
      }))), data.map((r, i) => (i % Math.max(1, Math.ceil(data.length / (width / 115))) === 0 || i === data.length - 1) && /* @__PURE__ */ React.createElement("text", { key: r.id, x: x(i), y: "218", fill: "var(--muted)", textAnchor: "middle", fontSize: "11" }, stamp(r.at))))), /* @__PURE__ */ React.createElement("div", { className: "trendSummary" }, series.map((s, i) => /* @__PURE__ */ React.createElement("div", { key: s.key }, /* @__PURE__ */ React.createElement("b", null, /* @__PURE__ */ React.createElement("i", { className: "dot", style: { background: color(i) } }), i + 1, " \xB7 ", s.label), /* @__PURE__ */ React.createElement("p", null, "\u6700\u65B0\u6709\u6548\uFF1A", s.latest ? fmt(s.latest.value) + unit : "\u2014", " \xB7 \u8F83\u4E0A\u6B21 ", s.delta == null ? "\u2014" : (s.delta > 0 ? "+" : "") + fmt(s.delta) + unit), /* @__PURE__ */ React.createElement("p", null, "\u8F6E\u5747\u503C\uFF1A", s.mean == null ? "\u2014" : fmt(s.mean) + unit, " \xB7 ", s.valid, "/", data.length, " \u4E2A\u6709\u6548\u8F6E\u6B21", view.metric === "visual" ? " \xB7 " + s.scored + " \u5F20\u6709\u6548\u8BC4\u5206" : ""), /* @__PURE__ */ React.createElement("small", null, s.latest ? "\u6700\u65B0\u6709\u6548\u65F6\u523B\uFF1A" + date(s.latest.at) : "\u6B64\u8EAB\u4EFD\u7248\u672C\u65E0\u6709\u6548\u503C", s.latest && s.latest.at !== data.at(-1)?.at ? "\uFF08\u4E0D\u5728\u6700\u65B0\u8F6E\uFF09" : ""), /* @__PURE__ */ React.createElement("details", null, /* @__PURE__ */ React.createElement("summary", null, "\u7EC4\u8EAB\u4EFD / \u57FA\u51C6\u7248\u672C"), /* @__PURE__ */ React.createElement("p", null, "\u4EFB\u52A1\uFF1A", s.task), /* @__PURE__ */ React.createElement("p", null, "\u6267\u884C\u53C2\u6570 / \u9898\u5E72\u7B7E\u540D\uFF1A", s.signature), /* @__PURE__ */ React.createElement("code", null, s.identity), s.reference && /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("p", null, "\u53C2\u8003\u56FE\u7B7E\u540D\uFF1A", s.reference), /* @__PURE__ */ React.createElement("p", null, "\u8BC4\u5206\u5668\u7B7E\u540D\uFF1A", s.scorer)), /* @__PURE__ */ React.createElement("small", null, "\u5747\u503C\u4E3A\u6B64\u7EC4\u6709\u6548\u8F6E\u6B21\u5747\u503C\uFF0C\u4E0D\u662F\u8DE8\u6837\u672C\u52A0\u6743\u603B\u5206\uFF1B\u8F83\u4E0A\u6B21\u4E3A\u540C\u7EC4\u4E0A\u4E2A\u6709\u6548\u503C\uFF0C\u56FE\u7EBF\u4ECD\u5728\u7F3A\u5931\u8F6E\u6B21\u65AD\u5F00\u3002")))))), view.metric !== "visual" && /* @__PURE__ */ React.createElement("small", null, "\u9700\u8981\u89C6\u89C9\u5206\uFF1F\u5728\u300C\u89C6\u89C9\u81EA\u52A8\u8BC4\u5206\u300D\u914D\u7F6E\u72EC\u7ACB\u4F9B\u5E94\u5546\uFF0C\u518D\u5728\u4F5C\u54C1\u5899\u8865\u8BC4\uFF1B\u539F\u6587\u672C\u5206\u548C\u4EBA\u5DE5\u5206\u4E0D\u53D7\u5F71\u54CD\u3002"));
    }
    function Home({ c, go, open, act, failureMode }) {
      const [task, set] = state(""), id = task || c.history[0]?.task || c.tasks[0]?.id, runs = c.history.filter((r2) => r2.task === id), r = runs[0], stats = r?.stats || [], shownStats = visibleStats(stats, failureMode), shownRuns = runs.map((a) => ({ ...a, stats: visibleStats(a.stats, failureMode) })).filter((a) => a.stats.length), sum = (k) => stats.reduce((a, s) => a + s[k], 0), avg = stats.filter((s) => s.score != null).length, ok = sum("ok"), t = c.tasks.find((t2) => t2.id === id);
      return /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("div", { className: "row spread" }, /* @__PURE__ */ React.createElement("div", { className: "row" }, /* @__PURE__ */ React.createElement("h2", null, "\u6700\u65B0\u4E00\u8F6E"), id && /* @__PURE__ */ React.createElement("select", { "aria-label": "\u5207\u6362\u4EFB\u52A1", value: id, onChange: (e) => set(e.target.value) }, [...new Map([...c.history.slice().reverse().map((a) => [a.task, a.name]), ...c.tasks.map((a) => [a.id, a.name])])].map(([id2, n]) => /* @__PURE__ */ React.createElement("option", { key: id2, value: id2 }, n))), /* @__PURE__ */ React.createElement("small", null, r && date(r.at))), t && /* @__PURE__ */ React.createElement("button", { type: "button", className: "primary", disabled: c.busy.includes(id), onClick: () => act("run", "tasks", t) }, c.busy.includes(id) ? "\u6267\u884C\u4E2D\u2026" : "\u7ACB\u5373\u8FD0\u884C")), /* @__PURE__ */ React.createElement("small", null, "\u6700\u65B0\u4EFB\u52A1\u4E0E\u8F6E\u6B21\u59CB\u7EC8\u6309\u5168\u90E8\u6267\u884C\u8BB0\u5F55\u786E\u5B9A\uFF0C\u4E0D\u56E0\u9690\u85CF\u5931\u8D25\u800C\u5207\u6362\u3002\u4EE5\u4E0B\u56DB\u9879\u6307\u6807\u4FDD\u7559\u6700\u65B0\u6574\u8F6E\u771F\u5B9E\u7EDF\u8BA1\uFF0C\u672A\u6309\u663E\u793A\u504F\u597D\u91CD\u7B97\u3002"), /* @__PURE__ */ React.createElement("div", { className: "grid metrics" }, [["\u5E73\u5747\u80FD\u529B\u5F97\u5206", avg ? fmt(sum("score") / avg) : "\u2014"], ["\u5E73\u5747\u54CD\u5E94\u8017\u65F6", ok ? fmt(stats.reduce((a, s) => a + s.ms * s.ok, 0) / ok, " ms") : "\u2014"], ["\u5DF2\u62A5\u544A Token", stats.some((s) => s.tokens != null) ? fmt(sum("tokens")) : "\u2014"], ["\u8BF7\u6C42\u6210\u529F\u7387", r ? fmt(ok / sum("count") * 100, "%") : "\u2014"]].map(([k, v]) => /* @__PURE__ */ React.createElement("div", { className: "box", key: k }, /* @__PURE__ */ React.createElement("small", null, k), /* @__PURE__ */ React.createElement("div", { className: "kpi" }, v)))), !r ? /* @__PURE__ */ React.createElement("section", { className: "box stack" }, /* @__PURE__ */ React.createElement("h2", null, "\u8BE5\u4EFB\u52A1\u5C1A\u65E0\u5DF2\u5B8C\u6210\u8F6E\u6B21"), /* @__PURE__ */ React.createElement("p", null, "\u53EA\u6709\u5B9E\u9645\u6267\u884C\u5B8C\u6210\u540E\u624D\u4F1A\u663E\u793A\u5F97\u5206\u548C\u8D8B\u52BF\uFF1B\u6B64\u63D0\u793A\u672A\u4F7F\u7528\u5931\u8D25\u663E\u793A\u7B5B\u9009\u3002"), /* @__PURE__ */ React.createElement("div", { className: "grid" }, ["models", "questions", "tasks"].map((k, i) => /* @__PURE__ */ React.createElement("button", { type: "button", key: k, onClick: () => go(k) }, i + 1, " \xB7 ", tabs[k], "\uFF08", c[k].length, "\uFF09")))) : /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("p", null, "\u8D8B\u52BF\u548C\u6A21\u578B\u5BF9\u7167\uFF1A", failureModes[failureMode], "\u3002", failureMode === "hide" ? "\u9690\u85CF\u5168\u5931\u8D25\u6A21\u578B\u53CA\u6545\u969C\u8BE6\u60C5\uFF1B\u6DF7\u5408\u6A21\u578B\u4FDD\u7559\u6210\u529F\u7ED3\u679C\u548C\u539F\u59CB\u6210\u529F\u7387\u3002" : failureMode === "only" ? "\u4EC5\u5C55\u793A\u542B\u5931\u8D25\u7684\u6A21\u578B\u6458\u8981\uFF1B\u6DF7\u5408\u6458\u8981\u4ECD\u5305\u542B\u6210\u529F\u6837\u672C\uFF0C\u4E0D\u91CD\u7B97\u539F\u6307\u6807\u3002" : "\u4FDD\u7559\u5168\u90E8\u6210\u529F\u4E0E\u5931\u8D25\u6458\u8981\u3002", "\u8FDB\u5165\u8BE6\u60C5\u540E\u4ECD\u4F7F\u7528\u6B64\u663E\u793A\u504F\u597D\uFF0C\u53EF\u968F\u65F6\u5207\u6362\u67E5\u770B\u5168\u90E8\u6837\u672C\u3002"), /* @__PURE__ */ React.createElement(Trend, { runs, failureMode, go }), /* @__PURE__ */ React.createElement("section", { className: "box stack" }, /* @__PURE__ */ React.createElement("div", { className: "row spread" }, /* @__PURE__ */ React.createElement("h2", null, "\u6A21\u578B\u5BF9\u7167 \xB7 \u6700\u65B0\u4E00\u8F6E"), /* @__PURE__ */ React.createElement("button", { type: "button", onClick: () => open(r) }, "\u67E5\u770B\u672C\u8F6E\u8BE6\u60C5 / \u56DE\u7B54")), shownStats.length ? /* @__PURE__ */ React.createElement(Table, { r: { ...r, stats: shownStats }, hideFaults: failureMode === "hide" }) : /* @__PURE__ */ React.createElement("div", { className: "empty" }, "\u6700\u65B0\u4E00\u8F6E\u5DF2\u6267\u884C\uFF0C\u4F46\u5F53\u524D\u663E\u793A\u504F\u597D\u4E0B\u65E0\u53EF\u663E\u793A\u7684\u6A21\u578B\u6458\u8981\u3002", failureMode === "hide" ? "\u8BF7\u5207\u6362\u300C\u663E\u793A\u5168\u90E8\u300D\u67E5\u770B\u5931\u8D25\u8BB0\u5F55\u3002" : "\u53EF\u5207\u6362\u300C\u663E\u793A\u5168\u90E8\u300D\u67E5\u770B\u672C\u8F6E\u8BB0\u5F55\u3002"), /* @__PURE__ */ React.createElement("p", null, "\u57FA\u7EBF\u4E3A\u540C\u4E00\u4EFB\u52A1\u3001\u6A21\u578B\u3001\u9898\u76EE\u53CA\u91C7\u6837\u53C2\u6570\u4E0B\u9996\u6B21\u65E0\u6545\u969C\u7684\u53EF\u8BC4\u5206\u7ED3\u679C\u3002\u4E0B\u964D \u2265 ", r.threshold, " \u5206\u6807\u8BB0\u5F02\u5E38\uFF0C\u8FDE\u7EED ", r.streak, " \u6B21\u6807\u8BB0\u8FDE\u7EED\u4E0B\u964D\u3002\u6545\u969C\u4E2D\u65AD\u8FDE\u7EED\u8BA1\u6570\u3002"), /* @__PURE__ */ React.createElement("p", null, "\u5F97\u5206\u6309\u6210\u529F\u4E14\u6709\u7B54\u6848\u7684\u6837\u672C\u52A0\u6743\uFF0C\u63A5\u53E3\u6545\u969C\u4E0D\u5224\u964D\u667A\uFF1B\u8017\u65F6\u4EC5\u7EDF\u8BA1\u6210\u529F\u8BF7\u6C42\u3002* \u8868\u793A\u90E8\u5206\u7528\u91CF\u672A\u62A5\u544A\u3002"))));
    }
    function History({ c, open, failureMode, onDelete, deletePending }) {
      const [model, m] = state(""), [from, f] = state(""), [to, t] = state(""), matched = c.history.filter((r) => (!from || r.at >= +new Date(from)) && (!to || r.at <= +new Date(to) + 59999) && (!model || r.stats.some((s) => s.id === model))), list = matched.map((r) => ({ ...r, stats: visibleStats(r.stats.filter((s) => !model || s.id === model), failureMode) })).filter((r) => r.stats.length), invalidRange = !!(from && to && +new Date(from) > +new Date(to));
      return /* @__PURE__ */ React.createElement(React.Fragment, null, c.busy.length > 0 && /* @__PURE__ */ React.createElement("div", { role: "status", className: "notice" }, "\u6B63\u5728\u6267\u884C\uFF1A", c.tasks.filter((t2) => c.busy.includes(t2.id)).map((t2) => t2.name).join("\u3001"), "\u3002\u4E0B\u65B9\u4E3A\u5DF2\u5B8C\u6210\u8BB0\u5F55\uFF0C\u5B8C\u6210\u540E\u81EA\u52A8\u5237\u65B0\u3002"), /* @__PURE__ */ React.createElement("div", { className: "row" }, /* @__PURE__ */ React.createElement("label", null, "\u8D77\u59CB\u65F6\u95F4", /* @__PURE__ */ React.createElement("input", { type: "datetime-local", value: from, onChange: (e) => f(e.target.value) })), /* @__PURE__ */ React.createElement("label", null, "\u7ED3\u675F\u65F6\u95F4", /* @__PURE__ */ React.createElement("input", { type: "datetime-local", value: to, onChange: (e) => t(e.target.value) })), /* @__PURE__ */ React.createElement("label", null, "\u6A21\u578B", /* @__PURE__ */ React.createElement("select", { value: model, onChange: (e) => m(e.target.value) }, /* @__PURE__ */ React.createElement("option", { value: "" }, "\u5168\u90E8\u6A21\u578B"), [...new Map(c.history.flatMap((r) => r.stats.map((s) => [s.id, s.label])))].map(([id, l]) => /* @__PURE__ */ React.createElement("option", { key: id, value: id }, l))))), /* @__PURE__ */ React.createElement("p", null, "\u6309\u5F53\u524D\u6240\u9009\u6A21\u578B\u8303\u56F4\u7B5B\u9009\uFF1A", failureMode === "hide" ? "\u9690\u85CF\u5168\u5931\u8D25\u6A21\u578B\u548C\u6545\u969C\u8BE6\u60C5\uFF1B\u6DF7\u5408\u6A21\u578B\u4FDD\u7559\u6210\u529F\u7ED3\u679C\u53CA\u771F\u5B9E\u6210\u529F\u7387\u3002" : failureMode === "only" ? "\u4EC5\u663E\u793A\u5305\u542B\u5931\u8D25\u7684\u6A21\u578B\u6458\u8981\uFF1B\u6DF7\u5408\u6458\u8981\u4ECD\u542B\u6210\u529F\u6837\u672C\u53CA\u539F\u59CB\u7EDF\u8BA1\u3002" : "\u663E\u793A\u5168\u90E8\u6210\u529F\u4E0E\u5931\u8D25\u6A21\u578B\u6458\u8981\u3002", "\u8FDB\u5165\u8BE6\u60C5\u540E\u4ECD\u4F7F\u7528\u6B64\u663E\u793A\u504F\u597D\uFF0C\u53EF\u5207\u6362\u67E5\u770B\u6574\u8F6E\u5168\u90E8\u6837\u672C\u3002"), invalidRange && /* @__PURE__ */ React.createElement("p", { className: "bad", role: "alert" }, "\u7ED3\u675F\u65F6\u95F4\u4E0D\u80FD\u65E9\u4E8E\u8D77\u59CB\u65F6\u95F4\u3002"), /* @__PURE__ */ React.createElement("small", null, "\u5F53\u524D\u8303\u56F4 ", matched.length, " \u8F6E\uFF0C\u663E\u793A ", list.length, " \u8F6E\uFF1B\u9690\u85CF\u4E0D\u4EE3\u8868\u672A\u6267\u884C\u3002"), !list.length && /* @__PURE__ */ React.createElement("div", { className: "empty" }, invalidRange ? "\u8BF7\u5148\u4FEE\u6B63\u65E5\u671F\u8303\u56F4\u3002" : failureMode === "hide" ? "\u5F53\u524D\u89C6\u56FE\u65E0\u53EF\u663E\u793A\u8BB0\u5F55\uFF1B\u8BF7\u5207\u6362\u300C\u663E\u793A\u5168\u90E8\u300D\u67E5\u770B\u53EF\u80FD\u9690\u85CF\u7684\u5931\u8D25\u8BB0\u5F55\u3002" : failureMode === "only" ? "\u5F53\u524D\u6240\u9009\u6A21\u578B\u4E0E\u65F6\u95F4\u8303\u56F4\u5185\u65E0\u5931\u8D25\u6458\u8981\u3002" : "\u6682\u65E0\u7B26\u5408\u5F53\u524D\u6A21\u578B\u4E0E\u65F6\u95F4\u8303\u56F4\u7684\u8BB0\u5F55\u3002"), list.map((r) => /* @__PURE__ */ React.createElement("div", { className: "box stack", key: r.id }, /* @__PURE__ */ React.createElement("div", { className: "row spread" }, /* @__PURE__ */ React.createElement("b", null, r.name, " \xB7 ", r.source, " \xB7 ", date(r.at)), /* @__PURE__ */ React.createElement("button", { type: "button", onClick: () => open(r) }, "\u67E5\u770B\u672C\u8F6E\u8BE6\u60C5 / \u5BF9\u6BD4\u56DE\u7B54")), /* @__PURE__ */ React.createElement(Table, { r, hideFaults: failureMode === "hide" }), failureMode !== "hide" && (r.fullyFailed ? /* @__PURE__ */ React.createElement(DeleteFailedRun, { id: r.id, at: r.at, onDelete, disabled: deletePending }) : r.stats.some((s) => s.ok < s.count) && /* @__PURE__ */ React.createElement("p", null, "\u672C\u8F6E\u5305\u542B\u6210\u529F\u6837\u672C\uFF0C\u6216\u672A\u786E\u8BA4\u6574\u8F6E\u5168\u90E8\u5931\u8D25\uFF0C\u4E0D\u80FD\u6574\u8F6E\u5220\u9664\uFF1B\u5C06\u4FDD\u7559\u6210\u529F\u7ED3\u679C\u3002\u53EF\u4F7F\u7528\u300C\u9690\u85CF\u5931\u8D25\u300D\u6536\u8D77\u6545\u969C\u663E\u793A\u3002")))));
    }
    function Page({ leave }) {
      const [c, set] = state(null), [tab, select] = state("home"), [editor, edit] = state(null), [detail, show] = state(null), [msg, note] = state(""), [pending, wait] = state(false), [failureMode, setFailureMode] = state(readFailureMode), [deletePending, setDeletePending] = state(false), [deletedRunIds, setDeletedRunIds] = state([]), ref = useRef(), seq = useRef(0), mutation = useRef(false);
      function top() {
        ref.current?.scrollTo(0, 0);
      }
      function go(k) {
        select(k);
        edit(null);
        show(null);
        note("");
        top();
      }
      useEffect(() => {
        try {
          window.localStorage.setItem(failureModeKey, failureMode);
        } catch {
        }
      }, [failureMode]);
      useEffect(() => {
        let live = true;
        async function refresh() {
          if (mutation.current) return;
          const n = seq.current;
          try {
            const a = await api({ op: "state" });
            if (live && n === seq.current) set(a);
          } catch (e) {
            if (live && n === seq.current) note(e.message);
          }
        }
        refresh();
        const timer = setInterval(refresh, 5e3);
        return () => {
          live = false;
          clearInterval(timer);
        };
      }, []);
      async function act(op, kind, item, data) {
        if (mutation.current || pending || op === "delete" && !window.confirm("\u786E\u8BA4\u5220\u9664\u6B64\u914D\u7F6E\uFF1F\u5DF2\u4FDD\u5B58\u7684\u5386\u53F2\u4E0D\u4F1A\u5220\u9664\u3002")) return;
        mutation.current = true;
        seq.current++;
        wait(true);
        note(op === "test" ? "\u8FDE\u63A5\u6D4B\u8BD5\u4E2D\u2026" : "");
        try {
          const result = await api({ op, kind, id: item?.id, rev: editor?.rev ?? c.rev, data });
          if (op === "detail") show(result);
          else if (op === "test") note(result.message);
          else {
            set(result);
            edit(null);
            if (op === "run") {
              select("history");
              note("");
            } else note("\u5DF2\u66F4\u65B0");
          }
        } catch (e) {
          note(e.message);
        } finally {
          seq.current++;
          mutation.current = false;
          wait(false);
          top();
        }
      }
      async function deleteFailedRun({ id }) {
        if (mutation.current) throw Error("\u53E6\u4E00\u4E2A\u64CD\u4F5C\u6B63\u5728\u8FDB\u884C\uFF0C\u8BF7\u7A0D\u540E\u91CD\u8BD5\u3002");
        mutation.current = true;
        seq.current++;
        setDeletePending(true);
        try {
          const result = await api({ op: "deleteFailedRun", id });
          setDeletedRunIds((ids) => ids.includes(id) ? ids : [...ids, id]);
          set(result);
          show((previous) => previous?.id === id ? null : previous);
          note("\u5DF2\u5220\u9664\u672C\u8F6E\u5168\u90E8\u5931\u8D25\u8BB0\u5F55\uFF1B\u8BA1\u5212\u4E0E\u6210\u529F\u8BB0\u5F55\u672A\u5220\u9664\u3002");
        } finally {
          seq.current++;
          mutation.current = false;
          setDeletePending(false);
        }
      }
      async function scorerRequest(op, data, rev = c.rev) {
        if (mutation.current) throw Error("\u53E6\u4E00\u4E2A\u64CD\u4F5C\u6B63\u5728\u8FDB\u884C\uFF0C\u8BF7\u7A0D\u540E\u91CD\u8BD5\u3002");
        mutation.current = true;
        seq.current++;
        wait(true);
        note("");
        try {
          const result = await api({ op, rev, ...data ? { data } : {} });
          if (op === "saveScorer") {
            const safe = result.state || result;
            if (!safe.scorer) throw Error("\u8BC4\u5206\u914D\u7F6E\u5DF2\u63D0\u4EA4\uFF0C\u4F46\u672A\u83B7\u5F97\u53EF\u9A8C\u8BC1\u72B6\u6001\uFF1B\u8BF7\u5237\u65B0\u786E\u8BA4\u3002");
            set(safe);
          }
          return result;
        } catch (e) {
          note(e.message);
          throw e;
        } finally {
          seq.current++;
          mutation.current = false;
          wait(false);
        }
      }
      const open = (r) => act("detail", "history", r), begin = (old) => {
        edit({ old, rev: c.rev });
        note("");
        top();
      };
      return /* @__PURE__ */ React.createElement("div", { className: "mm659", ref }, /* @__PURE__ */ React.createElement("style", null, css + galleryCss + enhancementCss + responsiveGalleryCss), /* @__PURE__ */ React.createElement("article", { className: tab === "gallery" ? "wide" : "" }, /* @__PURE__ */ React.createElement("header", { className: "row spread" }, /* @__PURE__ */ React.createElement("div", null, /* @__PURE__ */ React.createElement("h1", null, "\u6A21\u578B\u80FD\u529B\u76D1\u6D4B\u4E2D\u5FC3"), /* @__PURE__ */ React.createElement("p", null, c ? `${c.models.length} \u4E2A\u6A21\u578B\u3000${c.questions.length} \u9053\u9898\u3000${c.tasks.filter((t) => t.enabled).length} \u4E2A\u8BA1\u5212\u542F\u7528\u3000${c.busy.length} \u4E2A\u6267\u884C\u4E2D` : "\u6B63\u5728\u8FDE\u63A5\u5BBF\u4E3B\u2026")), /* @__PURE__ */ React.createElement("button", { type: "button", onClick: leave }, "\u8FD4\u56DE\u5BF9\u8BDD")), /* @__PURE__ */ React.createElement("nav", null, Object.entries(tabs).map(([k, v]) => /* @__PURE__ */ React.createElement("button", { type: "button", key: k, className: tab === k ? "on" : "", onClick: () => go(k) }, v))), c && ["home", "gallery", "history"].includes(tab) && !editor && /* @__PURE__ */ React.createElement(FailureFilter, { value: failureMode, onChange: setFailureMode }), (msg || c?.failure) && /* @__PURE__ */ React.createElement("div", { className: "notice", role: "status" }, c?.failure || msg), c && (detail ? /* @__PURE__ */ React.createElement(Detail, { r: detail, failureMode, onDelete: deleteFailedRun, deletePending: deletePending || pending, back: () => go(tab) }) : editor ? /* @__PURE__ */ React.createElement(Editor, { kind: tab, old: editor.old, c, pending, save: (v) => act("save", tab, editor.old, v), close: () => go(tab) }) : tab === "scorer" ? /* @__PURE__ */ React.createElement(ScorerSettings, { c, pending, request: scorerRequest }) : tab === "home" || tab === "gallery" ? /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement(Gallery, { key: "gallery", c, go, deletedRunIds, failureMode, onDelete: deleteFailedRun, deletePending: deletePending || pending, full: tab === "gallery" }), tab === "home" && /* @__PURE__ */ React.createElement(Home, { ...{ c, go, open, act, failureMode } })) : tab === "history" ? /* @__PURE__ */ React.createElement(History, { c, open, failureMode, onDelete: deleteFailedRun, deletePending: deletePending || pending }) : /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("div", { className: "row spread" }, /* @__PURE__ */ React.createElement("h2", null, tabs[tab], " \xB7 ", c[tab].length), /* @__PURE__ */ React.createElement("button", { type: "button", className: "primary", onClick: () => begin(null) }, "\uFF0B \u6DFB\u52A0", names[tab])), !c[tab].length && /* @__PURE__ */ React.createElement("div", { className: "empty" }, "\u5C1A\u672A\u6DFB\u52A0", names[tab]), c[tab].map((a) => /* @__PURE__ */ React.createElement("section", { className: "box row", key: a.id }, /* @__PURE__ */ React.createElement("div", { className: "fill" }, /* @__PURE__ */ React.createElement("h2", null, tab === "models" ? label(a) : tab === "questions" ? a.category : a.name), tab === "models" ? /* @__PURE__ */ React.createElement("p", null, a.url, " \xB7 ", a.configured ? "\u2022\u2022\u2022\u2022\u2022\u2022\u2022\u2022" : "\u672A\u914D\u7F6E\u5BC6\u94A5") : tab === "questions" ? /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("pre", { className: "clip" }, a.prompt), /* @__PURE__ */ React.createElement("p", null, a.answer ? rules[a.rule] : "\u4EBA\u5DE5\u5BF9\u6BD4", " \xB7 \u6743\u91CD ", a.weight), /* @__PURE__ */ React.createElement("small", null, a.reference ? "100 \u5206\u53C2\u8003\u56FE\uFF1A" + a.reference.name : "\u672A\u4E0A\u4F20\u89C6\u89C9\u53C2\u8003\u56FE\uFF08\u53EF\u5728\u7F16\u8F91\u4E2D\u4E0A\u4F20\uFF09")) : /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("p", null, a.models.length, " \u4E2A\u6A21\u578B \xD7 ", a.questions.length, " \u9898 \xD7 ", a.samples, " \u6B21 \xB7 ", a.mode === "daily" ? "\u6BCF\u65E5 " + a.time : `\u6BCF ${a.minutes} \u5206\u949F`), /* @__PURE__ */ React.createElement("small", null, a.enabled ? "\u4E0B\u6B21 " + date(a.next) : "\u8BA1\u5212\u5DF2\u6682\u505C"))), /* @__PURE__ */ React.createElement("div", { className: "row" }, tab === "models" && /* @__PURE__ */ React.createElement("button", { type: "button", disabled: pending, onClick: () => act("test", tab, a) }, "\u6D4B\u8BD5\u8FDE\u63A5"), tab === "tasks" && /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("button", { type: "button", disabled: pending || c.busy.includes(a.id), className: "primary", onClick: () => act("run", tab, a) }, c.busy.includes(a.id) ? "\u6267\u884C\u4E2D\u2026" : "\u7ACB\u5373\u8FD0\u884C"), /* @__PURE__ */ React.createElement("button", { type: "button", onClick: () => act("toggle", tab, a) }, a.enabled ? "\u6682\u505C" : "\u6062\u590D")), /* @__PURE__ */ React.createElement("button", { type: "button", onClick: () => begin(a) }, "\u7F16\u8F91"), /* @__PURE__ */ React.createElement("button", { type: "button", className: "bad", onClick: () => act("delete", tab, a) }, "\u5220\u9664"))))))));
    }
    return { inject: ["slots", "locale", "layout"], apply(ctx) {
      const id = pkg + ":monitor", layout = ctx.layout, leave = () => {
        if (layout.panelInfo.getSnapshot().activePanelId === id) layout.selectPanel(null);
      };
      ctx.effect(() => ctx.locale.register(id, { zh: { title: "\u6A21\u578B\u80FD\u529B\u76D1\u6D4B\u4E2D\u5FC3" }, en: { title: "Model Monitor" } }));
      const t = ctx.locale.bind(id);
      ctx.slots.inject("main", function* () {
        yield ctx.slots.register({ name: "main", key: id, inject: () => ({ leave }) }, Page);
        yield ctx.slots.inject("sidebar.panellist", () => ctx.slots.register({ name: "sidebar.panellist", id, locale: id, order: 45, label: () => t("title") }, Icon));
        yield leave;
      });
    } };
  } });
})();
