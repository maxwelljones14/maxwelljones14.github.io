/* Project page logic. Plain JS, no build step. Data comes from data.js (window.PAGE_DATA), written by build.py. */
(function () {
  "use strict";
  const D = window.PAGE_DATA;
  const $ = (s, el = document) => el.querySelector(s);
  const h = (tag, attrs = {}, ...kids) => {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (v == null || v === false) continue;
      if (k === "class") el.className = v;
      else if (k === "html") el.innerHTML = v;
      else if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
      else el.setAttribute(k, v === true ? "" : v);
    }
    for (const kid of kids.flat()) if (kid != null && kid !== false) el.append(kid.nodeType ? kid : document.createTextNode(kid));
    return el;
  };
  const esc = (s) => String(s).replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c]);

  /* ---------- video helpers ---------- */
  // Free-standing videos play while visible and show native controls on hover. Videos inside a sync group
  // ([data-sync], see syncBar) are driven only by the group's clock, so they never drift apart.
  const inGroup = (v) => !!v.closest("[data-sync]");
  const belowFigures = (v) => !v.closest("#teaser, #method, #interaction");
  const visible = new IntersectionObserver((entries) => {
    for (const e of entries) {
      const v = e.target;
      if (inGroup(v)) continue;
      v.dataset.vis = e.isIntersecting ? "1" : "0";
      if (belowFigures(v)) { v.controls = true; if (!e.isIntersecting) v.pause(); continue; }
      if (e.isIntersecting) v.play().catch(() => {}); // may fail if the lazy src is not set yet: retried on canplay below
      else v.pause();
    }
  }, { threshold: 0.15 });

  // Lazy loading: a video gets its src only when it comes within ~one screen of the viewport, so the figures at the
  // top are not stuck behind downloads of the (many) videos further down.
  const lazy = new IntersectionObserver((entries) => {
    for (const e of entries) if (e.isIntersecting) { const v = e.target; lazy.unobserve(v); if (!v.getAttribute("src") && v.dataset.src) v.src = v.dataset.src; }
  }, { rootMargin: "100% 0px" });
  function vid(src, cls) {
    if (!src) return h("div", { class: "missing" }, "not available");
    const v = h("video", { "data-src": src, muted: true, loop: true, playsinline: true, preload: "metadata", class: cls });
    v.muted = true;
    lazy.observe(v);
    // Figure videos (teaser/method) autoplay while visible. play() before the lazy src exists fails silently, so try
    // again once the video can play.
    v.addEventListener("canplay", () => { if (v.paused && v.dataset.vis === "1" && !inGroup(v) && !belowFigures(v)) v.play().catch(() => {}); });
    v.addEventListener("mouseenter", () => { if (!inGroup(v)) v.controls = true; });
    v.addEventListener("mouseleave", () => { if (!belowFigures(v) || inGroup(v)) v.controls = false; });
    visible.observe(v);
    return v;
  }
  const labeled = (label, src, ours) => h("div", {}, h("div", { class: "vlabel" + (ours ? " ours" : "") }, label), vid(src));

  /* Sync group: every video inside `container` follows one clock (seconds since the start). Play/pause, restart and the
     scrubber act on the whole group. Each frame, a video more than SEEK_TOL off the clock is re-seeked and a smaller drift is
     corrected by nudging its playbackRate. If any member is still buffering, the clock and every member wait for it. A shorter clip holds
     its last frame, and when the longest one ends they all restart together. Clicking any member toggles play. */
  const SEEK_TOL = 0.5; // s: drift below this is corrected by playbackRate, above it by a seek
  function syncBar(container) {
    container.dataset.sync = "1";
    const vids = () => [...container.querySelectorAll("video")];
    // Groups in the teaser and method figures autoplay. Everything below them starts paused at frame 0 with big buttons.
    let playing, scrubbing = false, onScreen = false, t = 0, last = null;
    const btn = h("button", { type: "button", class: "pp" }, "▶ Play");
    const range = h("input", { type: "range", min: 0, max: 1000, value: 0, "aria-label": "Scrub all videos" });
    const clock = h("span", { class: "clock" }, "0.0 s");
    const setPlaying = (p) => { playing = p; btn.textContent = p ? "❚❚ Pause" : "▶ Play"; };
    btn.onclick = () => setPlaying(!playing);
    const restart = h("button", { type: "button", onclick: () => { t = 0; } }, "⟲ Restart");
    container.addEventListener("click", (e) => { if (e.target.tagName === "VIDEO") setPlaying(!playing); });
    const dur = () => vids().reduce((m, v) => Math.max(m, v.duration || 0), 0);
    range.oninput = () => { scrubbing = true; t = (range.value / 1000) * dur(); };
    range.onchange = () => (scrubbing = false);
    new IntersectionObserver((es) => { onScreen = es[0].isIntersecting; }, { threshold: 0.05 }).observe(container);
    let near = false; // only groups near the viewport buffer whole clips (preload=auto)
    new IntersectionObserver((es) => { near = es[0].isIntersecting; }, { rootMargin: "100% 0px" }).observe(container);
    // Hooks for scripted tours: container.syncCtl.hold = true keeps the group on its last frame at the end instead of
    // looping (an "groupend" event fires once when it gets there); syncCtl.restart() jumps back to 0.
    let ended = false;
    container.syncCtl = { hold: false, wait: false, speed: 1, restart: () => { t = 0; ended = false; } }; // wait: keep at 0 until cleared; speed: playback rate

    function frame(now) {
      if (playing === undefined) { // first frame after insertion: decide autoplay from where the group sits
        if (!container.isConnected) { requestAnimationFrame(frame); return; }
        const auto = !!container.closest("#teaser, #method, #interaction");
        setPlaying(auto);
        bar.classList.toggle("big", !auto);
      }
      if (!container.isConnected) return; // redrawn away: stop this group
      const vs = vids(), D = dur();
      const stg = container.closest(".stage");
      const run = playing && onScreen && !scrubbing && D > 0 && !(stg && stg.dataset.primed === "0") && !container.syncCtl.wait;
      const need = (v) => v.duration && Math.min(t, v.duration) < v.duration - 0.05;
      const waiting = run ? vs.filter((v) => need(v) && v.readyState < 3) : [];
      const sp = container.syncCtl.speed || 1;
      if (run && !waiting.length && last != null) t += Math.min(0.1, (now - last) / 1000) * sp;
      last = now;
      if (run && t >= D) {
        if (container.syncCtl.hold) { t = D; if (!ended) { ended = true; container.dispatchEvent(new Event("groupend")); } }
        else { t = 0; container.dispatchEvent(new Event("groupend")); }
      }
      for (const v of vs) {
        v.loop = false; v.controls = false;
        if (near && v.preload !== "auto") v.preload = "auto";
        if (!v.duration) continue;
        const target = Math.min(t, v.duration - 0.04);
        // Seeks are expensive (the clips have one keyframe, so a seek decodes from frame 0) and each one drops the video
        // below readyState 3, which stops the clock. The old rule re-seeked every paused member when the clock resumed
        // and seeked back the member that had played ahead while buffering; each of those seeks stalled the clock again,
        // so on a slow link the group crawled (~0.13x real time at 1.5 Mbps) after every restart. Now:
        //  - while a member buffers, it keeps PLAYING (a paused element may never finish a seek or fetch more data)
        //    and the others pause where they are;
        //  - a member that ran ahead of the clock by < 3 s pauses until the clock catches up instead of seeking back;
        //  - only a real jump (restart, scrub, > 3 s ahead or > SEEK_TOL behind) seeks, and it plays while seeking.
        if (run && need(v) && waiting.length) {
          if (waiting.includes(v)) { if (v.paused) v.play().catch(() => {}); }
          else if (!v.paused) v.pause();
        } else if (run && need(v)) {
          const d = v.currentTime - target;
          if (d > SEEK_TOL && d < 3) { if (!v.paused) v.pause(); }
          else {
            if (Math.abs(d) > SEEK_TOL) { if (!v.seeking) v.currentTime = target; v.playbackRate = sp; }
            else v.playbackRate = sp * Math.max(0.85, Math.min(1.15, 1 - d * 1.5));
            if (v.paused) v.play().catch(() => {});
          }
        } else {
          if (!v.paused) v.pause();
          if (Math.abs(v.currentTime - target) > 0.05 && !v.seeking) v.currentTime = target;
        }
      }
      if (!scrubbing && D) range.value = Math.round((t / D) * 1000);
      clock.textContent = `${t.toFixed(1)} / ${D.toFixed(1)} s`;
      requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
    const bar = h("div", { class: "sync" }, btn, restart, range, clock);
    return bar;
  }

  function tabs(el, items, onPick, start = 0, cls = "tab") {
    el.innerHTML = "";
    const btns = items.map((it, i) => h("button", { type: "button", class: cls, onclick: () => pick(i) }, it));
    el.append(...btns);
    function pick(i) { btns.forEach((b, j) => b.classList.toggle("on", i === j)); onPick(i); }
    pick(start);
    return pick;
  }
  const img = (src, alt) => (src ? h("img", { src, alt: alt || "", loading: "lazy" }) : h("div", { class: "missing" }, "no image"));
  const promptBox = (label, text, extra) => h("div", { class: "prompt" + (extra ? " " + extra : "") }, h("b", {}, label), text);

  /* ---------- "Skip animations": every stepper shows each step's final state at once (remembered per browser) ---------- */
  let INSTANT = false;
  try { INSTANT = localStorage.getItem("skipAnim") === "1"; } catch (e) {}
  const STEPPERS = [];
  const animToggles = [];
  function setInstant(on) {
    INSTANT = on;
    try { localStorage.setItem("skipAnim", on ? "1" : "0"); } catch (e) {}
    document.body.classList.toggle("instant", on);
    animToggles.forEach((c) => (c.checked = on));
    STEPPERS.forEach((s) => s.redraw());
  }
  document.body.classList.toggle("instant", INSTANT);
  function animToggle() {
    const c = h("input", { type: "checkbox", onchange: (ev) => setInstant(ev.target.checked) });
    c.checked = INSTANT;
    animToggles.push(c);
    return h("label", { class: "switch anim-toggle", title: "Show each step's final state immediately instead of playing the typing / reveal animations" },
      c, "Skip animations");
  }

  /* ---------- stepper (teaser and method) ---------- */
  // steps: [{title, sub, dur (ms) | null, render(ctx)}]. Each step has its own clock, which only runs while every video in
  // the stage has loaded enough to play, so nothing (typing, timers, the progress bar) starts before the videos show.
  // ctx.later(fn, ms) / ctx.every(fn, ms) run on that clock and are dropped when the step changes. A step with dur null
  // ends itself: it reports progress with ctx.progress(0..1) and calls ctx.done(). There is no autoplay to the next step:
  // once the step's animation is over (dur) and every video in it has played through once, a "Next" button appears at the
  // bottom right. ctx.playing is true until the reader touches a control in the stage (it stops scripted demos).
  function stepper(stage, bar, steps) {
    let cur = 0, demo = true, sc = 0, last = null, tasks = [], selfProg = 0, selfDone = false, complete = false;
    const els = steps.map((s, i) => h("div", { class: "step", "data-i": i, onclick: () => go(i) }, s.title, h("small", {}, s.sub), h("div", { class: "bar" })));
    bar.style.gridTemplateColumns = `repeat(${steps.length}, 1fr)`;
    bar.append(...els);
    bar.before(h("div", { class: "anim-row" }, animToggle()));
    const nextBtn = h("button", { type: "button", class: "next-btn", onclick: () => go(cur + 1) }, "Next ", h("span", { class: "arr" }, "→"));
    const nextRow = h("div", { class: "next-row" }, nextBtn);
    stage.addEventListener("pointerdown", (e) => { if (e.target.closest("input, button:not(.next-btn), label, .cell9")) demo = false; });
    const ctx = {
      later: (fn, ms) => tasks.push({ at: sc + ms, fn }),
      every: (fn, ms) => tasks.push({ at: sc + ms, every: Math.max(10, ms), fn }),
      progress: (f) => { selfProg = Math.max(0, Math.min(1, f)); },
      done: () => { selfDone = true; selfProg = 1; },
      get playing() { return demo; },
    };
    // A step starts (clock, timers, its synced videos) only once every video in the stage is fully buffered ("primed");
    // after that the clock only pauses while a video is starved (readyState < 3), e.g. after a slider switches the clip.
    const full = (v) => v.error || (v.getAttribute("src") ? v.duration > 0 && v.buffered.length > 0 && v.buffered.end(v.buffered.length - 1) >= v.duration - 0.2
                                                           : !v.dataset.src);
    const playable = (v) => v.error || (v.getAttribute("src") ? v.readyState >= 3 : !v.dataset.src);
    // Browsers may stop buffering a paused video well before its end, so "fully buffered" alone can wait forever on a
    // slow link. A step is also primed when every clip reports HAVE_ENOUGH_DATA, 4 s after every clip became playable,
    // or 12 s after the step started, whichever comes first.
    let primed = false, stepStart = 0, playableSince = null;
    const ready = () => {
      const vs = [...stage.querySelectorAll("video")];
      if (!primed) {
        const now = performance.now();
        const allPlayable = vs.every(playable);
        if (allPlayable) { if (playableSince == null) playableSince = now; } else playableSince = null;
        primed = vs.every((v) => full(v) || v.readyState >= 4) || (playableSince != null && now - playableSince > 4000) || now - stepStart > 12000;
        stage.dataset.primed = primed ? "1" : "0";
        return primed;
      }
      return vs.every(playable);
    };
    // A video counts as watched once its playhead has been within 0.3 s of its end (looping or holding the last frame).
    const watched = (v) => {
      if (v.error || (!v.getAttribute("src") && !v.dataset.src)) return true;
      if (!(v.duration > 0)) return false;
      v._maxT = Math.max(v._maxT || 0, v.currentTime);
      return v._maxT >= v.duration - 0.3;
    };
    function go(i) {
      cur = i; sc = 0; selfProg = 0; selfDone = false; complete = false; demo = true; tasks = [];
      primed = false; stepStart = performance.now(); playableSince = null; stage.dataset.primed = "0";
      els.forEach((s, j) => { s.classList.toggle("on", i === j); s.querySelector(".bar").style.width = "0"; });
      stage.style.borderColor = `var(--s${i + 1})`;
      stage.innerHTML = "";
      stage.append(steps[i].render(ctx));
      nextBtn.style.setProperty("--c", `var(--s${Math.min(i + 2, steps.length)})`);
      nextRow.hidden = true;
      if (i < steps.length - 1) stage.append(nextRow);
      stage.querySelectorAll("video").forEach((v) => { v.preload = "auto"; });
    }
    function loop(now) {
      const dt = last == null ? 0 : Math.min(100, now - last);
      last = now;
      if (INSTANT && stage.isConnected) { primed = true; stage.dataset.primed = "1"; }
      const ok = stage.isConnected && (INSTANT || ready());
      stage.classList.toggle("loading", !ok);
      if (ok) {
        sc += INSTANT ? 1e9 : dt;
        for (let n = 0; n < (INSTANT ? 5000 : 50); n++) { // run due timers (bounded so a long stall cannot burst-fire)
          const due = tasks.filter((t) => t.at <= sc);
          if (!due.length) break;
          for (const t of due) { t.fn(); if (t.every) t.at += t.every; else tasks.splice(tasks.indexOf(t), 1); }
        }
      }
      const d = steps[cur].dur;
      const timeDone = d ? sc >= d : selfDone;
      const vs = [...stage.querySelectorAll("video")];
      const nWatched = vs.filter(watched).length;
      if (!complete && INSTANT) { complete = true; els[cur].querySelector(".bar").style.width = "100%"; nextRow.hidden = false; }
      if (!complete) {
        const vf = vs.reduce((m, v) => Math.min(m, v.duration > 0 ? Math.min(1, (v._maxT || 0) / (v.duration - 0.3)) : 0), 1); // slowest clip's progress
        const f = d ? Math.min(sc / d, vf) : selfDone ? 1 : Math.max(selfProg, vf * 0.99);
        els[cur].querySelector(".bar").style.width = Math.min(100, f * 100) + "%";
        if (timeDone && nWatched === vs.length) {
          complete = true;
          els[cur].querySelector(".bar").style.width = "100%";
          nextRow.hidden = false;
        }
      }
      requestAnimationFrame(loop);
    }
    go(0);
    // Start step 1 (its clock and typing) when the figure first scrolls into view.
    const io = new IntersectionObserver((es) => { if (es[0].isIntersecting) { io.disconnect(); go(0); } }, { threshold: 0.3 });
    io.observe(stage);
    requestAnimationFrame(loop);
    STEPPERS.push({ redraw: () => go(cur) });
    return { go };
  }

  /* ---------- Python syntax colouring (VS Code Dark+ palette), line by line so diffs keep their +/- marks ---------- */
  const PY_KW = new Set("False None True and as assert async await break class continue def del elif else except finally for from global if import in is lambda nonlocal not or pass raise return try while with yield".split(" "));
  const PY_BI = new Set("print range len min max abs int float str list dict tuple set enumerate zip sorted sum round isinstance getattr setattr hasattr super".split(" "));
  const PY_CONST = new Set(["True", "False", "None", "self", "def", "class", "lambda"]);
  function pyLine(line, st) {
    const sp = (c, t) => `<span class="py-${c}">${esc(t)}</span>`;
    let out = "", i = 0, after = "";
    if (st.tri) {
      const k = line.indexOf(st.tri);
      if (k < 0) return sp("s", line);
      out += sp("s", line.slice(0, k + 3)); i = k + 3; st.tri = null;
    }
    while (i < line.length) {
      const rest = line.slice(i);
      let m;
      if (rest[0] === "#") { out += sp("c", rest); break; }
      if ((m = rest.match(/^[rbfuRBFU]{0,2}("""|''')/))) {
        const k = line.indexOf(m[1], i + m[0].length);
        if (k < 0) { out += sp("s", rest); st.tri = m[1]; break; }
        out += sp("s", line.slice(i, k + 3)); i = k + 3; continue;
      }
      if ((m = rest.match(/^[rbfuRBFU]{0,2}("([^"\\]|\\.)*"?|'([^'\\]|\\.)*'?)/))) { out += sp("s", m[0]); i += m[0].length; continue; }
      if ((m = rest.match(/^@[\w.]+/))) { out += sp("f", m[0]); i += m[0].length; continue; }
      if ((m = rest.match(/^(0x[\da-fA-F]+|\d+\.?\d*([eE][-+]?\d+)?|\.\d+)/))) { out += sp("n", m[0]); i += m[0].length; continue; }
      if ((m = rest.match(/^[A-Za-z_]\w*/))) {
        const w = m[0], call = /^\s*\(/.test(line.slice(i + w.length));
        if (after === "def") out += sp("f", w);
        else if (after === "class") out += sp("t", w);
        else if (PY_CONST.has(w)) out += sp("kc", w);
        else if (PY_KW.has(w)) out += sp("k", w);
        else if (PY_BI.has(w)) out += sp("t", w);
        else if (call) out += sp("f", w);
        else if (/^[A-Z][A-Z0-9_]+$/.test(w)) out += sp("cst", w);
        else out += sp("v", w);
        after = w; i += w.length; continue;
      }
      out += esc(rest[0]); if (!/\s/.test(rest[0])) after = ""; i++;
    }
    return out;
  }
  const pyBlock = (code) => { const st = {}; return code.split("\n").map((l) => pyLine(l, st)).join("\n"); };
  function codeLines(lines, diff) {
    const st = {};
    return lines.map((l, i) => {
      const d = diff && diff[i], s = pyLine(l, st);
      if (d === "+") return `<span class="add">+ ${s}</span>`;
      if (d === "-") return `<span class="del">- ${s}</span>`;
      return diff ? "  " + s : s;
    }).join("\n");
  }
  // line diff (LCS) of two short programs -> {lines, marks}
  function lineDiff(a, b) {
    const n = a.length, m = b.length, L = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(0));
    for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) L[i][j] = a[i] === b[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
    const lines = [], marks = [];
    let i = 0, j = 0;
    while (i < n || j < m) {
      if (i < n && j < m && a[i] === b[j]) { lines.push(a[i]); marks.push(""); i++; j++; }
      else if (j < m && (i >= n || L[i][j + 1] >= L[i + 1][j])) { lines.push(b[j]); marks.push("+"); j++; }
      else { lines.push(a[i]); marks.push("-"); i++; }
    }
    return { lines, marks };
  }
  function typeText(el, text, cps, ctx, onDone) {
    if (INSTANT) { el.textContent = text; if (onDone) onDone(); return; }
    let i = 0, done = false;
    el.classList.add("typing");
    ctx.every(() => {
      if (i <= text.length) el.textContent = text.slice(0, i++);
      else if (!done) { done = true; el.classList.remove("typing"); if (onDone) onDone(); }
    }, 1000 / cps);
  }
  const placeholderNote = (on, what) => (on ? h("div", { class: "phnote" }, "Placeholder: " + what) : null);
  const chat = (who, text, cls) => h("div", { class: "bubble " + (cls || "") }, h("b", {}, who), h("span", {}, text));

  /* ---------- teaser: generation -> chat edit -> semantic sliders ---------- */
  function teaser() {
    const T = D.teaser, [g, e, s] = T.steps;
    const ph = T.placeholder;
    const pair = (a, b) => { const gr = h("div", { class: "grid g2" }, a, b); return [gr, syncBar(gr)]; };
    const renderOrVideo = (st, lab) => st.video
      ? pair(labeled("Program render (sim)", st.motion_ref), labeled(lab || "Generated video", st.video, true))
      : [labeled("Program render (sim)", st.motion_ref, true)];
    const codeBox = (title, p) => p && p.code ? h("details", { class: "codewrap" }, h("summary", {}, title), h("pre", { class: "code", html: programHtml(p) })) : null;
    const steps = [
      { title: "1. Generate", sub: "photo + actor + prompt → program → video", dur: 3000, render: () => h("div", {},
          placeholderNote(ph, "existing orca render (the final one drops the rocking and the getaway)."),
          h("div", { class: "teaser-layout" },
            h("div", { class: "fade" }, ...(() => { const r = renderOrVideo(g); if (r.length === 1) { const gr = h("div", {}, r[0]); return [gr, syncBar(gr)]; } return r; })(),
              codeBox("Generated motion program", g.program)),
            h("div", { class: "fade d1" }, h("div", { class: "inputs-row" }, h("div", {}, h("div", { class: "vlabel" }, "Scene photo"), img(T.scene)), h("div", {}, h("div", { class: "vlabel" }, "Actor"), img(T.actor))),
              promptBox("Motion prompt", g.prompt)))) },
      // The user's request types out first; only then do the before/after videos appear and start (from 0).
      { title: "2. Edit by chat", sub: "the agent revises the same program", dur: Math.ceil(e.instruction.length / 45 * 1000) + 700, /* typing + pause; Next then waits for the clip to play once */ render: (ctx) => {
          const typed = h("span", {});
          const bub = h("div", { class: "bubble user" }, h("b", {}, "User"), typed);
          const vids = g.video && e.video;
          const [gr, sb] = pair(labeled("Before (generation)", vids ? g.video : g.motion_ref), labeled("After the edit", vids ? e.video : e.motion_ref, true));
          gr.syncCtl.wait = true;
          const out = h("div", { class: "after-typing" }, gr, sb, codeBox("Program diff", e.program));
          typeText(typed, e.instruction, 45, ctx, () => ctx.later(() => { out.classList.add("shown"); gr.syncCtl.restart(); gr.syncCtl.wait = false; }, 500));
          return h("div", {}, placeholderNote(ph, "edit render in progress."),
            h("div", { class: "teaser-layout" }, out, h("div", {}, bub)));
        } },
      { title: "3. Semantic sliders", sub: "named parameters, 16 pre-rendered combinations", dur: null, render: (ctx) => {
          const typed = h("span", {});
          typeText(typed, s.instruction, 70, ctx);
          // After the first clip plays once, a hint invites the reader to move the sliders (no automatic tour).
          const hint = h("div", { class: "try-hint", hidden: !INSTANT }, h("span", { class: "hand" }, "↖"), h("div", {}, h("b", {}, "Try changing the sliders yourself!"),
            h("small", {}, "Each combination is a pre-rendered edit of the same program.")));
          const grid = sliderGrid(s, ctx, () => { hint.hidden = false; }, () => { hint.hidden = true; });
          return h("div", {}, placeholderNote(ph, "the 16 grid cells reuse existing orca renders until the slider renders finish."),
            h("div", { class: "teaser-layout" },
              h("div", { class: "fade d2" }, grid, codeBox("Program diff", s.program)),
              h("div", { class: "slider-side" }, h("div", { class: "bubble user" }, h("b", {}, "User"), typed), hint)));
        } },
    ];
    stepper($("#teaser-stage"), $("#teaser-steps"), steps);
  }

  // Two 4-stop sliders over pre-rendered cells. The selected clip loops; when it has played once, onFirstEnd() shows a
  // "try it yourself" hint, and touching any control calls onTouch() to hide it. "All 16" shows the whole grid in sync.
  function sliderGrid(S, ctx, onFirstEnd, onTouch) {
    const [P, Q] = S.params;
    const st = { i: P.default_index ?? 1, j: Q.default_index ?? 1, all: false, touched: false };
    const cellAt = (i, j) => S.grid.find((c) => c.i === i && c.j === j);
    const wrap = h("div", {});
    const view = h("div", {});
    const main = h("video", {});
    const fmt = (p, v) => `${v}${p.suffix || ""}`;
    const mk = (p, key) => {
      const val = h("b", {});
      const r = h("input", { type: "range", min: 0, max: p.values.length - 1, step: 1, value: st[key] });
      r.oninput = () => { touch(); st[key] = +r.value; update(); };
      const ticks = h("div", { class: "ticks" }, p.values.map((v) => h("span", {}, fmt(p, v))));
      return { el: h("div", { class: "slider" }, h("div", { class: "slabel" }, p.label, " ", val), r, ticks), r, val };
    };
    const sp = mk(P, "i"), sq = mk(Q, "j");
    const allT = h("label", { class: "switch" }, h("input", { type: "checkbox", onchange: (ev) => { touch(); st.all = ev.target.checked; drawView(); } }), "Show all 16 at once");
    function drawView() {
      view.innerHTML = "";
      if (st.all) {
        const gr = h("div", { class: "grid g4 tight" });
        for (let i = P.values.length - 1; i >= 0; i--) for (let j = 0; j < Q.values.length; j++) {
          const c = cellAt(i, j);
          gr.append(h("div", { class: "gcell", "data-i": i, "data-j": j }, h("div", { class: "vlabel" }, `${fmt(P, P.values[i])} · ${fmt(Q, Q.values[j])}`), vid(c && (c.video || c.motion_ref))));
        }
        view.append(gr, syncBar(gr));
      } else {
        const c = cellAt(st.i, st.j);
        const box = h("div", {}, h("div", { class: "vlabel ours" }, "Selected render"), vid(c && (c.video || c.motion_ref)));
        view.append(box, syncBar(box));
        box.addEventListener("groupend", firstEnd);
      }
      update();
    }
    function update() {
      sp.r.value = st.i; sq.r.value = st.j;
      sp.val.textContent = fmt(P, P.values[st.i]); sq.val.textContent = fmt(Q, Q.values[st.j]);
      view.querySelectorAll(".gcell").forEach((b) => b.classList.toggle("on", +b.dataset.i === st.i && +b.dataset.j === st.j));
      if (!st.all) {
        const c = cellAt(st.i, st.j), v = view.querySelector("video"), src = c && (c.video || c.motion_ref);
        if (v && src && !v.src.endsWith(src)) v.src = src;
      }
    }
    let ended = false;
    function firstEnd() { if (ended) return; ended = true; ctx.done(); if (!st.touched && onFirstEnd) onFirstEnd(); }
    function touch() { st.touched = true; if (onTouch) onTouch(); }
    ctx.progress(0);
    wrap.append(h("div", { class: "sliderpanel one" }, h("div", {}, sp.el, sq.el, allT)), view);
    drawView();
    return wrap;
  }

  /* ---------- method stepper ---------- */
  function method() {
    const M = D.method, SLOW = 1.5;
    const PROGRAM = ["scene = build_scene(photo)          # vision tools: depth, segmentation",
                     "ref = get_motion(\"jump_onto\")       # retrieved motion code (adapted below)", "",
                     "# raccoon-specific skills the agent writes for this actor", ...M.skills, "", ...M.program];
    const steps = [
      { title: "1. Inputs", sub: "photo, actor, prompt", dur: 4000, render: () => h("div", { class: "row slow" },
          placeholderNote(M.placeholder, "old raccoon renders until the re-authored motion is rendered."),
          h("div", { class: "col fade" }, h("div", { class: "vlabel" }, "Scene photograph"), img(M.scene)),
          h("div", { class: "col fade d1", style: "max-width:220px" }, h("div", { class: "vlabel" }, "Actor image"), img(M.actor)),
          h("div", { class: "col fade d2" }, promptBox("Motion prompt", M.prompt))) },
      { title: "2. Program authoring", sub: "LLM agent + tools + library", dur: (1800 + PROGRAM.length * 220) * SLOW + 800, /* until the program has typed out */ render: (ctx) => {
          const pre = h("pre", { class: "code" });
          ctx.later(() => {
            let i = 0;
            pre.classList.add("typing");
            ctx.every(() => { if (i < PROGRAM.length) pre.innerHTML = codeLines(PROGRAM.slice(0, ++i)); else pre.classList.remove("typing"); }, 220 * SLOW);
          }, 1800 * SLOW);
          return h("div", { class: "slow" },
            h("div", { class: "row", style: "align-items:flex-start" },
              h("div", { class: "col fade", style: "flex:0 0 190px" },
                h("div", { class: "box", style: "--c:var(--s2)" }, "Motion author", h("br"), h("small", {}, "(LLM agent)")),
                h("div", { class: "vlabel", style: "margin-top:.8rem" }, "Vision tools"),
                h("div", { class: "grid g2 tools" }, img(M.depth, "depth"), img(M.segment, "segmentation"))),
              h("div", { class: "col fade d1", style: "flex:1 1 300px" },
                h("div", { class: "vlabel" }, "Motion library: retrieved code"),
                h("div", { class: "cards" }, M.cards.map((c) => h("figure", {}, vid(c.clip), h("figcaption", {}, c.skill, h("small", {}, c.id))))),
                h("div", { class: "grid g2 scene360 fade d2" },
                  h("div", {}, h("div", { class: "vlabel" }, "Scene photo"), img(M.scene)),
                  h("div", {}, h("div", { class: "vlabel" }, "Generated Blender scene (360°)"),
                    M.turntable ? vid(M.turntable) : h("div", { class: "missing" }, "360° turntable rendering…")))),
              h("div", { class: "col fade d1", style: "flex:1.4 1 340px" }, h("div", { class: "vlabel" }, "Motion program"), pre)));
        } },
      { title: "3. Rendering + generation", sub: "render → video model", dur: 4000, render: () => h("div", { class: "row slow" },
          h("div", { class: "col fade" }, h("div", { class: "vlabel" }, "Render of the program (motion reference)"), vid(M.motion_ref)),
          h("div", { class: "fade d1", style: "flex:0 0 160px" }, h("div", { class: "vlabel" }, "First-frame reference"), img(M.first_frame)),
          h("div", { class: "arrow fade d2" }, "→"),
          h("div", { class: "box fade d2", style: "--c:var(--s3);flex:0 0 auto" }, "Video", h("br"), "model"),
          h("div", { class: "arrow fade d3" }, "→"),
          h("div", { class: "col fade d3", style: "flex:1.3 1 260px" }, h("div", { class: "vlabel ours" }, "Generated video"),
            M.video ? vid(M.video) : h("div", { class: "missing" }, "video-model render pending"))) },
      { title: "4. Editing", sub: "revise the same program", dur: 3000, render: () => {
          const d = lineDiff(M.program, M.edit_program);
          const before = M.video && M.edit_video ? M.video : M.motion_ref, after = M.video && M.edit_video ? M.edit_video : M.edit_motion_ref;
          const g = h("div", { class: "grid g2" }, labeled("Before edit", before), labeled("After edit", after, true));
          return h("div", { class: "slow" },
            h("div", { class: "row", style: "align-items:flex-start" },
              h("div", { class: "col fade", style: "flex:1 1 280px" }, promptBox("User edit", M.edit_instruction, "instruction"),
                h("div", { class: "vlabel", style: "margin-top:.6rem" }, "Revised program (only the affected lines change)"),
                h("pre", { class: "code fade d1", html: codeLines(d.lines, d.marks) })),
              h("div", { class: "col fade d2", style: "flex:1.6 1 380px" }, g, syncBar(g))));
        } },
    ];
    stepper($("#method-stage"), $("#method-steps"), steps);
  }

  /* ---------- program views ---------- */
  function programHtml(p) {
    if (!p || !p.code) return "# (no program recorded)";
    if (p.kind !== "diff") return pyBlock(p.code);
    const st = {};
    return p.code.split("\n").map((l) => {
      if (l.startsWith("+++") || l.startsWith("---") || l.startsWith("@@") || l.startsWith("diff ")) return `<span class="hunk">${esc(l)}</span>`;
      const body = pyLine(l.slice(1), st), mark = esc(l[0] || "");
      if (l.startsWith("+")) return `<span class="add">${mark}${body}</span>`;
      if (l.startsWith("-")) return `<span class="del">${mark}${body}</span>`;
      return mark + body;
    }).join("\n");
  }
  const PROGRAM_TITLE = { full: "Generated motion program", edit: "Program diff",
                          diff: "Changes to the motion program for this edit (diff against the previous version)", none: "Program" };
  /* ---------- retrieval ---------- */
  // Right-column "what to look for" card per retrieval example (same look as the baseline notes).
  const RET_NOTES = {
    mit_closet_img00297__corgi: ["Compare the dog's jump up and jump down, as well as its final run to the left, toward the middle, across the two versions."],
  };
  function retrieval() {
    const body = $("#retrieval-body");
    const rtabs = $("#retrieval-tabs");
    if (D.retrieval.length < 2) rtabs.remove(); // a single example needs no tab button
    tabs(D.retrieval.length < 2 ? h("div") : rtabs, D.retrieval.map((r) => r.label), (i) => {
      const r = D.retrieval[i];
      body.innerHTML = "";
      const g = h("div", { class: "grid g2 ret-grid" },
        labeled("Without retrieval: program render", r.without.motion_ref), labeled("Without retrieval: video", r.without.video),
        labeled("With retrieval: program render", r.with.motion_ref, true), labeled("With retrieval: video", r.with.video, true));
      const all = h("div", {},
        h("div", { class: "vlabel", style: "margin-top:.8rem" }, `Retrieved from the motion library (${r.cards[0] ? r.cards[0].body_plan : ""})`),
        h("div", { class: "cards", style: "margin-bottom:1rem" }, r.cards.map((c) => h("figure", {}, vid(c.clip), h("figcaption", {}, c.skill, h("small", {}, c.id))))),
        g);
      const notes = RET_NOTES[r.id] || [];
      body.append(h("div", { class: "ret-layout" + (notes.length ? " has-notes" : "") },
        h("div", {}, promptBox("Motion prompt", r.prompt), all, syncBar(all)),
        notes.length ? h("aside", { class: "blnotes" }, h("b", {}, "What to look for"), h("ul", {}, notes.map((t) => h("li", {}, t)))) : null));
    });
  }

  /* ---------- baselines: one row per method, columns = generation + successive edits ---------- */
  const BL = [["e2e", "E2E-SD", "E2E-SD: Seedance 2.0 receives the scene photo, actor image and prompt (for edits: the previous video and the instruction). No control signal."],
              ["lcv", "LCV", "LCV: LooseControl-style oriented 3D boxes for the scene and actor, keyframed by an LLM and rendered as DNOCS for the video model."],
              ["neural", "Neural-Mot", "Neural-Mot: TRELLIS mesh + UniRig skeleton + UniMate motion clips placed by an LLM agent, rendered untextured for the video model."],
              ["ours", "Ours", "Ours: the agent's motion program, rendered untextured and given to Seedance 2.0 with the first frame."]];
  // Right-column notes on where a baseline fails, per example and baseline. Each line is [first edit it applies to, text]:
  // 0 = already visible in the generated video; n = shown only once "Edits shown" >= n, i.e. when that edit is on screen.
  const BL_NOTES = {
    mit_garage_img00531__rc_dump_truck: {
      lcv: [[1, "LCV's control signal is bounding boxes, which cannot encode orientation. The truck's orientation is therefore not preserved across edits and may not follow the prompt."]],
      e2e: [[1, "End-to-end editing struggles to change the angle of the truck bed at the end of the video."],
            [2, "It also struggles to move the truck to the garbage bag."],
            [3, "It struggles to change the number of tips."]],
    },
    mit_children_room_img00214__small_humanoid_toy_robot: {
      e2e: [[1, "End-to-end Seedance has trouble producing multiple forward rolls."],
            [2, "It has trouble changing the speed of the motion in the video."]],
      lcv: [[0, "LooseControlVideo struggles to handle fast motion such as rolling."],
            [1, "Because it conditions only on bounding boxes, it also has trouble keeping the motion consistent between videos."]],
      neural: [[0, "The motion planner struggles with full-body movements like rolls in general, producing unrealistic motion."]],
    },
    mit_museum_img00937__life_size_wooden_artist_s_mannequin: {
      e2e: [[1, "End-to-end Seedance struggles to change the bow height from a full bow to a half bow."],
            [2, "It struggles to replay the action multiple times."],
            [3, "It struggles to update the intermediate motion."]],
      lcv: [[0, "LooseControlVideo's control signal is boxes, so it struggles to model stepping up onto an object: the mannequin jumps onto the bench instead."],
            [0, "It also struggles with bowing, which a bounding box cannot easily represent."]],
      neural: [[0, "The step-up may not look realistic, because the animation was generated independently of the scene."],
               [1, "The method struggles to distinguish a full bow from a half bow."]],
    },
  };
  const CTRL_MODES = [["off", "Hidden"], ["side", "Below each video"], ["overlay", "Overlay"]];
  const shortCtl = (l) => l.replace(/ \(input to the video model\)/, "");
  function baselines() {
    const body = $("#baselines-body");
    const st = { ex: 0, n: 2, ctrl: "side", lcv: 0, alpha: 0.55, bl: "e2e" };
    const thumbs = h("div", { class: "thumbs" });
    const ctl = h("div", { class: "controls-row" });
    // One baseline at a time, always above Ours: a big segmented switch picks which one.
    const pickBtns = BL.filter((b) => b[0] !== "ours").map(([key, name]) =>
      h("button", { type: "button", class: "tab big blpick-btn", "data-k": key, onclick: () => { if (st.bl !== key) { st.bl = key; drawPick(); drawOut(); } } }, name));
    const pickDesc = h("div", { class: "blpick-desc" });
    const picker = h("div", { class: "blpick" }, h("div", { class: "blpick-label" }, "Compare Ours against"), h("div", { class: "blpick-seg" }, pickBtns), pickDesc);
    function drawPick() {
      pickBtns.forEach((b) => b.classList.toggle("on", b.dataset.k === st.bl));
      pickDesc.textContent = BL.find((b) => b[0] === st.bl)[2];
    }
    const out = h("div", {});
    body.append(thumbs, picker, ctl, out);
    drawPick();
    D.baselines.forEach((e, i) => thumbs.append(h("button", { type: "button", class: "thumb", onclick: () => { st.ex = i; draw(); } }, img(e.thumb), e.label)));
    const group = (label, el) => h("div", { class: "tabs", style: "margin:0" }, h("span", { class: "tablabel" }, label), el);
    function draw() {
      [...thumbs.children].forEach((b, i) => b.classList.toggle("on", i === st.ex));
      const e = D.baselines[st.ex];
      ctl.innerHTML = "";
      const nT = h("div", { class: "tabs", style: "margin:0" }), ctT = h("div", { class: "tabs", style: "margin:0" }), lcvT = h("div", { class: "tabs", style: "margin:0" });
      const lcvG = group("LCV control", lcvT);
      lcvG.classList.add("lcvonly");
      const alpha = h("label", { class: "alpha" }, "Overlay opacity",
        h("input", { type: "range", min: 0, max: 100, value: Math.round(st.alpha * 100), oninput: (ev) => {
          st.alpha = ev.target.value / 100;
          out.querySelectorAll("video.ovl").forEach((v) => (v.style.opacity = st.alpha));
        } }));
      const vis = () => { alpha.hidden = st.ctrl !== "overlay"; lcvG.hidden = st.ctrl === "off" || st.bl !== "lcv"; };
      ctl.vis = vis;
      ctl.append(group("Edits shown", nT), group("Control signal", ctT), lcvG, alpha);
      const maxN = e.edits.length;
      tabs(nT, Array.from({ length: maxN + 1 }, (_, k) => String(k)), (k) => { if (k !== st.n) { st.n = k; drawOut(); } }, Math.min(st.n, maxN), "tab small");
      tabs(ctT, CTRL_MODES.map((m) => m[1]), (k) => { const m = CTRL_MODES[k][0]; if (m !== st.ctrl) { st.ctrl = m; vis(); drawOut(); } }, CTRL_MODES.findIndex((m) => m[0] === st.ctrl), "tab small");
      tabs(lcvT, ["DNOCS box render", "Boxes on photo"], (k) => { if (k !== st.lcv) { st.lcv = k; drawOut(); } }, st.lcv, "tab small");
      vis();
      drawOut();
    }
    function cell(key, m) {
      const ctrls = (m && m.controls) || [];
      const c = ctrls[key === "lcv" ? Math.min(st.lcv, ctrls.length - 1) : 0];
      const el = h("div", { class: "blcell" });
      if (!m || !m.video) { el.append(h("div", { class: "missing" }, "not available")); return el; }
      if (st.ctrl === "overlay" && c) {
        const o = vid(c.src, "ovl");
        o.style.opacity = st.alpha;
        o.style.mixBlendMode = c.blend === "screen" ? "screen" : "normal";
        el.append(h("div", { class: "ovwrap" }, vid(m.video), o));
      } else el.append(vid(m.video));
      if (st.ctrl === "side") el.append(c ? h("div", { class: "ctl" }, h("div", { class: "vlabel", title: c.label }, "Control: " + shortCtl(c.label)), vid(c.src))
                                          : h("div", { class: "nocontrol" }, "No control signal: prompt only"));
      if (st.ctrl === "overlay" && !c) el.append(h("div", { class: "nocontrol" }, "No control signal"));
      return el;
    }
    function drawOut() {
      const e = D.baselines[st.ex];
      out.innerHTML = "";
      const cols = [{ head: "Generated video", sub: "from the motion prompt", methods: e.generation },
                    ...e.edits.slice(0, st.n).map((x) => ({ head: x.label, sub: x.instruction, methods: x.methods }))];
      // At least two column slots, so "0 edits" shows the generated video at the same size as with one edit
      // (an empty slot is left on the right instead of stretching one video across the whole width).
      const slots = Math.max(cols.length, 2), pad = () => Array.from({ length: slots - cols.length }, () => h("div", {}));
      const table = h("div", { class: "bltable", style: `grid-template-columns: 92px repeat(${slots}, minmax(0, 1fr))` });
      table.append(h("div", {}));
      cols.forEach((c, k) => table.append(h("div", { class: "blhead" + (k ? " edit" : "") }, h("b", {}, c.head), h("span", { title: c.sub }, c.sub))));
      table.append(...pad());
      if (ctl.vis) ctl.vis();
      for (const [key, name] of BL.filter((b) => b[0] === st.bl || b[0] === "ours")) {
        table.append(h("div", { class: "blrow" + (key === "ours" ? " ours" : "") }, name));
        cols.forEach((c) => table.append(cell(key, c.methods[key])));
        table.append(...pad());
      }
      const scroller = h("div", { class: "blscroll" }, table);
      // only the notes whose edit is on screen (edit index <= number of edits shown)
      const allNotes = (BL_NOTES[e.id] || {})[st.bl] || [];
      const notes = allNotes.filter(([k]) => k <= st.n).map(([, text]) => text);
      const blName = BL.find((b) => b[0] === st.bl)[1];
      // The notes column is reserved whenever this baseline has notes for the example (an empty slot until they apply),
      // so the videos keep the same size when "Edits shown" changes.
      out.append(h("div", { class: "bl-layout" + (allNotes.length ? " has-notes" : "") },
        h("aside", { class: "blinputs" },
          h("div", { class: "vlabel" }, "Scene"), img(e.scene), h("div", { class: "vlabel" }, "Actor"), h("div", { style: "max-width:140px" }, img(e.actor)),
          promptBox("Motion prompt", e.prompt)),
        h("div", {}, scroller, syncBar(table)),
        notes.length ? h("aside", { class: "blnotes" }, h("b", {}, `Where ${blName} falls short`), h("ul", {}, notes.map((t) => h("li", {}, t))))
                     : allNotes.length ? h("div", {}) : null));
      out.append(h("div", { class: "note" }, "Edits are successive: each one is applied to the previous column's result of the same method",
        st.bl === "e2e" ? " (E2E-SD's first edit starts from its own generated video)." : "."));
    }
    draw();
  }

  /* ---------- multi-object and scene interaction (only in builds with --interaction) ---------- */
  // A stepper like the teaser/method figures: step 1 = the generation (program render + video, prompt, program);
  // each later step = one edit (before/after videos and renders, the edit request, the code written for the edit).
  function interaction() {
    if (!D.interaction) { $("#interaction").remove(); return; }
    const X = D.interaction, S = X.steps;
    const codeBox = (title, p) => p && p.code ? h("details", { class: "codewrap" }, h("summary", {}, title), h("pre", { class: "code ixpre", html: programHtml(p) })) : null;
    const inputsCol = () => h("div", { class: "fade d1" },
      h("div", { class: "inputs-row" }, h("div", {}, h("div", { class: "vlabel" }, "Scene photo"), img(X.scene)),
        h("div", {}, h("div", { class: "vlabel" }, "Actors"), img(X.actor))),
      promptBox("Motion prompt", X.prompt));
    const steps = S.map((s, k) => {
      if (k === 0) return { title: "1. Generate", sub: "prompt → program → video", dur: 2500, render: () => {
        const gr = h("div", { class: "grid g2" }, labeled("Program render", s.motion_ref), labeled("Generated video", s.video, true));
        return h("div", { class: "teaser-layout" },
          h("div", { class: "fade" }, gr, syncBar(gr), codeBox("Generated motion program", s.program)), inputsCol());
      } };
      const prev = S[k - 1];
      return { title: `${k + 1}. Edit ${k}`, sub: s.short || s.label, dur: 2500, render: () => {
        const gr = h("div", { class: "grid g2" },
          labeled(k === 1 ? "Before (generated video)" : `Before (edit ${k - 1})`, prev.video), labeled(`After edit ${k}`, s.video, true),
          labeled("Program render before", prev.motion_ref), labeled("Program render after", s.motion_ref, true));
        return h("div", { class: "teaser-layout" },
          h("div", { class: "fade" }, gr, syncBar(gr), codeBox(PROGRAM_TITLE[s.program && s.program.kind] || "Program", s.program)),
          h("div", { class: "fade d1" }, h("div", { class: "bubble user" }, h("b", {}, "User"), h("span", {}, s.instruction)),
            h("p", { class: "note" }, k === 1 ? "The agent revises the generated program." : `The agent revises the program of edit ${k - 1}.`)));
      } };
    });
    stepper($("#interaction-stage"), $("#interaction-steps"), steps);
  }

  /* ---------- open-weight video model (only in builds with --finetune) ---------- */
  const FT_NOTES = {
    mit_gameroom_img00509__rc_forklift: ["MiniMax-H3 (frozen) does not follow the Blender outline when the RC forklift emerges from behind the pool table on the right side (between seconds 5.5 and 6.5)."],
  };
  function finetune() {
    if (!D.finetune) { const s = $("#finetune"); if (s) s.remove(); return; }
    const f = D.finetune, body = $("#finetune-body");
    const st = { v: 0, outline: true, speed: 0.5 };
    const SPEEDS = [[0.25, "0.25×"], [0.5, "0.5×"], [1, "1×"]];
    const group = (label, el) => h("div", { class: "tabs", style: "margin:0" }, h("span", { class: "tablabel" }, label), el);
    const vT = h("div", { class: "tabs", style: "margin:0" }), oT = h("div", { class: "tabs", style: "margin:0" }), sT = h("div", { class: "tabs", style: "margin:0" });
    const out = h("div", {});
    body.append(h("div", { class: "controls-row" }, f.versions.length > 1 ? group("Video", vT) : null, group("Blender outline", oT), group("Speed", sT)), out);
    let grid = null;
    const applyOutline = () => out.querySelectorAll("video.ovl").forEach((v) => (v.style.opacity = st.outline ? 1 : 0));
    const outCell = (label, plain, ol, ours) => {
      const o = vid(ol, "ovl");
      o.style.opacity = st.outline ? 1 : 0;
      return h("div", {}, h("div", { class: "vlabel" + (ours ? " ours" : "") }, label), h("div", { class: "ovwrap" }, vid(plain), o));
    };
    function draw() {
      const v = f.versions[st.v];
      out.innerHTML = "";
      grid = h("div", { class: "grid g4" }, labeled("Blender motion render", v.motion_ref),
        outCell("MiniMax-H3 (frozen)", v.h3, v.h3_ol), outCell("MiniMax-H3 + our LoRA", v.h3_ft, v.h3_ft_ol, true),
        outCell("Seedance 2.0", v.seedance, v.seedance_ol));
      const bar = syncBar(grid);
      grid.syncCtl.speed = st.speed;
      const notes = FT_NOTES[f.id] || [];
      out.append(h("div", { class: "ret-layout" + (notes.length ? " has-notes" : "") },
        h("div", {}, promptBox("Motion prompt", f.prompt), v.instruction ? promptBox("Edit instruction", v.instruction) : null,
          h("div", { style: "height:.6rem" }), grid, bar),
        notes.length ? h("aside", { class: "blnotes" }, h("b", {}, "What to look for"), h("ul", {}, notes.map((t) => h("li", {}, t)))) : null));
    }
    tabs(vT, f.versions.map((v) => v.label), (i) => { st.v = i; draw(); }, 0, "tab small");
    tabs(oT, ["On", "Off"], (i) => { st.outline = i === 0; applyOutline(); }, 0, "tab small");
    tabs(sT, SPEEDS.map((x) => x[1]), (i) => { st.speed = SPEEDS[i][0]; if (grid && grid.syncCtl) grid.syncCtl.speed = st.speed; }, 1, "tab small");
  }

  $("#title").textContent = D.title;
  document.title = D.title;
  [teaser, method, baselines, retrieval, interaction, finetune].forEach((f) => {
    try { f(); } catch (err) { console.error(f.name, err); }
  });
})();
