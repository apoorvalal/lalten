"use strict";

const randomTrackButton = document.querySelector("#random-track");
const formInput = document.querySelector("#track-form");
const keepKey = document.querySelector("#lock-key");
const clickTrack = document.querySelector("#click-track");
const trackCode = document.querySelector("#track-code");
const copyTrack = document.querySelector("#copy-track");
let practiceBars = [];

function loadPractice(seed, key) {
  const params = new URLSearchParams();
  if (seed !== null && /^\d{1,10}$/.test(seed) && Number(seed) <= 4294967295) params.set("seed", seed);
  if (key && /^[A-G](?:b|#)?$/.test(key) && !["Cb", "E#", "Fb", "B#"].includes(key)) params.set("key", key);
  params.set("form", formInput.value);
  if (chosenTempo !== null) params.set("bpm", chosenTempo);
  return loadTrack("./practice?" + params, "Writing a backing track…");
}
randomTrackButton.addEventListener("click", () => {
  loadPractice(null, keepKey.checked ? form.elements.namedItem("key").value : null);
});

formInput.addEventListener("change", () => {
  const key = keepKey.checked ? form.elements.namedItem("key").value : phrase?.key;
  loadPractice(phrase?.seed ?? null, key);
});
function showPracticeTools(enabled) {
  for (const id of ["practice-summary", "practice-cues", "bridge-tip"]) {
    document.getElementById(id).hidden = !enabled;
  }
  document.querySelector("#practice-export").hidden = false;
  score.classList.toggle("form-score", enabled);
  document.querySelector("#score-title").textContent = enabled ? phrase.form_id + " backing track" : "Chord progression";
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
  position.textContent = "4-beat count-in";
  showCue(0);
}
function bridgeTip() {
  const section = phrase.form.findIndex(label => label.startsWith("B"));
  const bridge = section * phrase.section_bars, lastA = bridge - 1;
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
  return `End ${phrase.form[section - 1]} on ${best.from} over ${chordName(phrase.chords[lastA])}, then move ${best.movement > 0 ? "up" : "down"} ${size} to ${best.to} over ${chordName(phrase.chords[bridge])} as ${phrase.form[section]} begins.`;
}
function drawPractice() {
  practiceBars = [];
  document.querySelector("#bridge-tip").textContent = bridgeTip();
  document.querySelector("#practice-summary").textContent = `${chordName(phrase.key)} ${phrase.mode} · 4/4 · ${phrase.chords.length} bars · one chord per bar`;
  for (const [section, name] of phrase.form.entries()) {
    const row = document.createElement("div");
    row.className = name.startsWith("A") ? "section-row" : "section-row contrast";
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
function updateTrackLinks() {
  const code = exportScore();
  trackCode.value = code;
  link.href = "https://strudel.cc/#" + encodeURIComponent(btoa(code));
  const params = new URLSearchParams();
  if (phrase.form) {
    params.set("practice", phrase.seed);
    params.set("key", phrase.key);
    if (phrase.form_id !== "AABA") params.set("form", phrase.form_id);
  } else {
    for (const [name, value] of phrase.request) params.set(name, value);
    params.set("seed", phrase.seed);
  }
  params.set("bpm", currentBpm());
  if (voicingInput.value !== "original") params.set("voicing", voicingInput.value);
  if (textureInput.value === "arps" || mixInput.value !== mixInput.defaultValue) params.set("mix", mixInput.value);
  if (params.has("mix") || Number(phaseInput.value)) params.set("texture", textureInput.value);
  if (Number(phaseInput.value)) params.set("reich", phaseInput.value);
  if (Number(roomInput.value) !== 20) params.set("reverb", roomInput.value);
  if (bassOctave.checked) params.set("bass", "1");
  if (topOctave.checked) params.set("top", "1");
  const replay = new URL(location.pathname, location.origin);
  replay.search = params;
  document.querySelector("#replay-track").href = replay;
  const moods = Object.entries(phrase.section_moods || {}).map(([label,mood]) => label + " · " + mood);
  document.querySelector("#sample-settings").textContent = phrase.form ?
    `${moods.join(" / ")}. Genre · ${phrase.genre}. Temperature ${phrase.temperature} · top-p ${phrase.top_p} · seed ${phrase.seed}.` :
    `${phrase.chords.length} bars · seed ${phrase.seed}`;
  copyTrack.textContent = "Copy code";
}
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
