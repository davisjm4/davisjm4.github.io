import { mathGame, createDeck, assess } from "./engine.js?v=math-rank-v2";
import { sessionTracker, addSessionNavigation, roundSummary } from "../session.js?v=guest-map-v1";
import { EXPANSION_MODES, DIFFICULTIES, DIFFICULTY_TITLES, createExpansionDeck, assessExpansion } from "./expansion/generator.js?v=math-rank-v2";
import { createMixedDeck, mathEvidence } from "./mixed.js?v=math-rank-v2";
import { activeProfile } from "../../wpr-games/workplace-readiness/online/profile-sync.mjs?v=guest-map-v1";

export function startMathLab() {
  const $ = id => document.getElementById(id);
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const tracker = sessionTracker(), deck = createDeck(), expansionDeck = createExpansionDeck(), mixedDeck = createMixedDeck({ deck, expansionDeck });
  const isExpansion = mode => Object.prototype.hasOwnProperty.call(EXPANSION_MODES, mode);
  let q, instance, selected = null, closed = true;
  $("main").innerHTML = `<div class="eyebrow">Java · Numbers & expressions</div><h1>Math Lab</h1><div class="toolbar"><label for="mode">Practice mode</label><select id="mode"><option value="mixed" selected>Mixed Practice</option>${Object.entries(mathGame.modes).map(([id, title]) => `<option value="${id}">${title}</option>`).join("")}<optgroup label="Java numeric reasoning">${Object.entries(EXPANSION_MODES).map(([id, title]) => `<option value="${id}">${esc(title)}</option>`).join("")}</optgroup></select><span id="difficulty-group" class="difficulty-group" hidden><label id="difficulty-label" for="difficulty">Difficulty</label><select id="difficulty">${DIFFICULTIES.map((d, i) => `<option value="${d}"${i === 0 ? " selected" : ""}>${DIFFICULTY_TITLES[d]}</option>`).join("")}</select></span></div><p id="difficulty-note" class="difficulty-note" hidden>Difficulty applies only to the Math Methods and Numeric Limits questions in Mixed Practice; the other question types have no difficulty levels.</p><section id="stage" class="panel"></section><p id="stats" class="stats"></p>`;
  // A direct or Mixed Practice launch can lack the node context supplied by
  // the Learning Map. Give the shared mastery panel a concrete Math Lab skill
  // and a safe route back to the student's own learning map.
  function ensureMasteryContext() {
    if (typeof location === "undefined" || typeof history === "undefined" || typeof history.replaceState !== "function") return;
    const current = new URL(location.href);
    const params = current.searchParams;
    let changed = false;
    if (!params.has("practiceSkill")) {
      params.set("practiceSkill", "node:advanced:math-lab:" + q.mode);
      changed = true;
    }
    if (!params.has("returnTo")) {
      const classProfile = activeProfile?.classId && activeProfile?.courseId === "advanced" &&
        params.get("learner") !== "guest";
      const target = new URL(classProfile ? "/cs-games/student/" : "/cs-games/student/guest/", location.origin);
      target.searchParams.set("course", "advanced");
      if (classProfile) target.searchParams.set("class", activeProfile.classId);
      else if (params.get("learner") !== "guest") { params.set("learner", "guest"); changed = true; }
      params.set("returnTo", target.pathname + target.search);
      changed = true;
    }
    if (changed) history.replaceState(history.state, "", current.pathname + current.search + current.hash);
  }
  function active() { return !closed && tracker.status(instance) === "active"; }
  function stats() { $("stats").textContent = roundSummary("math-lab", $("mode").value); }
  function next() {
    if (instance) tracker.skip(instance);
    const mode = $("mode").value, mixed = mode === "mixed";
    // Mixed Practice rotates every mode; the difficulty control applies to the expansion-mode questions it draws. The question's own
    // mode (q.mode) decides the title, the scored mode and the recorded difficulty, so credit follows the question actually shown.
    $("difficulty-group").hidden = !(mixed || isExpansion(mode));
    $("difficulty-note").hidden = !mixed;
    $("difficulty-label").textContent = mixed ? "Methods & limits difficulty" : "Difficulty";
    q = mixed ? mixedDeck.next($("difficulty").value) : isExpansion(mode) ? expansionDeck.next(mode, $("difficulty").value) : deck.next(mode);
    const expansion = isExpansion(q.mode);
    const title = expansion ? q.modeTitle : mathGame.modes[q.mode];
    instance = tracker.begin("math-lab", "Math Lab", q.mode, title, q.mode, title);
    const evidence = mathEvidence(q);
    if (evidence) tracker.annotate(instance, evidence);
    selected = null; closed = false;
    $("stage").dataset.assessedMode = q.mode;
    $("stage").innerHTML = `<div class="eyebrow">${esc(title)}${expansion ? " · " + esc(DIFFICULTY_TITLES[q.difficulty]) : ""}</div><h2 id="question">${esc(q.prompt)}</h2>${q.code ? `<pre id="math-code" class="snippet"><code>${esc(q.code)}</code></pre>` : ""}<div id="choices" role="group" aria-label="Answer choices">${q.choices.map((c, i) => `<button type="button" class="secondary choice${c.includes("\n") ? " multiline" : ""}" data-choice="${i}" aria-pressed="false"><code>${esc(c)}</code></button>`).join("")}</div><div class="actions"><button id="check" disabled>Check Answer</button><button id="next" class="secondary">Next Challenge</button></div><p id="feedback" class="feedback" role="status" tabindex="-1" hidden></p>`;
    for (const b of $("choices").querySelectorAll("button")) b.onclick = () => {
      if (!active()) return;
      selected = Number(b.dataset.choice);
      for (const c of $("choices").querySelectorAll("button")) {
        c.classList.toggle("selected", c === b);
        c.setAttribute("aria-pressed", String(c === b));
      }
      $("check").disabled = false;
    };
    $("check").onclick = () => {
      if (!active() || selected === null) return;
      const correct = q.kind === "expansion" ? assessExpansion(q, q.choices[selected]) : assess(q, q.choices[selected]);
      if (!tracker.submit(instance, correct).accepted) return;
      // The existing tracker closes wrong rounds as revealed once the answer
      // is shown, preserving its schema and excluding any subsequent retry.
      if (!correct) tracker.reveal(instance);
      closed = true;
      for (const b of $("choices").querySelectorAll("button")) {
        b.disabled = true;
        b.classList.toggle("answer", q.choices[Number(b.dataset.choice)] === q.answer);
        if (Number(b.dataset.choice) === selected && !correct) b.classList.add("wrong");
      }
      $("check").disabled = true;
      $("feedback").hidden = false;
      $("feedback").className = "feedback " + (correct ? "good" : "bad");
      const why = !correct && q.choiceDetails ? q.choiceDetails[selected].why : null;
      const computation = !correct && q.choiceFeedback?.[q.choices[selected]];
      $("feedback").textContent = `${correct ? "Correct" : "Incorrect"} — correct answer: ${q.answer}\n${q.explanation}${why ? `\nYour choice matches a common mistake: ${why}.` : computation ? `\n${computation}` : ""}`;
      $("feedback").focus(); stats();
    };
    $("next").onclick = next;
    if (typeof CustomEvent === "function" && typeof window.dispatchEvent === "function")
      window.dispatchEvent(new CustomEvent("csg:practice-context", {
        detail: { mode: q.mode, difficulty: q.difficulty ?? null, skill: q.skill ?? null }
      }));
    stats();
  }
  const requestedMode = typeof location === 'undefined' ? null : new URLSearchParams(location.search).get('mode');
  if (requestedMode && [...$("mode").options].some(option => option.value === requestedMode)) $("mode").value = requestedMode;
  const requestedDifficulty = typeof location === "undefined" ? null : new URLSearchParams(location.search).get("difficulty");
  if (DIFFICULTIES.includes(requestedDifficulty)) $("difficulty").value = requestedDifficulty;
  $("mode").onchange = () => {
    // A skill-scoped mastery panel cannot be reused for a different focused mode.
    // Re-enter the same page with the selected skill, preserving class/guest scope.
    if (typeof location !== "undefined" && typeof location.assign === "function" &&
        new URL(location.href).searchParams.has("practiceSkill")) {
      const url = new URL(location.href);
      const mode = $("mode").value;
      url.searchParams.set("mode", mode);
      url.searchParams.set("difficulty", $("difficulty").value);
      if (mode === "mixed") url.searchParams.delete("practiceSkill");
      else url.searchParams.set("practiceSkill", "node:advanced:math-lab:" + mode);
      location.assign(url.pathname + url.search + url.hash);
      return;
    }
    next();
  };
  $("difficulty").onchange = next;
  window.addEventListener("pagehide", () => { if (instance) tracker.skip(instance); });
  // A page restored from the back/forward cache cannot retain an expired round.
  window.addEventListener("pageshow", event => { if (event.persisted) next(); });
  next();
  ensureMasteryContext();
  addSessionNavigation("../");
}
startMathLab();
