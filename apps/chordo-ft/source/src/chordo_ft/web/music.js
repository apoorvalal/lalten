"use strict";

const form = document.querySelector("#settings");
const score = document.querySelector("#score");
const position = document.querySelector("#position");
const play = document.querySelector("#play");
const statusLine = document.querySelector("#status");
const link = document.querySelector("#strudel");
const generateButton = document.querySelector("#generate");
const chordSeconds = 8;
let phrase, audio, playback;

function options(name, values, initial) {
  const select = form.elements.namedItem(name);
  for (const value of values) {
    select.add(new Option(String(value), String(value), false, value === initial));
  }
}
options("key", "C Db D Eb E F F# G Ab A Bb B".split(" "), "D");
options("mood", "dreamy melancholic uplifting nostalgic romantic tense jazz epic aggressive any".split(" "), "dreamy");
options("length", Array.from({length: 15}, (_, i) => i + 2), 4);

function draw() {
  score.replaceChildren();
  phrase.chords.forEach((chord, i) => {
    const bar = document.createElement("div");
    bar.className = "bar";
    const roll = document.createElement("div");
    roll.className = "roll";
    roll.setAttribute("aria-hidden", "true");
    for (const midi of phrase.voicings[i]) {
      const tone = document.createElement("span");
      tone.className = "tone";
      tone.style.bottom = ((midi - 40) / 48 * 100) + "%";
      roll.append(tone);
    }
    const label = document.createElement("span");
    label.className = "chord";
    label.textContent = chord;
    bar.append(roll, label);
    score.append(bar);
  });
  position.textContent = phrase.chords.length + " chords";
}

function soundChord(notes, time, destination) {
  const filter = audio.createBiquadFilter();
  filter.type = "lowpass";
  filter.frequency.setValueAtTime(650, time);
  filter.frequency.linearRampToValueAtTime(1400, time + 4);
  filter.frequency.linearRampToValueAtTime(500, time + chordSeconds + 2);
  const envelope = audio.createGain();
  envelope.gain.setValueAtTime(0, time);
  envelope.gain.linearRampToValueAtTime(.33 / notes.length, time + 1);
  envelope.gain.setValueAtTime(.33 / notes.length, time + chordSeconds);
  envelope.gain.exponentialRampToValueAtTime(.0001, time + chordSeconds + 2.8);
  filter.connect(envelope).connect(destination);
  let remaining = notes.length;
  for (const midi of notes) {
    const osc = audio.createOscillator();
    osc.type = "triangle";
    osc.frequency.value = 440 * 2 ** ((midi - 69) / 12);
    osc.connect(filter);
    osc.onended = () => {
      osc.disconnect();
      if (--remaining === 0) {
        filter.disconnect();
        envelope.disconnect();
      }
    };
    osc.start(time);
    osc.stop(time + chordSeconds + 3);
  }
}

function start() {
  const output = audio.createGain();
  output.connect(audio.destination);
  const origin = audio.currentTime + .05;
  let next = 0, active = -1;
  function tick() {
    const elapsed = audio.currentTime - origin;
    const index = Math.max(0, Math.floor(elapsed / chordSeconds));
    next = Math.max(next, index);
    while (next * chordSeconds < elapsed + .35) {
      const time = Math.max(origin + next * chordSeconds, audio.currentTime + .01);
      soundChord(phrase.voicings[next % phrase.chords.length], time, output);
      next++;
    }
    const bar = index % phrase.chords.length;
    if (bar !== active) {
      if (active >= 0) score.children[active].classList.remove("active");
      score.children[bar].classList.add("active");
      position.textContent = (bar + 1) + " / " + phrase.chords.length;
      active = bar;
    }
  }
  tick();
  playback = {output, timer: setInterval(tick, 100)};
  play.textContent = "■ Stop loop";
  play.setAttribute("aria-pressed", "true");
}

function stop() {
  if (!playback) return;
  const {output, timer} = playback;
  clearInterval(timer);
  output.gain.linearRampToValueAtTime(0, audio.currentTime + .08);
  setTimeout(() => output.disconnect(), 110);
  playback = undefined;
  score.querySelector(".active")?.classList.remove("active");
  position.textContent = phrase.chords.length + " chords";
  play.textContent = "▶ Play loop";
  play.setAttribute("aria-pressed", "false");
}

play.addEventListener("click", async () => {
  if (playback) return stop();
  play.disabled = true;
  try {
    audio ??= new AudioContext();
    await audio.resume();
    if (!playback) start();
  } catch {
    statusLine.textContent = "Audio could not start. Try Play again or open the phrase in Strudel.";
  } finally {
    play.disabled = false;
  }
});

async function generate(seed) {
  generateButton.disabled = true;
  statusLine.textContent = "Generating a phrase…";
  const params = new URLSearchParams(new FormData(form));
  if (seed !== null) params.set("seed", seed);
  try {
    const response = await fetch("./generate?" + params);
    if (!response.ok) throw new Error("Generation failed");
    const result = await response.json();
    const resume = Boolean(playback);
    stop();
    phrase = result;
    draw();
    link.href = phrase.play_url;
    link.hidden = false;
    play.disabled = false;
    if (resume) start();
    statusLine.textContent = "Seed " + phrase.seed;
  } catch {
    statusLine.textContent = "Couldn’t generate a phrase. Try again.";
  } finally {
    generateButton.disabled = false;
  }
}
form.addEventListener("submit", event => {
  event.preventDefault();
  generate(null);
});
window.addEventListener("pagehide", stop);
const seed = new URLSearchParams(location.search).get("seed");
generate(seed !== null && /^\d{1,10}$/.test(seed) && Number(seed) <= 4294967295 ? seed : null);
