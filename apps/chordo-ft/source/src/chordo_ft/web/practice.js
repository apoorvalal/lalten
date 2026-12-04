"use strict";

const randomTrackButton = document.querySelector("#random-track");
const tempoInput = document.querySelector("#tempo");
const keepKey = document.querySelector("#lock-key");
const clickTrack = document.querySelector("#click-track");
const trackCode = document.querySelector("#track-code");
const copyTrack = document.querySelector("#copy-track");
let practiceBars = [];

function loadPractice(seed, key, tempo) {
  const params = new URLSearchParams();
  if (seed !== null && /^\d{1,10}$/.test(seed) && Number(seed) <= 4294967295) params.set("seed", seed);
  if (key && /^[A-G](?:b|#)?$/.test(key) && !["Cb", "E#", "Fb", "B#"].includes(key)) params.set("key", key);
  return loadTrack("./practice?" + params, "Writing an AABA backing track…", tempo);
}
randomTrackButton.addEventListener("click", () => {
  loadPractice(null, keepKey.checked ? form.elements.namedItem("key").value : null);
});

function validTempo(value) {
  return Number.isInteger(Number(value)) && Number(value) >= 40 && Number(value) <= 180;
}
function showPracticeTools(enabled) {
  for (const id of ["practice-summary", "practice-cues", "bridge-tip", "practice-tools", "practice-export"]) {
    document.getElementById(id).hidden = !enabled;
  }
  score.classList.toggle("form-score", enabled);
  document.querySelector("#score-title").textContent = enabled ? "AABA backing track" : "Chord progression";
  play.textContent = enabled ? "▶ Count in & play" : "▶ Play loop";
}
document.querySelector("#track-key").addEventListener("change", () => { keepKey.checked = true; });
function chordName(name) {
  return name.replaceAll("#", "♯").replaceAll("b", "♭");
}
function showCue(bar) {
  document.querySelector("#current-chord").textContent = chordName(phrase.chords[bar]);
  document.querySelector("#current-tones").textContent = phrase.tones[bar].join(" · ");
  document.querySelector("#next-chord").textContent = chordName(phrase.chords[(bar + 1) % phrase.chords.length]);
}
function practiceReady() {
  tempoInput.disabled = false;
  position.textContent = "4-beat count-in";
  showCue(0);
}
function bridgeTip() {
  const lastA = 2 * phrase.section_bars - 1, bridge = lastA + 1;
  const notesA = phrase.tones[lastA], notesB = phrase.tones[bridge];
  const natural = {C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11};
  const pc = name => (natural[name[0]] + [...name].filter(c => c === "♯").length
    - [...name].filter(c => c === "♭").length + 12) % 12;
  // Prefer a moving line. Break ties in favor of the bridge chord's upper voices.
  const targets = [...notesB.slice(1), notesB[0]];
  let best;
  for (const to of targets) {
    for (const from of notesA) {
      const movement = (pc(to) - pc(from) + 18) % 12 - 6;
      const distance = Math.abs(movement);
      if (distance > 0 && (!best || distance < best.distance)) best = {from, to, movement, distance};
    }
  }
  const size = ["", "a half step", "a whole step", "a minor third", "a major third", "a fourth", "a tritone"][best.distance];
  return `End A2 on ${best.from} over ${chordName(phrase.chords[lastA])}, then move ${best.movement > 0 ? "up" : "down"} ${size} to ${best.to} over ${chordName(phrase.chords[bridge])}. Bring your opening rhythm back on A3.`;
}
function drawPractice() {
  practiceBars = [];
  document.querySelector("#bridge-tip").textContent = bridgeTip();
  document.querySelector("#practice-summary").textContent = `${chordName(phrase.key)} ${phrase.mode} · 4/4 · ${phrase.chords.length} bars · one chord per bar`;
  for (const [section, name] of phrase.form.entries()) {
    const row = document.createElement("div");
    row.className = "section-row";
    const label = document.createElement("strong");
    label.className = "section-label";
    label.textContent = name;
    const measures = document.createElement("div");
    measures.className = "measures";
    measures.style.setProperty("--bars", phrase.section_bars);
    for (let i = 0; i < phrase.section_bars; i++) {
      const index = section * phrase.section_bars + i;
      const bar = document.createElement("span");
      bar.className = "practice-bar";
      bar.textContent = chordName(phrase.chords[index]);
      bar.title = `${name}, bar ${i + 1} · ${phrase.tones[index].join(" ")}`;
      measures.append(bar);
      practiceBars.push(bar);
    }
    row.append(label, measures);
    score.append(row);
  }
  practiceReady();
}

function soundClick(time, accent, output) {
  const osc = audio.createOscillator(), envelope = audio.createGain();
  osc.frequency.value = accent ? 1200 : 800;
  envelope.gain.setValueAtTime(.0001, time);
  envelope.gain.exponentialRampToValueAtTime(.16, time + .002);
  envelope.gain.exponentialRampToValueAtTime(.0001, time + .045);
  osc.connect(envelope).connect(output);
  osc.onended = () => { osc.disconnect(); envelope.disconnect(); };
  osc.start(time);
  osc.stop(time + .05);
}
function practiceClock(output, origin) {
  const beat = 60 / Number(tempoInput.value);
  let next = 0, displayed = -1, activeBar = -1;
  return () => {
    const now = audio.currentTime;
    const pulse = Math.max(0, Math.floor((now - origin) / beat));
    next = Math.max(next, pulse);
    while (origin + next * beat < now + .2) {
      const time = Math.max(origin + next * beat, now + .004);
      if (next < 4 || clickTrack.checked) soundClick(time, next % 4 === 0, output);
      if (next >= 4 && next % 4 === 0) {
        const bar = (next / 4 - 1) % practiceBars.length;
        soundChord(phrase.voicings[bar], time, output, 4 * beat);
      }
      next++;
    }
    if (displayed === pulse) return;
    displayed = pulse;
    if (pulse < 4) {
      position.textContent = `Count-in ${pulse + 1} / 4`;
      return;
    }
    const bar = Math.floor((pulse - 4) / 4) % practiceBars.length;
    if (bar !== activeBar) {
      practiceBars[activeBar]?.classList.remove("active");
      practiceBars[bar].classList.add("active");
      activeBar = bar;
      showCue(bar);
    }
    const section = phrase.form[Math.floor(bar / phrase.section_bars)];
    position.textContent = `${section} · bar ${bar % phrase.section_bars + 1}/${phrase.section_bars} · beat ${pulse % 4 + 1}/4`;
  };
}
function updatePracticeExport() {
  const bpm = Number(tempoInput.value);
  const code = phrase.strudel.replace(`setcpm(${phrase.bpm} / 4)`, `setcpm(${bpm} / 4)`);
  trackCode.value = code;
  link.href = "https://strudel.cc/#" + encodeURIComponent(btoa(code));
  const replay = new URL(location.pathname, location.origin);
  replay.search = new URLSearchParams({practice: phrase.seed, key: phrase.key, bpm});
  document.querySelector("#replay-track").href = replay;
  document.querySelector("#sample-settings").textContent = `A sections: ${phrase.mood_a}. Bridge: ${phrase.mood_b}. Genre: ${phrase.genre}. Temperature ${phrase.temperature} · top-p ${phrase.top_p} · seed ${phrase.seed}.`;
  copyTrack.textContent = "Copy code";
}
tempoInput.addEventListener("change", () => {
  if (!phrase?.form) return;
  if (!validTempo(tempoInput.value)) tempoInput.value = phrase.bpm;
  updatePracticeExport();
});
copyTrack.addEventListener("click", async () => {
  try {
    await navigator.clipboard.writeText(trackCode.value);
    copyTrack.textContent = "Copied";
  } catch {
    trackCode.focus();
    trackCode.select();
    copyTrack.textContent = "Code selected";
  }
});
