// Generates the bouquet's background waltz as a stereo MP3 in public/audio/tulip-waltz.mp3.
//
// The song (scripts/audio/songs/tulip-waltz.mjs) is a soft waltz in thirteen 8-bar sections
// (intro, themes, a fado-tinged minor section, a lift, a quiet breakdown, a return and an
// outro that leads back into the intro) so it stays interesting when it plays on repeat.
// The sound kit lives in scripts/audio/lib.mjs: every voice is soft-edged, the mix gets a
// damped reverb and a low-pass on everything, and the track is set to a low RMS loudness so
// it sits under the visuals.
//
// Every sound is written into a circular buffer exactly one song long: a note or echo that
// rings past the end wraps round to the start, and the reverb and filters run twice round
// the song so their state at the seam matches. The song is a whole number of bars at a
// tempo whose beat is a whole number of samples, so the beat grid wraps cleanly too. The
// last sample therefore flows straight into the first and the file loops without a click.
// An MP3 encoder hears silence before the first sample and after the last, which smears the
// edges, so the file is encoded with a little of the song's own tail in front and its head
// behind, and the gapless (LAME) tag is told to trim exactly those samples. Needs ffmpeg
// with libmp3lame on PATH (or set FFMPEG to its full path).
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  bitrate,
  encodeWav,
  measureLevels,
  sampleRate,
  trimWraparound,
  withWraparound,
} from './lib.mjs';
import { renderTulipWaltz } from './songs/tulip-waltz.mjs';

const ffmpegCommand = process.env.FFMPEG ?? 'ffmpeg';
const outputDirectory = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'public', 'audio');
const fileName = 'tulip-waltz.mp3';
/** 104 bars of 3 beats at 90 beats per minute (29,400 samples a beat): exactly 208 seconds. The player relies on it. */
const expectedLoopSamples = 104 * 3 * 29400;

mkdirSync(outputDirectory, { recursive: true });
const workDirectory = mkdtempSync(join(tmpdir(), 'tulip-audio-'));
try {
  const loop = renderTulipWaltz();
  if (loop.length !== expectedLoopSamples) {
    throw new Error(
      `${fileName} rendered ${loop.length} samples, but the player expects exactly ${expectedLoopSamples} (104 bars of 3/4 at 90 beats per minute).`,
    );
  }
  const wavPath = join(workDirectory, fileName.replace(/\.mp3$/, '.wav'));
  writeFileSync(wavPath, encodeWav(withWraparound(loop)));
  const outputPath = join(outputDirectory, fileName);
  const result = spawnSync(
    ffmpegCommand,
    [
      '-hide_banner',
      '-loglevel',
      'error',
      '-y',
      '-i',
      wavPath,
      '-codec:a',
      'libmp3lame',
      '-b:a',
      bitrate,
      '-ar',
      String(sampleRate),
      '-ac',
      '2',
      '-id3v2_version',
      '0',
      '-write_id3v1',
      '0',
      outputPath,
    ],
    { stdio: 'inherit' },
  );
  if (result.error || result.status !== 0) {
    throw new Error(
      `ffmpeg could not encode ${fileName}: ${result.error?.message ?? `exit code ${result.status}`}. Install ffmpeg with libmp3lame or set FFMPEG to its path.`,
    );
  }
  writeFileSync(outputPath, trimWraparound(readFileSync(outputPath), fileName));
  const seconds = loop.length / sampleRate;
  const minutes = `${Math.floor(seconds / 60)}:${String(Math.round(seconds % 60)).padStart(2, '0')}`;
  const { peak, rms } = measureLevels(loop);
  console.log(
    `${fileName}: ${minutes} (${seconds.toFixed(1)}s, ${loop.length} samples), ${(statSync(outputPath).size / 1024).toFixed(0)} KiB, peak ${peak.toFixed(3)}, RMS ${rms.toFixed(4)}`,
  );
} finally {
  rmSync(workDirectory, { recursive: true, force: true });
}
