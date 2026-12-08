// The sound kit for the bouquet's background waltz: its voices (an airy flute, a plucked
// string, a Portuguese guitar with paired courses and tremolo, a musette accordion reed, an
// upright-like bass, celesta and chimes, a brushed pulse and birdsong), seam-safe effects,
// the arranging helpers the song is written with, and the wraparound + LAME-tag trimming
// the generator uses to make the file loop gaplessly. Every voice writes into a circular
// buffer one loop long, so anything that rings past the end wraps round to the start.

export const sampleRate = 44100;
/** The song is low-passed at 4.2 kHz, so 96 kb/s keeps it clean and small. */
export const bitrate = '96k';
/** The track is scaled to this RMS level (about -24 dBFS) so it sits under the visuals... */
export const targetRms = 0.065;
/** ...unless that would push a peak past this ceiling. */
export const peakCeiling = 0.5;
/** The whole mix is low-passed here (twice, for a 12 dB per octave slope) so nothing is bright or harsh. */
export const finalLowPassHertz = 4200;
/** Samples of wraparound added on each side before encoding, then trimmed by the LAME tag. */
export const wrapSamples = 2304;
/** The LAME tag stores delay and padding in 12 bits each. */
export const maximumTrimSamples = 4095;

export function noteFrequency(midiNote) {
  return 440 * Math.pow(2, (midiNote - 69) / 12);
}

// Deterministic randomness so every run produces an identical file.
export function createRandom(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

export function wrapIndex(index, length) {
  return ((index % length) + length) % length;
}

export function createLoop(lengthInSamples) {
  return {
    length: lengthInSamples,
    left: new Float32Array(lengthInSamples),
    right: new Float32Array(lengthInSamples),
  };
}

/** Raised-cosine rise from 0 to 1 over `seconds`. */
export function smoothRise(time, seconds) {
  if (time <= 0) return 0;
  if (time >= seconds) return 1;
  return 0.5 - 0.5 * Math.cos((Math.PI * time) / seconds);
}

/** Equal-power left and right gains for a pan position from -1 (left) to 1 (right). */
export function panGains(pan) {
  const clampedPan = Math.max(-1, Math.min(1, pan));
  return {
    left: Math.cos(((clampedPan + 1) * Math.PI) / 4),
    right: Math.sin(((clampedPan + 1) * Math.PI) / 4),
  };
}

/** Adds one sample at `index`, wrapping round the loop. */
export function writeSample(loop, index, value, gains) {
  const wrapped = wrapIndex(index, loop.length);
  loop.left[wrapped] += value * gains.left;
  loop.right[wrapped] += value * gains.right;
}

/** A band of noise for breath and brushes: high-passed, then low-passed twice. */
function createNoiseBand(random, lowHertz, highHertz) {
  const highPass = onePoleHighPass(lowHertz);
  const firstLowPass = onePoleLowPass(highHertz);
  const secondLowPass = onePoleLowPass(highHertz);
  return () => secondLowPass(firstLowPass(highPass(random() * 2 - 1)));
}

/**
 * The airy flute: mostly a sine with a little 2nd and 3rd harmonic and a breath of noise
 * that is strongest in the first few tens of milliseconds. It breathes in over 60 ms,
 * eases off slightly while held, gains a gentle 5 Hz vibrato after 180 ms and fades out
 * smoothly after the note ends.
 */
export function addFluteNote(loop, options) {
  const { startSeconds, durationSeconds, midiNote, gain, pan = 0, random } = options;
  const attackSeconds = 0.06;
  const releaseSeconds = 0.24;
  const vibratoHertz = 5;
  const vibratoCents = 6;
  const vibratoDelaySeconds = 0.18;
  const vibratoFadeSeconds = 0.4;
  const harmonics = [1, 0.1, 0.035];
  const harmonicSum = harmonics.reduce((sum, amplitude) => sum + amplitude, 0);
  const sustainedBreath = 0.05;
  const attackBreath = 0.16;
  const breathNoise = createNoiseBand(random, 1100, 3200);
  const baseFrequency = noteFrequency(midiNote);
  const totalSamples = Math.round((durationSeconds + releaseSeconds) * sampleRate);
  const startSample = Math.round(startSeconds * sampleRate);
  const gains = panGains(pan);
  let phase = 0;
  for (let offset = 0; offset < totalSamples; offset += 1) {
    const time = offset / sampleRate;
    const vibratoDepth = vibratoCents * smoothRise(time - vibratoDelaySeconds, vibratoFadeSeconds);
    const bentCents = vibratoDepth * Math.sin(2 * Math.PI * vibratoHertz * time);
    phase += (2 * Math.PI * baseFrequency * Math.pow(2, bentCents / 1200)) / sampleRate;
    const envelope =
      smoothRise(time, attackSeconds) *
      (1 - 0.18 * smoothRise(time - attackSeconds, Math.max(0.05, durationSeconds))) *
      (1 - smoothRise(time - durationSeconds, releaseSeconds));
    const attackChiff = smoothRise(time, 0.012) * (1 - smoothRise(time - 0.012, 0.07));
    let tone = 0;
    for (let harmonic = 0; harmonic < harmonics.length; harmonic += 1) {
      tone += harmonics[harmonic] * Math.sin(phase * (harmonic + 1));
    }
    const breath = breathNoise() * (sustainedBreath * envelope + attackBreath * attackChiff);
    writeSample(
      loop,
      startSample + offset,
      ((tone / harmonicSum) * envelope + breath) * gain,
      gains,
    );
  }
}

/**
 * A plucked string (harp, guitar, the Portuguese guitar's courses), built from its
 * harmonics. Their strengths follow a string plucked a little way from the bridge, falling
 * off steeply, and each higher harmonic dies away faster than the one below, so the ring
 * turns rounder as it fades. Each harmonic is a rotating phasor that shrinks a little every
 * sample, which keeps the many plucks of a tremolo cheap to render.
 */
export function addPluckNote(loop, options) {
  const {
    startSeconds,
    midiNote,
    gain,
    pan = 0,
    ringSeconds = 1.6,
    pluckPosition = 0.22,
    harmonicCeilingHertz = 3800,
    attackSeconds = 0.005,
  } = options;
  const frequency = noteFrequency(midiNote);
  const fundamentalDecay = Math.log(100) / ringSeconds;
  const partials = [];
  for (
    let harmonic = 1;
    harmonic <= 10 && frequency * harmonic < harmonicCeilingHertz;
    harmonic += 1
  ) {
    const stepAngle = (2 * Math.PI * frequency * harmonic) / sampleRate;
    const decayPerSecond = fundamentalDecay * (1 + 0.6 * (harmonic - 1));
    partials.push({
      level: Math.abs(Math.sin(Math.PI * harmonic * pluckPosition)) / Math.pow(harmonic, 1.6),
      decayFactor: Math.exp(-decayPerSecond / sampleRate),
      stepCosine: Math.cos(stepAngle),
      stepSine: Math.sin(stepAngle),
      real: 1,
      imaginary: 0,
    });
  }
  const levelSum = partials.reduce((sum, partial) => sum + partial.level, 0);
  const totalSamples = Math.round(ringSeconds * sampleRate);
  const startSample = Math.round(startSeconds * sampleRate);
  const gains = panGains(pan);
  for (let offset = 0; offset < totalSamples; offset += 1) {
    const time = offset / sampleRate;
    const envelope =
      smoothRise(time, attackSeconds) * (1 - smoothRise(time - ringSeconds * 0.8, ringSeconds * 0.2));
    let value = 0;
    for (const partial of partials) {
      value += partial.level * partial.imaginary;
      const rotatedReal = partial.real * partial.stepCosine - partial.imaginary * partial.stepSine;
      partial.imaginary = partial.real * partial.stepSine + partial.imaginary * partial.stepCosine;
      partial.real = rotatedReal;
      partial.level *= partial.decayFactor;
    }
    writeSample(loop, startSample + offset, (value / levelSum) * envelope * gain, gains);
  }
}

/**
 * The Portuguese guitar: each note is a pair of steel strings (a course) a few cents apart
 * and struck 4 ms apart, which gives its shimmer. Plucked near the bridge for a bright but
 * soft tone. With `shouldTremolo` a long note is picked again and again, softer than the
 * first stroke, swelling and easing across the note the way fado players hold a note.
 */
export function addPortugueseGuitarNote(loop, options) {
  const {
    startSeconds,
    durationSeconds,
    midiNote,
    gain,
    pan = 0,
    shouldTremolo = false,
    tremoloStepSeconds = 0.1,
    random,
  } = options;
  const courseDetuneSemitones = 0.035;
  const pluckCourse = (onsetSeconds, strokeGain, ringSeconds) => {
    const strings = [
      { detune: -courseDetuneSemitones, panOffset: -0.07, delaySeconds: 0 },
      { detune: courseDetuneSemitones, panOffset: 0.07, delaySeconds: 0.004 },
    ];
    for (const string of strings) {
      addPluckNote(loop, {
        startSeconds: onsetSeconds + string.delaySeconds,
        midiNote: midiNote + string.detune,
        gain: strokeGain * 0.5,
        pan: pan + string.panOffset,
        ringSeconds,
        pluckPosition: 0.12,
        harmonicCeilingHertz: 4400,
        attackSeconds: 0.004,
      });
    }
  };
  pluckCourse(startSeconds, gain, Math.min(2.6, durationSeconds + 1));
  if (!shouldTremolo) return;
  const strokeCount = Math.floor(durationSeconds / tremoloStepSeconds) - 1;
  for (let strokeIndex = 1; strokeIndex < strokeCount; strokeIndex += 1) {
    const progress = strokeIndex / strokeCount;
    const swell = 0.75 + 0.25 * Math.sin(Math.PI * progress);
    const humanSeconds = (random() - 0.5) * 0.008;
    const humanGain = 0.9 + random() * 0.1;
    pluckCourse(
      startSeconds + strokeIndex * tremoloStepSeconds + humanSeconds,
      gain * 0.4 * swell * humanGain,
      strokeIndex === strokeCount - 1 ? 1.2 : 0.45,
    );
  }
}

/** One cycle of a reed tone for each note, its harmonics kept under 2.6 kHz, built once and reused. */
const reedWavetables = new Map();
const reedWavetableSize = 4096;
function reedWavetable(midiNote) {
  const key = Math.round(midiNote);
  if (reedWavetables.has(key)) return reedWavetables.get(key);
  const frequency = noteFrequency(key);
  const table = new Float32Array(reedWavetableSize + 1);
  for (let harmonic = 1; frequency * harmonic < 2600; harmonic += 1) {
    const amplitude = (1 / harmonic) * (harmonic % 2 === 1 ? 1 : 0.7);
    for (let index = 0; index <= reedWavetableSize; index += 1) {
      table[index] += amplitude * Math.sin((2 * Math.PI * harmonic * index) / reedWavetableSize);
    }
  }
  const loudest = table.reduce((peak, value) => Math.max(peak, Math.abs(value)), 0);
  for (let index = 0; index <= reedWavetableSize; index += 1) table[index] /= loudest;
  reedWavetables.set(key, table);
  return table;
}

function readWavetable(table, phaseInCycles) {
  const position = (phaseInCycles - Math.floor(phaseInCycles)) * reedWavetableSize;
  const index = Math.floor(position);
  const fraction = position - index;
  return table[index] + (table[index + 1] - table[index]) * fraction;
}

/**
 * The musette accordion: two reeds a few cents apart, one leaning left and one right, so
 * the note beats slowly and opens out in stereo. It breathes in over 220 ms, the bellows
 * swell gently through the middle of the note and it fades over 400 ms after. Low-pass the
 * accordion's bus for a warm, distant tone.
 */
export function addAccordionNote(loop, options) {
  const { startSeconds, durationSeconds, midiNote, gain, pan = 0 } = options;
  const attackSeconds = 0.22;
  const releaseSeconds = 0.4;
  const reedDetuneCents = 4;
  const table = reedWavetable(midiNote);
  const reeds = [
    { frequency: noteFrequency(midiNote - reedDetuneCents / 100), phase: 0, gains: panGains(pan - 0.2) },
    { frequency: noteFrequency(midiNote + reedDetuneCents / 100), phase: 0.37, gains: panGains(pan + 0.2) },
  ];
  const totalSamples = Math.round((durationSeconds + releaseSeconds) * sampleRate);
  const startSample = Math.round(startSeconds * sampleRate);
  for (let offset = 0; offset < totalSamples; offset += 1) {
    const time = offset / sampleRate;
    const bellows = 0.8 + 0.2 * Math.sin(Math.PI * Math.min(1, time / durationSeconds));
    const envelope =
      smoothRise(time, attackSeconds) *
      bellows *
      (1 - smoothRise(time - durationSeconds, releaseSeconds));
    for (const reed of reeds) {
      reed.phase += reed.frequency / sampleRate;
      writeSample(loop, startSample + offset, readWavetable(table, reed.phase) * envelope * gain * 0.5, reed.gains);
    }
  }
}

/**
 * The upright-like bass: mostly fundamental with a soft 2nd and 3rd harmonic so it carries
 * on a phone speaker, a rounded 20 ms onset, a slow decay and a smooth release.
 */
export function addBassNote(loop, options) {
  const { startSeconds, durationSeconds, midiNote, gain, decayPerSecond = 1.4 } = options;
  const harmonics = [1, 0.4, 0.15, 0.05];
  const harmonicSum = harmonics.reduce((sum, amplitude) => sum + amplitude, 0);
  const frequency = noteFrequency(midiNote);
  const releaseSeconds = 0.12;
  const totalSamples = Math.round((durationSeconds + releaseSeconds) * sampleRate);
  const startSample = Math.round(startSeconds * sampleRate);
  const gains = panGains(0);
  for (let offset = 0; offset < totalSamples; offset += 1) {
    const time = offset / sampleRate;
    const envelope =
      smoothRise(time, 0.02) *
      Math.exp(-decayPerSecond * time) *
      (1 - smoothRise(time - durationSeconds, releaseSeconds));
    let value = 0;
    for (let harmonic = 0; harmonic < harmonics.length; harmonic += 1) {
      value += harmonics[harmonic] * Math.sin(2 * Math.PI * frequency * (harmonic + 1) * time);
    }
    writeSample(loop, startSample + offset, (value / harmonicSum) * envelope * gain, gains);
  }
}

/** Sums decaying sine partials (ratio to the note, amplitude, decay per second) into the loop. */
function addRingingPartials(loop, options) {
  const { startSeconds, midiNote, gain, pan, partials, ringSeconds, attackSeconds } = options;
  const frequency = noteFrequency(midiNote);
  const audiblePartials = partials.filter((partial) => frequency * partial.ratio < 4600);
  const amplitudeSum = audiblePartials.reduce((sum, partial) => sum + partial.amplitude, 0);
  const totalSamples = Math.round(ringSeconds * sampleRate);
  const startSample = Math.round(startSeconds * sampleRate);
  const gains = panGains(pan);
  for (let offset = 0; offset < totalSamples; offset += 1) {
    const time = offset / sampleRate;
    const envelope =
      smoothRise(time, attackSeconds) * (1 - smoothRise(time - ringSeconds * 0.8, ringSeconds * 0.2));
    let value = 0;
    for (const partial of audiblePartials) {
      value +=
        partial.amplitude *
        Math.exp(-partial.decayPerSecond * time) *
        Math.sin(2 * Math.PI * frequency * partial.ratio * time);
    }
    writeSample(loop, startSample + offset, (value / amplitudeSum) * envelope * gain, gains);
  }
}

/** A celesta or music-box note: a sine with faint 2nd and 4th partials, each decaying exponentially. */
export function addCelestaNote(loop, options) {
  const { startSeconds, midiNote, gain, pan = 0 } = options;
  addRingingPartials(loop, {
    startSeconds,
    midiNote,
    gain,
    pan,
    partials: [
      { ratio: 1, amplitude: 1, decayPerSecond: 2.2 },
      { ratio: 2, amplitude: 0.16, decayPerSecond: 4.5 },
      { ratio: 4, amplitude: 0.05, decayPerSecond: 9 },
    ],
    ringSeconds: 2.6,
    attackSeconds: 0.004,
  });
}

/** A soft chime: the inharmonic partials of a struck bar, a slow decay and a long ring. */
export function addChimeNote(loop, options) {
  const { startSeconds, midiNote, gain, pan = 0 } = options;
  addRingingPartials(loop, {
    startSeconds,
    midiNote,
    gain,
    pan,
    partials: [
      { ratio: 1, amplitude: 1, decayPerSecond: 0.75 },
      { ratio: 2.76, amplitude: 0.3, decayPerSecond: 1.7 },
      { ratio: 5.4, amplitude: 0.1, decayPerSecond: 3.4 },
    ],
    ringSeconds: 5,
    attackSeconds: 0.008,
  });
}

/**
 * A brush on a snare: a puff of noise between about 1.5 and 5 kHz that swells in and
 * fades out with no hard edge. A longer `lengthSeconds` makes a stirring swish.
 */
export function addBrushSwish(loop, options) {
  const { startSeconds, lengthSeconds, gain, pan = 0, random } = options;
  const noise = createNoiseBand(random, 1500, 5000);
  const riseSeconds = lengthSeconds * 0.3;
  const totalSamples = Math.round(lengthSeconds * sampleRate);
  const startSample = Math.round(startSeconds * sampleRate);
  const gains = panGains(pan);
  for (let offset = 0; offset < totalSamples; offset += 1) {
    const time = offset / sampleRate;
    const envelope =
      smoothRise(time, riseSeconds) * (1 - smoothRise(time - riseSeconds, lengthSeconds - riseSeconds));
    writeSample(loop, startSample + offset, noise() * envelope * gain, gains);
  }
}

/**
 * A small bird call: two to five short chirps, each a sine gliding up or down between
 * about 2.1 and 4 kHz with a faint warble and a rounded envelope. Every call is drawn from
 * `random`, so no two sound alike.
 */
export function addBirdCall(loop, options) {
  const { startSeconds, gain, pan = 0, random } = options;
  const gains = panGains(pan);
  const chirpCount = 2 + Math.floor(random() * 4);
  const callHertz = 2300 + random() * 800;
  const shouldRise = random() < 0.5;
  let chirpStartSeconds = startSeconds;
  for (let chirpIndex = 0; chirpIndex < chirpCount; chirpIndex += 1) {
    const lengthSeconds = 0.045 + random() * 0.07;
    const fromHertz = callHertz * (0.92 + random() * 0.18);
    const toHertz = fromHertz * (shouldRise ? 1.12 + random() * 0.14 : 0.74 + random() * 0.1);
    const warbleHertz = 24 + random() * 18;
    const warbleDepth = 0.015 * random();
    const chirpGain = gain * (1 - 0.15 * chirpIndex * random());
    const totalSamples = Math.round(lengthSeconds * sampleRate);
    const startSample = Math.round(chirpStartSeconds * sampleRate);
    let phase = 0;
    for (let offset = 0; offset < totalSamples; offset += 1) {
      const progress = offset / totalSamples;
      const time = offset / sampleRate;
      const glide = fromHertz + (toHertz - fromHertz) * progress * progress;
      phase += (2 * Math.PI * glide * (1 + warbleDepth * Math.sin(2 * Math.PI * warbleHertz * time))) / sampleRate;
      const envelope = Math.pow(Math.sin(Math.PI * progress), 2);
      writeSample(loop, startSample + offset, Math.sin(phase) * envelope * chirpGain, gains);
    }
    chirpStartSeconds += lengthSeconds + 0.035 + random() * 0.06;
  }
}

/** Runs a per-sample process twice round the loop and keeps the second pass. */
export function processCircular(channel, createProcessor) {
  const processor = createProcessor();
  const output = new Float32Array(channel.length);
  for (let pass = 0; pass < 2; pass += 1) {
    for (let index = 0; index < channel.length; index += 1) {
      const value = processor(channel[index]);
      if (pass === 1) output[index] = value;
    }
  }
  return output;
}

export function onePoleLowPass(cutoffHertz) {
  const coefficient = 1 - Math.exp((-2 * Math.PI * cutoffHertz) / sampleRate);
  let state = 0;
  return (input) => {
    state += (input - state) * coefficient;
    return state;
  };
}

export function onePoleHighPass(cutoffHertz) {
  const lowPass = onePoleLowPass(cutoffHertz);
  return (input) => input - lowPass(input);
}

/** Low-passes a whole bus twice at `cutoffHertz`, seam-safe. */
export function lowPassBus(bus, cutoffHertz) {
  for (const side of ['left', 'right']) {
    let channel = processCircular(bus[side], () => onePoleLowPass(cutoffHertz));
    channel = processCircular(channel, () => onePoleLowPass(cutoffHertz));
    bus[side] = channel;
  }
  return bus;
}

/** A small Schroeder reverb: damped feedback combs into two all-passes. */
export function reverbProcessor(combDelaysSeconds, feedback, damping) {
  const combs = combDelaysSeconds.map((seconds) => ({
    buffer: new Float32Array(Math.round(seconds * sampleRate)),
    position: 0,
    filtered: 0,
  }));
  const allPasses = [0.0051, 0.0017].map((seconds) => ({
    buffer: new Float32Array(Math.round(seconds * sampleRate)),
    position: 0,
  }));
  return (input) => {
    let sum = 0;
    for (const comb of combs) {
      const delayed = comb.buffer[comb.position];
      comb.filtered = delayed * (1 - damping) + comb.filtered * damping;
      comb.buffer[comb.position] = input + comb.filtered * feedback;
      comb.position = (comb.position + 1) % comb.buffer.length;
      sum += delayed;
    }
    let value = sum / combs.length;
    for (const allPass of allPasses) {
      const delayed = allPass.buffer[allPass.position];
      const written = value + delayed * 0.5;
      allPass.buffer[allPass.position] = written;
      allPass.position = (allPass.position + 1) % allPass.buffer.length;
      value = delayed - written * 0.5;
    }
    return value;
  };
}

export function echoProcessor(delaySeconds, feedback, cutoffHertz) {
  const buffer = new Float32Array(Math.round(delaySeconds * sampleRate));
  const lowPass = onePoleLowPass(cutoffHertz);
  let position = 0;
  return (input) => {
    const delayed = buffer[position];
    buffer[position] = input + lowPass(delayed) * feedback;
    position = (position + 1) % buffer.length;
    return delayed;
  };
}

export function addInto(target, source, gain) {
  for (let index = 0; index < target.length; index += 1) target[index] += source[index] * gain;
}

/**
 * Adds a soft stereo echo of `source` into `target`: the left echo is heard on the right
 * and the right echo on the left, each repeat darker than the last.
 */
export function addStereoEcho(target, source, options) {
  const { leftDelaySeconds, rightDelaySeconds, feedback, level } = options;
  const echoLeft = processCircular(source.left, () =>
    echoProcessor(leftDelaySeconds, feedback, 2400),
  );
  const echoRight = processCircular(source.right, () =>
    echoProcessor(rightDelaySeconds, feedback, 2400),
  );
  addInto(target.left, echoRight, level);
  addInto(target.right, echoLeft, level);
}

/** Adds a damped reverb of `send` into `target` at `level`. */
export function addReverb(target, send, options) {
  const { level, size = 0.85, feedback = 0.76, damping = 0.45 } = options;
  const leftCombs = [0.0297, 0.0371, 0.0411, 0.0437].map((seconds) => seconds * size);
  const rightCombs = [0.0311, 0.0359, 0.0423, 0.0449].map((seconds) => seconds * size);
  const wetLeft = processCircular(send.left, () => reverbProcessor(leftCombs, feedback, damping));
  const wetRight = processCircular(send.right, () => reverbProcessor(rightCombs, feedback, damping));
  addInto(target.left, wetLeft, level);
  addInto(target.right, wetRight, level);
}

/** The loudest absolute sample and the RMS level across both channels. */
export function measureLevels(loop) {
  let loudest = 0;
  let sumOfSquares = 0;
  for (const side of ['left', 'right']) {
    for (const sample of loop[side]) {
      loudest = Math.max(loudest, Math.abs(sample));
      sumOfSquares += sample * sample;
    }
  }
  return { peak: loudest, rms: Math.sqrt(sumOfSquares / (loop.length * 2)) };
}

/**
 * Low-passes the whole mix, removes DC and scales it to `targetRms`, all seam-safe. If a
 * peak would pass `peakCeiling` the track is scaled down to keep it there instead.
 */
export function finish(loop, fileName) {
  for (const side of ['left', 'right']) {
    let channel = processCircular(loop[side], () => onePoleLowPass(finalLowPassHertz));
    channel = processCircular(channel, () => onePoleLowPass(finalLowPassHertz));
    channel = processCircular(channel, () => onePoleHighPass(28));
    loop[side] = channel;
  }
  const { peak, rms } = measureLevels(loop);
  if (rms === 0) return loop;
  const scale = Math.min(targetRms / rms, peakCeiling / peak);
  if (scale < targetRms / rms) {
    console.warn(
      `${fileName}: its peaks are high for its loudness, so it sits ${(20 * Math.log10(targetRms / rms / scale)).toFixed(1)} dB under the target RMS.`,
    );
  }
  for (const side of ['left', 'right']) {
    for (let index = 0; index < loop.length; index += 1) loop[side][index] *= scale;
  }
  return loop;
}

// ---------------------------------------------------------------------------------------
// Arranging: the song, note lists, chords and the parts that play them.
//
// Melody notes are written as [bar, beat, midiNote, lengthInBeats, velocity?], counting
// bars and beats from 0 inside a section; velocity scales that one note (default 1). A
// progression is one chord name per bar, and every chord has a five-note voicing (low to
// high) for the harp, guitar and accordion and a bass root. Parts take an optional
// `gainForBar(bar)` so the song can build up, drop out and fade between sections.
// ---------------------------------------------------------------------------------------

/** A song's timing and its empty loop. The beat must be a whole number of samples. */
export function createSong({ beatsPerMinute, beatsPerBar, bars }) {
  const beatSamples = (sampleRate * 60) / beatsPerMinute;
  if (!Number.isInteger(beatSamples)) {
    throw new Error(
      `${beatsPerMinute} beats per minute gives a beat of ${beatSamples} samples; pick a tempo whose beat is a whole number of samples so the loop's beat grid wraps cleanly.`,
    );
  }
  const loopSamples = bars * beatsPerBar * beatSamples;
  return {
    beatSeconds: beatSamples / sampleRate,
    beatsPerBar,
    bars,
    loopSamples,
    createBus: () => createLoop(loopSamples),
  };
}

export function beatSecondsFromStart(song, bar, beat) {
  return (bar * song.beatsPerBar + beat) * song.beatSeconds;
}

/** Moves a section's notes so the section starts at `firstBar`. */
export function atBar(firstBar, notes) {
  return notes.map(([bar, beat, ...rest]) => [bar + firstBar, beat, ...rest]);
}

/** The same notes `semitones` higher (or lower when negative). */
export function transpose(notes, semitones) {
  return notes.map(([bar, beat, midiNote, ...rest]) => [bar, beat, midiNote + semitones, ...rest]);
}

/** The same notes with every velocity multiplied by `scale`. */
export function softer(notes, scale) {
  return notes.map(([bar, beat, midiNote, lengthInBeats, velocity = 1]) => [
    bar,
    beat,
    midiNote,
    lengthInBeats,
    velocity * scale,
  ]);
}

/** A section's notes with the bars from `fromBar` on replaced by `replacementNotes`. */
export function withEnding(notes, fromBar, replacementNotes) {
  return [...notes.filter(([bar]) => bar < fromBar), ...replacementNotes];
}

/**
 * Plays a line on the flute (default), the Portuguese guitar, the accordion or the celesta,
 * so a tune can move between voices from section to section. On the Portuguese guitar,
 * notes of at least `tremoloFromBeats` beats are held with tremolo picking.
 */
export function playMelody(bus, song, notes, options) {
  const {
    gain,
    pan = 0,
    articulation = 0.92,
    instrument = 'flute',
    tremoloFromBeats = Infinity,
    random,
  } = options;
  for (const [bar, beat, midiNote, lengthInBeats, velocity = 1] of notes) {
    const startSeconds = beatSecondsFromStart(song, bar, beat);
    const durationSeconds = lengthInBeats * song.beatSeconds * articulation;
    const noteGain = gain * velocity;
    if (instrument === 'celesta') {
      addCelestaNote(bus, { startSeconds, midiNote, gain: noteGain, pan });
    } else if (instrument === 'portugueseGuitar') {
      addPortugueseGuitarNote(bus, {
        startSeconds,
        durationSeconds: lengthInBeats * song.beatSeconds,
        midiNote,
        gain: noteGain,
        pan,
        shouldTremolo: lengthInBeats >= tremoloFromBeats,
        tremoloStepSeconds: song.beatSeconds / 6,
        random,
      });
    } else if (instrument === 'accordion') {
      addAccordionNote(bus, { startSeconds, durationSeconds, midiNote, gain: noteGain, pan });
    } else {
      addFluteNote(bus, { startSeconds, durationSeconds, midiNote, gain: noteGain, pan, random });
    }
  }
}

/**
 * Fingerpicked harp chords: each bar plays `patternForBar(bar)` (voice indices into the
 * chord's voicing, one per eighth note, `null` a rest), with a slightly stronger first note
 * and a touch of seeded timing and loudness variation so it sounds played.
 */
export function playArpeggios(bus, song, progression, chords, options) {
  const {
    patternForBar,
    gain,
    gainForBar = () => 1,
    pan = 0,
    ringSeconds,
    pluckPosition,
    random,
  } = options;
  progression.forEach((chordName, bar) => {
    const { voicing } = chords[chordName];
    const barGain = gainForBar(bar);
    patternForBar(bar).forEach((voiceIndex, eighth) => {
      const humanSeconds = (random() - 0.5) * 0.014;
      const accent = eighth === 0 ? 1 : 0.76 + random() * 0.14;
      if (voiceIndex === null || barGain <= 0) return;
      addPluckNote(bus, {
        startSeconds: beatSecondsFromStart(song, bar, eighth * 0.5) + humanSeconds,
        midiNote: voicing[voiceIndex],
        gain: gain * barGain * accent,
        pan: pan + (voiceIndex / (voicing.length - 1) - 0.5) * 0.35,
        ringSeconds,
        pluckPosition,
      });
    });
  });
}

/**
 * The waltz's light jazz guitar: the top four notes of each chord brushed upwards on beats
 * two and three, a dozen milliseconds between strings, warm and short.
 */
export function playWaltzChords(bus, song, progression, chords, options) {
  const { gain, gainForBar = () => 1, pan = 0, random } = options;
  progression.forEach((chordName, bar) => {
    const barGain = gainForBar(bar);
    const strings = chords[chordName].voicing.slice(1);
    for (const beat of [1, 2]) {
      const strumSeconds = beatSecondsFromStart(song, bar, beat) + (random() - 0.5) * 0.012;
      const beatGain = beat === 1 ? 1 : 0.85;
      strings.forEach((midiNote, stringIndex) => {
        const stringGain = 0.8 + random() * 0.15 - stringIndex * 0.04;
        if (barGain <= 0) return;
        addPluckNote(bus, {
          startSeconds: strumSeconds + stringIndex * 0.012,
          midiNote,
          gain: gain * barGain * beatGain * stringGain,
          pan: pan + (stringIndex - 1.5) * 0.06,
          ringSeconds: 0.9,
          pluckPosition: 0.3,
          harmonicCeilingHertz: 2800,
          attackSeconds: 0.007,
        });
      });
    }
  });
}

/** The accordion pad: the top four notes of each bar's chord, held for the whole bar. */
export function playPad(bus, song, progression, chords, options) {
  const { gain, gainForBar = () => 1, pan = 0 } = options;
  progression.forEach((chordName, bar) => {
    const barGain = gainForBar(bar);
    if (barGain <= 0) return;
    chords[chordName].voicing.slice(1).forEach((midiNote, voiceIndex) => {
      addAccordionNote(bus, {
        startSeconds: beatSecondsFromStart(song, bar, 0),
        durationSeconds: song.beatsPerBar * song.beatSeconds,
        midiNote,
        gain: gain * barGain,
        pan: pan + (voiceIndex - 1.5) * 0.12,
      });
    });
  });
}

export function fifthAbove(root) {
  return root + 7 <= 50 ? root + 7 : root - 5;
}

/**
 * The note just before the next chord's root: a half step away when the roots are a step
 * apart, otherwise the nearest note of the scale on the side the bass is coming from.
 */
export function approachNote(currentRoot, nextRoot, scalePitchClasses) {
  if (nextRoot === currentRoot) return fifthAbove(currentRoot);
  const direction = nextRoot > currentRoot ? -1 : 1;
  if (Math.abs(nextRoot - currentRoot) <= 2) return nextRoot + direction;
  let candidate = nextRoot + direction;
  while (!scalePitchClasses.includes(wrapIndex(candidate, 12))) candidate += direction;
  return candidate;
}

/**
 * The bass line: each bar plays `patternForBar(bar)`, a list of [beat, role, lengthInBeats]
 * where the role is the chord's root, its fifth, or the note that walks into the next bar's
 * root in the scale `scaleForBar(bar)` gives. The last bar walks into the first, so it loops.
 */
export function playBass(bus, song, progression, chords, options) {
  const { patternForBar, gain, gainForBar = () => 1, decayPerSecond, scaleForBar } = options;
  progression.forEach((chordName, bar) => {
    const barGain = gainForBar(bar);
    if (barGain <= 0) return;
    const root = chords[chordName].bassRoot;
    const nextRoot = chords[progression[(bar + 1) % progression.length]].bassRoot;
    const notesByRole = {
      root,
      fifth: fifthAbove(root),
      approach: approachNote(root, nextRoot, scaleForBar(bar)),
    };
    for (const [beat, role, lengthInBeats] of patternForBar(bar)) {
      addBassNote(bus, {
        startSeconds: beatSecondsFromStart(song, bar, beat),
        durationSeconds: lengthInBeats * song.beatSeconds,
        midiNote: notesByRole[role],
        gain: gain * barGain * (beat === 0 ? 1 : 0.8),
        decayPerSecond,
      });
    }
  });
}

/** Sums each bus into one loop at its gain. */
export function mixBuses(song, busesWithGains) {
  const mix = song.createBus();
  for (const [bus, gain] of busesWithGains) {
    addInto(mix.left, bus.left, gain);
    addInto(mix.right, bus.right, gain);
  }
  return mix;
}

/** The loop with `wrapSamples` of its tail before it and of its head after it. */
export function withWraparound(loop) {
  const length = loop.length + wrapSamples * 2;
  const padded = { length, left: new Float32Array(length), right: new Float32Array(length) };
  for (const side of ['left', 'right']) {
    for (let index = 0; index < length; index += 1) {
      padded[side][index] = loop[side][wrapIndex(index - wrapSamples, loop.length)];
    }
  }
  return padded;
}

/** CRC-16 as the LAME tag uses it (polynomial 0x8005, reflected, initial value 0). */
export function lameCrc(bytes) {
  let crc = 0;
  for (const byte of bytes) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit += 1) crc = crc & 1 ? (crc >>> 1) ^ 0xa001 : crc >>> 1;
  }
  return crc;
}

/**
 * Adds `wrapSamples` to the encoder delay and padding in the first frame's LAME tag, so
 * gapless decoders drop the wraparound and play exactly one loop. The file must start
 * with that frame (no ID3 tag).
 */
export function trimWraparound(mp3, fileName) {
  const infoOffset = [mp3.indexOf('Info', 0, 'latin1'), mp3.indexOf('Xing', 0, 'latin1')]
    .filter((offset) => offset >= 0 && offset < 64)
    .at(0);
  if (infoOffset === undefined || mp3.readUInt32BE(infoOffset + 4) !== 0x0f) {
    throw new Error(
      `${fileName} has no complete Info header in its first frame, so the wraparound cannot be trimmed.`,
    );
  }
  const lameOffset = infoOffset + 120;
  const trimOffset = lameOffset + 21;
  const packed = mp3.readUIntBE(trimOffset, 3);
  const delay = (packed >>> 12) + wrapSamples;
  const padding = (packed & 0xfff) + wrapSamples;
  if (delay > maximumTrimSamples || padding > maximumTrimSamples) {
    throw new Error(
      `${fileName} would need a delay of ${delay} and padding of ${padding} samples, more than the LAME tag can hold (${maximumTrimSamples}).`,
    );
  }
  mp3.writeUIntBE((delay << 12) | padding, trimOffset, 3);
  const crcOffset = lameOffset + 34;
  mp3.writeUInt16BE(lameCrc(mp3.subarray(0, crcOffset)), crcOffset);
  return mp3;
}

export function encodeWav(loop) {
  const dataBytes = loop.length * 4;
  const output = Buffer.alloc(44 + dataBytes);
  output.write('RIFF', 0);
  output.writeUInt32LE(36 + dataBytes, 4);
  output.write('WAVE', 8);
  output.write('fmt ', 12);
  output.writeUInt32LE(16, 16);
  output.writeUInt16LE(1, 20);
  output.writeUInt16LE(2, 22);
  output.writeUInt32LE(sampleRate, 24);
  output.writeUInt32LE(sampleRate * 4, 28);
  output.writeUInt16LE(4, 32);
  output.writeUInt16LE(16, 34);
  output.write('data', 36);
  output.writeUInt32LE(dataBytes, 40);
  for (let index = 0; index < loop.length; index += 1) {
    const left = Math.max(-1, Math.min(1, loop.left[index]));
    const right = Math.max(-1, Math.min(1, loop.right[index]));
    output.writeInt16LE(Math.round(left * 32767), 44 + index * 4);
    output.writeInt16LE(Math.round(right * 32767), 46 + index * 4);
  }
  return output;
}
