import {
  createRandom,
  addChimeNote,
  addBirdCall,
  addBrushSwish,
  addStereoEcho,
  addReverb,
  lowPassBus,
  finish,
  createSong,
  beatSecondsFromStart,
  atBar,
  transpose,
  softer,
  withEnding,
  playMelody,
  playArpeggios,
  playWaltzChords,
  playPad,
  playBass,
  mixBuses,
} from '../lib.mjs';

// ---------------------------------------------------------------------------------------
// Tulip waltz: 90 beats per minute in 3/4, G major, 104 bars (3:28) in thirteen 8-bar
// sections. A quiet afternoon somewhere between Paris and Lisbon: a Portuguese guitar and
// an airy flute share the tune over harp arpeggios, a light jazz guitar on beats two and
// three, a musette accordion pad and a soft upright bass on the downbeat, with a brushed
// pulse, celesta sparkles, a few chimes and the odd bird.
//
//   bars  0-7   Intro           Gmaj7 Em9 Cmaj7 D9sus Gmaj7 Em9 Am9 D7. The accordion pad
//                               and the harp carry on from the outro, the bass joins on
//                               bar three, a bird calls, and a chime brings in the
//                               celesta's hint of the theme.
//   bars  8-15  Theme A         Gmaj7 Em7 Am7 D7 Bm7 E7 Am9 D9. The Portuguese guitar
//                               sings the theme (a rise from B to D and a falling answer),
//                               holding its long notes with tremolo. The brushes come in.
//   bars 16-23  Answer B        Cmaj7 Cm6 Bm7 E7 Am9 D7 G6/9 D7. The flute answers, the
//                               borrowed C minor 6 giving the first hint of saudade, and
//                               the jazz guitar starts comping on two and three.
//   bars 24-31  Theme A varied  Gmaj7 Em7 Am7 D7 Bm7 E7 Em7 F#7b9. The guitar plays the
//                               theme with turns, the accordion sings a slow counter line,
//                               and the ending turns towards B minor.
//   bars 32-39  Fado            Bm Em F#7 Bm Gmaj7 C F#7b9 Bm. The guitar in B minor with
//                               the harmonic minor's A sharp, the i to V7 pull and a C
//                               major (the Phrygian flat two) for a darker moment. The
//                               accordion is fuller here and the harp rests.
//   bars 40-47  Fado answer     Em Bm Gmaj7 F#7 Bm Em9 A13 A7. The flute takes the minor
//                               tune over a tremolo guitar harmony; Em9 A13 A7 open the
//                               door to D major.
//   bars 48-55  Lift            Dmaj7 Bm9 Em9 A13 Dmaj7 Bm9 Em9 A7. The relative major of
//                               B minor: the flute climbs to high D, the harp rolls,
//                               celesta sparkles, a chime marks the arrival.
//   bars 56-63  Lift answer     Gmaj7 Gm6 F#m7 Bm9 Em9 A13 Am7 D7. The guitar answers
//                               over a chromatic accordion line (B, B flat, A...); the
//                               borrowed G minor 6 sighs, Am7 D7 turn the music back to G.
//   bars 64-71  Breakdown       Gmaj7 Gmaj7 Cmaj7 Cm6 Gmaj7 Em9 Am9 D9sus. Quiet: a
//                               celesta tune over the accordion alone after a chime, the
//                               harp and bass return softly halfway, two birds answer
//                               each other.
//   bars 72-79  Rise            Gmaj7 Em9 Cmaj7 Cm6 Bm7 E7 Am9 D7. The harp comes back,
//                               the accordion sings a falling line and the flute leads
//                               into the return. The brushes creep back in.
//   bars 80-87  Theme A return  The theme on the guitar with a soft flute counter line
//                               beneath and celesta in the gaps.
//   bars 88-95  Answer return   The answer on the flute with the guitar an octave below.
//   bars 96-103 Outro           Gmaj7 Em9 Cmaj7 Cm6 Gmaj7 Em9 Am9 D9sus. The guitar
//                               slows the theme's opening, the celesta echoes it, the
//                               brushes and bass thin out and the D9sus leads straight
//                               back into the intro's Gmaj7.
// ---------------------------------------------------------------------------------------

const waltzChords = {
  Gmaj7: { bassRoot: 43, voicing: [50, 55, 59, 62, 66] },
  G69: { bassRoot: 43, voicing: [50, 55, 59, 64, 69] },
  Em: { bassRoot: 40, voicing: [47, 52, 55, 59, 64] },
  Em7: { bassRoot: 40, voicing: [47, 52, 55, 59, 62] },
  Em9: { bassRoot: 40, voicing: [47, 50, 55, 59, 66] },
  Am7: { bassRoot: 45, voicing: [52, 57, 60, 64, 67] },
  Am9: { bassRoot: 45, voicing: [48, 55, 59, 64, 67] },
  D7: { bassRoot: 38, voicing: [48, 54, 57, 60, 66] },
  D9: { bassRoot: 38, voicing: [48, 54, 57, 60, 64] },
  D9sus: { bassRoot: 38, voicing: [48, 55, 57, 60, 64] },
  Cmaj7: { bassRoot: 36, voicing: [48, 52, 55, 59, 64] },
  Cm6: { bassRoot: 36, voicing: [48, 51, 55, 57, 63] },
  C: { bassRoot: 36, voicing: [48, 52, 55, 60, 64] },
  Bm: { bassRoot: 47, voicing: [50, 54, 59, 62, 66] },
  Bm7: { bassRoot: 47, voicing: [50, 54, 57, 62, 66] },
  Bm9: { bassRoot: 47, voicing: [50, 54, 57, 61, 66] },
  E7: { bassRoot: 40, voicing: [50, 52, 56, 59, 64] },
  A7: { bassRoot: 45, voicing: [49, 52, 55, 57, 61] },
  A13: { bassRoot: 45, voicing: [49, 55, 59, 61, 66] },
  'F#7': { bassRoot: 42, voicing: [49, 52, 54, 58, 61] },
  'F#7b9': { bassRoot: 42, voicing: [49, 52, 55, 58, 61] },
  'F#m7': { bassRoot: 42, voicing: [49, 52, 57, 61, 64] },
  Dmaj7: { bassRoot: 38, voicing: [50, 54, 57, 61, 66] },
  Gm6: { bassRoot: 43, voicing: [50, 55, 58, 62, 64] },
};

/** Pitch classes the bass walks through, by key. */
const gMajorScale = [7, 9, 11, 0, 2, 4, 6];
const bHarmonicMinorScale = [11, 1, 2, 4, 6, 7, 10];
const dMajorScale = [2, 4, 6, 7, 9, 11, 1];

const themeProgression = ['Gmaj7', 'Em7', 'Am7', 'D7', 'Bm7', 'E7', 'Am9', 'D9'];
const answerProgression = ['Cmaj7', 'Cm6', 'Bm7', 'E7', 'Am9', 'D7', 'G69', 'D7'];

/** The song's sections in order, each eight bars. */
const waltzForm = [
  { name: 'intro', scale: gMajorScale, progression: ['Gmaj7', 'Em9', 'Cmaj7', 'D9sus', 'Gmaj7', 'Em9', 'Am9', 'D7'] },
  { name: 'theme', scale: gMajorScale, progression: themeProgression },
  { name: 'answer', scale: gMajorScale, progression: answerProgression },
  { name: 'themeVaried', scale: gMajorScale, progression: ['Gmaj7', 'Em7', 'Am7', 'D7', 'Bm7', 'E7', 'Em7', 'F#7b9'] },
  { name: 'fado', scale: bHarmonicMinorScale, progression: ['Bm', 'Em', 'F#7', 'Bm', 'Gmaj7', 'C', 'F#7b9', 'Bm'] },
  { name: 'fadoAnswer', scale: bHarmonicMinorScale, progression: ['Em', 'Bm', 'Gmaj7', 'F#7', 'Bm', 'Em9', 'A13', 'A7'] },
  { name: 'lift', scale: dMajorScale, progression: ['Dmaj7', 'Bm9', 'Em9', 'A13', 'Dmaj7', 'Bm9', 'Em9', 'A7'] },
  { name: 'liftAnswer', scale: gMajorScale, progression: ['Gmaj7', 'Gm6', 'F#m7', 'Bm9', 'Em9', 'A13', 'Am7', 'D7'] },
  { name: 'breakdown', scale: gMajorScale, progression: ['Gmaj7', 'Gmaj7', 'Cmaj7', 'Cm6', 'Gmaj7', 'Em9', 'Am9', 'D9sus'] },
  { name: 'rise', scale: gMajorScale, progression: ['Gmaj7', 'Em9', 'Cmaj7', 'Cm6', 'Bm7', 'E7', 'Am9', 'D7'] },
  { name: 'themeReturn', scale: gMajorScale, progression: themeProgression },
  { name: 'answerReturn', scale: gMajorScale, progression: answerProgression },
  { name: 'outro', scale: gMajorScale, progression: ['Gmaj7', 'Em9', 'Cmaj7', 'Cm6', 'Gmaj7', 'Em9', 'Am9', 'D9sus'] },
];
const sectionBars = 8;
const sectionStart = Object.fromEntries(
  waltzForm.map((section, index) => [section.name, index * sectionBars]),
);

/**
 * The theme: two four-bar phrases. The first rises from B to D, falls through F sharp, E
 * and D and rests on A over D7; the second climbs a B minor arpeggio, sighs through G
 * sharp over E7 and holds F sharp over D9.
 */
// prettier-ignore
const melodyTheme = [
  [0, 0, 71, 2], [0, 2, 74, 1],
  [1, 0, 78, 1.5], [1, 1.5, 76, 0.5], [1, 2, 74, 1],
  [2, 0, 72, 2], [2, 2, 71, 0.5], [2, 2.5, 72, 0.5],
  [3, 0, 69, 3],
  [4, 0, 74, 1], [4, 1, 78, 1], [4, 2, 81, 1],
  [5, 0, 80, 1.5], [5, 1.5, 78, 0.5], [5, 2, 76, 1],
  [6, 0, 79, 1.5], [6, 1.5, 76, 0.5], [6, 2, 72, 1],
  [7, 0, 78, 3],
];
/** The varied theme: a passing C in the first bar, a turn round F sharp and a new ending that leans into B minor. */
// prettier-ignore
const melodyThemeVaried = [
  [0, 0, 71, 1.5], [0, 1.5, 72, 0.5], [0, 2, 74, 1],
  [1, 0, 78, 1], [1, 1, 79, 0.5], [1, 1.5, 78, 0.5], [1, 2, 74, 1],
  [2, 0, 72, 1.5], [2, 1.5, 76, 0.5], [2, 2, 72, 0.5], [2, 2.5, 71, 0.5],
  [3, 0, 69, 3],
  [4, 0, 74, 1], [4, 1, 78, 1], [4, 2, 81, 1],
  [5, 0, 80, 1.5], [5, 1.5, 78, 0.5], [5, 2, 76, 1],
  [6, 0, 79, 1], [6, 1, 78, 1], [6, 2, 76, 1],
  [7, 0, 79, 1.5], [7, 1.5, 78, 0.5], [7, 2, 73, 1],
];
/** The accordion's slow line under the varied theme, ending on the A sharp that leads to B minor. */
// prettier-ignore
const accordionCounterVaried = [
  [0, 0, 66, 3],
  [1, 0, 67, 3],
  [2, 0, 64, 1.5], [2, 1.5, 67, 1.5],
  [3, 0, 60, 1], [3, 1, 62, 1], [3, 2, 66, 1],
  [4, 0, 66, 3],
  [5, 0, 68, 3],
  [6, 0, 67, 1.5], [6, 1.5, 71, 1.5],
  [7, 0, 70, 3],
];
/** The same counter line fitted to the theme's own ending (Am9 D9), for the flute in the return. */
// prettier-ignore
const counterReturnEnding = [
  [6, 0, 64, 1.5], [6, 1.5, 67, 1.5],
  [7, 0, 69, 3],
];
/**
 * The answer: a Cmaj7 arpeggio up to B, the borrowed C minor 6 turning A, G and E flat,
 * a climb through E7 to high C and a settle onto B over G6/9, with two pickup notes back.
 */
// prettier-ignore
const melodyAnswer = [
  [0, 0, 76, 1], [0, 1, 79, 1], [0, 2, 83, 1],
  [1, 0, 81, 1.5], [1, 1.5, 79, 0.5], [1, 2, 75, 1],
  [2, 0, 74, 2], [2, 2, 78, 1],
  [3, 0, 76, 1], [3, 1, 80, 1], [3, 2, 83, 1],
  [4, 0, 84, 1.5], [4, 1.5, 83, 0.5], [4, 2, 79, 1],
  [5, 0, 78, 1.5], [5, 1.5, 76, 0.5], [5, 2, 72, 1],
  [6, 0, 74, 1], [6, 1, 71, 2],
  [7, 1, 74, 1], [7, 2, 72, 1],
];
/** The fado tune in B minor: F sharp falling to D, the leading tone C sharp over F#7, a reach to C over the flat two. */
// prettier-ignore
const melodyFado = [
  [0, 0, 78, 2], [0, 2, 76, 0.5], [0, 2.5, 74, 0.5],
  [1, 0, 71, 1.5], [1, 1.5, 74, 0.5], [1, 2, 79, 1],
  [2, 0, 78, 1], [2, 1, 76, 0.5], [2, 1.5, 74, 0.5], [2, 2, 73, 1],
  [3, 0, 74, 3],
  [4, 0, 74, 1], [4, 1, 78, 1], [4, 2, 83, 1],
  [5, 0, 84, 1.5], [5, 1.5, 83, 0.5], [5, 2, 79, 1],
  [6, 0, 79, 1], [6, 1, 78, 1], [6, 2, 76, 0.5], [6, 2.5, 73, 0.5],
  [7, 0, 71, 3],
];
/** The flute's fado answer: it rises to A sharp over F#7, resolves to high B and leans on the 13th of A. */
// prettier-ignore
const melodyFadoAnswer = [
  [0, 0, 79, 1.5], [0, 1.5, 78, 0.5], [0, 2, 76, 1],
  [1, 0, 74, 2], [1, 2, 71, 1],
  [2, 0, 74, 1], [2, 1, 78, 1], [2, 2, 81, 1],
  [3, 0, 82, 2], [3, 2, 78, 1],
  [4, 0, 83, 2], [4, 2, 81, 0.5], [4, 2.5, 78, 0.5],
  [5, 0, 79, 1], [5, 1, 78, 1], [5, 2, 74, 1],
  [6, 0, 73, 1.5], [6, 1.5, 74, 0.5], [6, 2, 78, 1],
  [7, 0, 79, 2], [7, 2, 76, 1],
];
/** Held guitar notes in tremolo under the flute's fado answer, a third or sixth below it. */
// prettier-ignore
const guitarTremoloFadoAnswer = [
  [0, 0, 71, 3], [1, 0, 66, 3], [2, 0, 71, 3], [3, 0, 73, 3],
  [4, 0, 74, 3], [5, 0, 71, 3], [6, 0, 69, 3], [7, 0, 73, 3],
];
/** The lift in D major: F sharp to A, a peak on C sharp over Bm9, then an octave leap to high D. */
// prettier-ignore
const melodyLift = [
  [0, 0, 78, 2], [0, 2, 81, 1],
  [1, 0, 85, 1.5], [1, 1.5, 83, 0.5], [1, 2, 81, 1],
  [2, 0, 79, 2], [2, 2, 78, 0.5], [2, 2.5, 79, 0.5],
  [3, 0, 76, 3],
  [4, 0, 78, 1], [4, 1, 81, 1], [4, 2, 86, 1],
  [5, 0, 85, 2], [5, 2, 81, 1],
  [6, 0, 83, 1.5], [6, 1.5, 81, 0.5], [6, 2, 79, 1],
  [7, 0, 76, 1.5], [7, 1.5, 78, 0.5], [7, 2, 79, 1],
];
/** The guitar's lift answer: E over the borrowed Gm6 with a B flat below, then down through C natural to G. */
// prettier-ignore
const melodyLiftAnswer = [
  [0, 0, 78, 2], [0, 2, 74, 1],
  [1, 0, 76, 2], [1, 2, 70, 1],
  [2, 0, 73, 1.5], [2, 1.5, 76, 0.5], [2, 2, 81, 1],
  [3, 0, 78, 3],
  [4, 0, 79, 1], [4, 1, 78, 1], [4, 2, 74, 1],
  [5, 0, 73, 1.5], [5, 1.5, 76, 0.5], [5, 2, 78, 1],
  [6, 0, 79, 1.5], [6, 1.5, 76, 0.5], [6, 2, 72, 1],
  [7, 0, 72, 1], [7, 1, 69, 1], [7, 2, 66, 1],
];
/** The accordion's chromatic line under the lift answer: B, B flat, A, then down to the C that resolves to B. */
// prettier-ignore
const accordionCounterLiftAnswer = [
  [0, 0, 71, 3], [1, 0, 70, 3], [2, 0, 69, 3], [3, 0, 69, 3],
  [4, 0, 67, 3], [5, 0, 67, 3], [6, 0, 64, 3], [7, 0, 60, 3],
];
/** The breakdown's celesta tune: the theme's opening an octave up, then a slower fall to A. */
// prettier-ignore
const celestaBreakdown = [
  [0, 0, 83, 2], [0, 2, 86, 1],
  [1, 0, 90, 1.5], [1, 1.5, 88, 0.5], [1, 2, 86, 1],
  [2, 0, 84, 2], [2, 2, 83, 0.5], [2, 2.5, 84, 0.5],
  [3, 0, 81, 2], [3, 2, 75, 1],
  [4, 0, 83, 1], [4, 1, 86, 1], [4, 2, 90, 1],
  [5, 0, 86, 1.5], [5, 1.5, 83, 0.5], [5, 2, 79, 1],
  [6, 0, 84, 1], [6, 1, 83, 1], [6, 2, 79, 1],
  [7, 0, 81, 3],
];
/** The accordion's falling line in the first half of the rise. */
// prettier-ignore
const accordionRise = [
  [0, 0, 66, 3], [1, 0, 67, 3], [2, 0, 64, 3], [3, 0, 63, 3],
];
/** The flute leads the rise into the return, ending on two pickups that fall to the theme's B. */
// prettier-ignore
const fluteRise = [
  [4, 0, 74, 1], [4, 1, 78, 1], [4, 2, 81, 1],
  [5, 0, 80, 2], [5, 2, 76, 1],
  [6, 0, 79, 1.5], [6, 1.5, 76, 0.5], [6, 2, 72, 1],
  [7, 0, 78, 1], [7, 1, 74, 1], [7, 2, 72, 1],
];
/** The outro: the theme's opening, slower, then a turn to E flat and D over Cm6. */
// prettier-ignore
const guitarOutro = [
  [0, 0, 71, 2], [0, 2, 74, 1],
  [1, 0, 78, 1.5], [1, 1.5, 76, 0.5], [1, 2, 74, 1],
  [2, 0, 72, 3],
  [3, 0, 75, 1.5], [3, 1.5, 74, 1.5],
];
/** The celesta echoes the outro's tune and rests on A over D9sus. */
// prettier-ignore
const celestaOutro = [
  [4, 0, 83, 2], [4, 2, 86, 1],
  [5, 0, 88, 1.5], [5, 1.5, 86, 0.5], [5, 2, 83, 1],
  [6, 0, 84, 2], [6, 2, 79, 1],
  [7, 0, 81, 3],
];
/** Celesta sparkles: a hint of the theme in the intro, then little figures in the melody's gaps. */
// prettier-ignore
const sparklesIntro = [
  [4, 0, 79, 1], [4, 1, 83, 1], [4, 2, 86, 1],
  [5, 1, 90, 1],
  [6, 0, 84, 1], [6, 2, 88, 1],
  [7, 0, 86, 1], [7, 2, 81, 1],
];
// prettier-ignore
const sparklesTheme = [
  [3, 1, 81, 1], [3, 2, 86, 1],
  [7, 1, 85, 1], [7, 2, 86, 1],
];
// prettier-ignore
const sparklesAnswer = [
  [6, 1.5, 83, 1], [6, 2, 86, 1], [7, 0, 91, 1],
];
// prettier-ignore
const sparklesLift = [
  [0, 1, 90, 1], [0, 2, 93, 1],
  [3, 1, 88, 1], [3, 2, 92, 1],
  [5, 2, 88, 1],
  [7, 0, 91, 1], [7, 1, 88, 1],
];

/** Chime accents at a few arrivals: [section, bar, beat, midiNote, pan]. */
const chimeAccents = [
  ['intro', 4, 0, 67, -0.35],
  ['lift', 0, 0, 74, 0.4],
  ['breakdown', 0, 0, 71, -0.3],
  ['themeReturn', 0, 0, 67, 0.35],
];
/** Bird calls: [section, bar, beat, pan]. Very few, so each one is a small surprise. */
const birdCalls = [
  ['intro', 2, 1, -0.6],
  ['lift', 5, 2, 0.55],
  ['breakdown', 1, 0.5, 0.65],
  ['breakdown', 5, 2, -0.5],
  ['outro', 4, 1, 0.6],
];

/** Harp patterns: voice indices into the chord, one per eighth note, `null` a rest. */
const harpPatterns = {
  flowing: [0, 2, 3, 4, 3, 2],
  rolling: [0, 1, 2, 3, 4, 2],
  sparse: [0, null, 3, null, 4, null],
};
/** Bass patterns: [beat, role, lengthInBeats]. */
const bassPatterns = {
  downbeat: [[0, 'root', 2.6]],
  walkIn: [
    [0, 'root', 1.8],
    [2, 'approach', 0.9],
  ],
};

/**
 * How each section is played. A number applies to every bar of the section; a list gives
 * one value per bar so parts can fade in and out; a function takes the bar in the section.
 */
const waltzArrangement = {
  intro: {
    pad: [0.6, 0.65, 0.7, 0.72, 0.72, 0.7, 0.68, 0.65],
    harp: [0.7, 0.75, 0.8, 0.85, 0.9, 0.9, 0.9, 0.9],
    harpPattern: (bar) => (bar < 2 ? 'sparse' : 'flowing'),
    jazzGuitar: 0,
    bass: [0, 0, 0.55, 0.6, 0.7, 0.75, 0.8, 0.85],
    bassPattern: () => 'downbeat',
    brush: 0,
  },
  theme: {
    pad: 0.5,
    harp: 0.75,
    harpPattern: () => 'flowing',
    jazzGuitar: 0,
    bass: 0.9,
    bassPattern: () => 'downbeat',
    brush: [0.35, 0.4, 0.45, 0.5, 0.55, 0.6, 0.65, 0.7],
  },
  answer: {
    pad: 0.45,
    harp: 0.45,
    harpPattern: () => 'sparse',
    jazzGuitar: 0.85,
    bass: 0.95,
    bassPattern: (bar) => (bar === 7 ? 'walkIn' : 'downbeat'),
    brush: 0.8,
  },
  themeVaried: {
    pad: 0.3,
    harp: 0.8,
    harpPattern: () => 'flowing',
    jazzGuitar: 0.6,
    bass: 1,
    bassPattern: () => 'downbeat',
    brush: 0.85,
  },
  fado: {
    pad: 0.75,
    harp: 0,
    harpPattern: () => 'sparse',
    jazzGuitar: 1,
    bass: 1,
    bassPattern: (bar) => (bar === 7 ? 'walkIn' : 'downbeat'),
    brush: 0.6,
  },
  fadoAnswer: {
    pad: 0.6,
    harp: 0.45,
    harpPattern: () => 'sparse',
    jazzGuitar: 0.85,
    bass: 1,
    bassPattern: () => 'downbeat',
    brush: 0.6,
  },
  lift: {
    pad: 0.5,
    harp: 1,
    harpPattern: () => 'rolling',
    jazzGuitar: 0.5,
    bass: 1,
    bassPattern: () => 'downbeat',
    brush: 0.95,
  },
  liftAnswer: {
    pad: 0.3,
    harp: 0.9,
    harpPattern: () => 'flowing',
    jazzGuitar: 0.6,
    bass: 1,
    bassPattern: (bar) => (bar === 7 ? 'walkIn' : 'downbeat'),
    brush: [0.95, 0.95, 0.9, 0.85, 0.75, 0.6, 0.45, 0.3],
  },
  breakdown: {
    pad: 0.7,
    harp: [0, 0, 0, 0, 0.35, 0.4, 0.45, 0.5],
    harpPattern: () => 'sparse',
    jazzGuitar: 0,
    bass: [0, 0, 0, 0, 0.5, 0.55, 0.6, 0.65],
    bassPattern: () => 'downbeat',
    brush: 0,
  },
  rise: {
    pad: 0.5,
    harp: [0.6, 0.65, 0.7, 0.75, 0.8, 0.8, 0.85, 0.85],
    harpPattern: (bar) => (bar < 2 ? 'sparse' : 'flowing'),
    jazzGuitar: 0,
    bass: [0.7, 0.75, 0.8, 0.85, 0.9, 0.9, 0.95, 0.95],
    bassPattern: (bar) => (bar === 7 ? 'walkIn' : 'downbeat'),
    brush: [0, 0, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7],
  },
  themeReturn: {
    pad: 0.4,
    harp: 0.85,
    harpPattern: () => 'flowing',
    jazzGuitar: 0.5,
    bass: 1,
    bassPattern: (bar) => (bar === 7 ? 'walkIn' : 'downbeat'),
    brush: 0.9,
  },
  answerReturn: {
    pad: 0.45,
    harp: 0.6,
    harpPattern: () => 'rolling',
    jazzGuitar: 0.8,
    bass: 1,
    bassPattern: () => 'downbeat',
    brush: [0.95, 0.95, 0.9, 0.9, 0.85, 0.8, 0.75, 0.7],
  },
  outro: {
    pad: [0.5, 0.52, 0.55, 0.58, 0.6, 0.6, 0.6, 0.6],
    harp: [0.85, 0.82, 0.8, 0.78, 0.75, 0.72, 0.7, 0.7],
    harpPattern: (bar) => (bar < 6 ? 'flowing' : 'sparse'),
    jazzGuitar: 0,
    bass: [0.85, 0.8, 0.75, 0.7, 0.65, 0.6, 0.55, 0.5],
    bassPattern: () => 'downbeat',
    brush: [0.6, 0.5, 0.4, 0.3, 0.2, 0.1, 0, 0],
  },
};

function sectionForBar(bar) {
  const section = waltzForm[Math.floor(bar / sectionBars)];
  return { section, barInSection: bar % sectionBars };
}

function settingForBar(bar, settingName) {
  const { section, barInSection } = sectionForBar(bar);
  const setting = waltzArrangement[section.name][settingName];
  if (typeof setting === 'function') return setting(barInSection);
  return Array.isArray(setting) ? setting[barInSection] : setting;
}

/** The whole score: chords and every written part, with bars counted from the song's start. */
export function composeTulipWaltz() {
  const at = (sectionName, notes) => atBar(sectionStart[sectionName], notes);
  const counterReturn = withEnding(accordionCounterVaried, 6, counterReturnEnding);
  return {
    chords: waltzChords,
    progression: waltzForm.flatMap((section) => section.progression),
    guitar: [
      ...at('theme', melodyTheme),
      ...at('themeVaried', melodyThemeVaried),
      ...at('fado', melodyFado),
      ...at('liftAnswer', melodyLiftAnswer),
      ...at('themeReturn', melodyTheme),
      ...at('outro', softer(guitarOutro, 0.85)),
    ],
    guitarSoft: [
      ...at('fadoAnswer', softer(guitarTremoloFadoAnswer, 0.5)),
      ...at('answerReturn', softer(transpose(melodyAnswer, -12), 0.55)),
    ],
    flute: [
      ...at('answer', softer(melodyAnswer, 0.9)),
      ...at('fadoAnswer', melodyFadoAnswer),
      ...at('lift', melodyLift),
      ...at('rise', softer(fluteRise, 0.85)),
      ...at('themeReturn', softer(counterReturn, 0.45)),
      ...at('answerReturn', melodyAnswer),
    ],
    accordion: [
      ...at('themeVaried', softer(accordionCounterVaried, 0.8)),
      ...at('liftAnswer', softer(accordionCounterLiftAnswer, 0.8)),
      ...at('rise', softer(accordionRise, 0.8)),
    ],
    celestaLead: [...at('breakdown', celestaBreakdown), ...at('outro', softer(celestaOutro, 0.85))],
    sparkles: [
      ...at('intro', sparklesIntro),
      ...at('theme', sparklesTheme),
      ...at('answer', sparklesAnswer),
      ...at('lift', sparklesLift),
      ...at('themeReturn', sparklesTheme),
      ...at('answerReturn', sparklesAnswer),
    ],
  };
}

export function renderTulipWaltz() {
  const score = composeTulipWaltz();
  const song = createSong({ beatsPerMinute: 90, beatsPerBar: 3, bars: score.progression.length });
  const random = createRandom(214);
  const birdRandom = createRandom(1409);

  const guitar = song.createBus();
  playMelody(guitar, song, score.guitar, {
    gain: 1,
    pan: -0.15,
    instrument: 'portugueseGuitar',
    tremoloFromBeats: 3,
    random,
  });
  playMelody(guitar, song, score.guitarSoft, {
    gain: 1,
    pan: -0.25,
    instrument: 'portugueseGuitar',
    tremoloFromBeats: 3,
    random,
  });
  const flute = song.createBus();
  playMelody(flute, song, score.flute, { gain: 1, pan: 0.15, random });
  const accordion = song.createBus();
  playPad(accordion, song, score.progression, score.chords, {
    gain: 0.5,
    gainForBar: (bar) => settingForBar(bar, 'pad'),
    pan: 0,
  });
  playMelody(accordion, song, score.accordion, { gain: 1, pan: -0.1, instrument: 'accordion' });
  lowPassBus(accordion, 1800);
  const harp = song.createBus();
  playArpeggios(harp, song, score.progression, score.chords, {
    patternForBar: (bar) => harpPatterns[settingForBar(bar, 'harpPattern')],
    gainForBar: (bar) => settingForBar(bar, 'harp'),
    gain: 1,
    pan: 0.3,
    ringSeconds: 2,
    pluckPosition: 0.25,
    random,
  });
  const jazzGuitar = song.createBus();
  playWaltzChords(jazzGuitar, song, score.progression, score.chords, {
    gain: 1,
    gainForBar: (bar) => settingForBar(bar, 'jazzGuitar'),
    pan: -0.35,
    random,
  });
  lowPassBus(jazzGuitar, 2600);
  const bass = song.createBus();
  playBass(bass, song, score.progression, score.chords, {
    patternForBar: (bar) => bassPatterns[settingForBar(bar, 'bassPattern')],
    gainForBar: (bar) => settingForBar(bar, 'bass'),
    gain: 1,
    decayPerSecond: 1.3,
    scaleForBar: (bar) => sectionForBar(bar).section.scale,
  });
  const celesta = song.createBus();
  playMelody(celesta, song, score.celestaLead, { gain: 1, pan: 0.2, instrument: 'celesta' });
  playMelody(celesta, song, softer(score.sparkles, 0.55), {
    gain: 1,
    pan: 0.45,
    instrument: 'celesta',
  });
  const chimes = song.createBus();
  for (const [sectionName, bar, beat, midiNote, pan] of chimeAccents) {
    addChimeNote(chimes, {
      startSeconds: beatSecondsFromStart(song, sectionStart[sectionName] + bar, beat),
      midiNote,
      gain: 1,
      pan,
    });
  }
  const birds = song.createBus();
  for (const [sectionName, bar, beat, pan] of birdCalls) {
    addBirdCall(birds, {
      startSeconds: beatSecondsFromStart(song, sectionStart[sectionName] + bar, beat),
      gain: 0.7 + birdRandom() * 0.3,
      pan,
      random: birdRandom,
    });
  }
  const brushes = song.createBus();
  for (let bar = 0; bar < song.bars; bar += 1) {
    const brushGain = settingForBar(bar, 'brush');
    if (brushGain <= 0) continue;
    for (const beat of [0, 1, 2]) {
      const isDownbeat = beat === 0;
      addBrushSwish(brushes, {
        startSeconds: beatSecondsFromStart(song, bar, beat) + (random() - 0.5) * 0.01 - 0.03,
        lengthSeconds: isDownbeat ? 0.42 : 0.2,
        gain: brushGain * (isDownbeat ? 0.8 : 0.55 + random() * 0.1),
        pan: isDownbeat ? -0.15 : 0.2,
        random,
      });
    }
  }

  const levels = [
    [guitar, 0.72],
    [flute, 0.18],
    [accordion, 0.2],
    [harp, 0.22],
    [jazzGuitar, 0.2],
    [bass, 0.27],
    [celesta, 0.22],
    [chimes, 0.12],
    [birds, 0.03],
    [brushes, 0.08],
  ];
  const mix = mixBuses(song, levels);
  const singing = mixBuses(song, [
    [guitar, 0.72],
    [flute, 0.18],
    [celesta, 0.22],
  ]);
  addStereoEcho(mix, singing, {
    leftDelaySeconds: song.beatSeconds * 0.75,
    rightDelaySeconds: song.beatSeconds * 1.5,
    feedback: 0.25,
    level: 0.14,
  });
  const send = mixBuses(
    song,
    levels.filter(([bus]) => bus !== bass && bus !== brushes),
  );
  addReverb(mix, send, { level: 0.55, size: 1.15, feedback: 0.8, damping: 0.5 });
  return finish(mix, 'tulip-waltz.mp3');
}
