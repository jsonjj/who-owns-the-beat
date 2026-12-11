# Audio provenance and transport

All in-game sounds are synthesized locally from source code in `src/audio/synthesis.ts`. No music recordings, samples, soundfonts, microphone input, uploaded audio, external audio URLs, recognizable song melodies, or imitated performers are used. Synthesizer techniques such as oscillators, frequency modulation, filtered noise, and envelopes are general techniques; their use is not a guarantee against every possible copyright claim. The simulation's ownership, release credits, and rewards are fictional and do not transfer real rights.

## Original sound definitions

| Family | IDs / pitches | Construction |
| --- | --- | --- |
| Drums | `kit`: 0 kick, 1 snare, 2 closed hat, 3 open hat, 4 clap, 5 percussion | Kick and percussion use descending sine oscillators; snare uses seeded band-pass noise and a descending sine body; hats use high-pass seeded noise with different decays; clap uses three short noise bursts and a band-pass filter. |
| Melody | `keys`, `soft`, `pluck`, `bell`, `lead` | Electric-style keys use decaying 2:1 FM; soft synth uses gently detuned triangles; pluck uses a descending low-pass envelope; bell uses noninteger 2.76:1 FM; warm lead uses detuned filtered saw oscillators. |
| Bass | `sub`, `synth`, `bass-pluck` | Low-pass sine sub; filtered saw bass; low-pass triangle pluck. |
| Harmony | `pad`, `strings`, `chord-keys`, `chord-pluck` | Slow detuned pad, filtered detuned string-like oscillators, FM chord keys, and staggered plucked chord texture. These are synthetic textures, not recordings of physical instruments. |
| Effects | `dry`, `space`, `echo` | Dry bus; original seeded 0.9-second stereo decaying-noise impulse; 225ms delay with feedback 0.24 and bounded wet gain. |

Every stochastic component uses the serialized music seed and deterministic xorshift generator. Noise and impulse responses are generated in the browser, never fetched. Drum-note seeds incorporate musical step and pitch. Seeds repeat with the source loop, and an unchanged score renders reproducibly within the tested browser implementation. Browser engines and operating systems can differ in DSP implementation; byte equality is not promised even within a browser when native floating-point convolution/FM work is parallelized. Eight repeated Chromium renders measured maximum sample differences up to 7.16×10⁻⁷ and RMS differences up to 2.48×10⁻⁸; an integrated run under concurrent browser load measured a 1.02×10⁻⁶ maximum. Tests require differences below one quarter of a PCM16 quantum (7.63×10⁻⁶) and RMS difference below 10⁻⁷ (−140dB), while musical event times and seeded source data remain exact.

The original starter patterns are deliberately simple arrangements of compatible notes and grid rhythms, authored in `src/shared/domain.ts`. They are suggestions/fallbacks, and system fallbacks must retain system attribution in contribution history. Applying a starter is an explicit creative choice; the application does not claim that the user composed every generated note.

## Musical score contract

The room uses 100 BPM, 4/4, C minor pentatonic. A two-bar source lasts 4.8 seconds. Two source sections A/B make the fixed four-bar release of 9.6 seconds. Drum steps are 32 sixteenths; melody/bass steps are 16 eighths; harmony steps are four two-beat positions. Note length is measured in the respective track's grid units. Each arrangement section independently enables tracks and applies relative track volumes. Local solo/mute is represented by a cloned audition arrangement, preserving accepted source music.

Melody and bass use MIDI pitches. Drum pitches are six instrument indices. Harmony uses four compatible voicing identifiers: 48 = Cm (C/G/E♭), 51 = E♭ (E♭/B♭/G), 55 = Cm7 (C/B♭/E♭/G), 58 = E♭ add6 (E♭/B♭/C/G). All notes belong to the room's shared scale. This is a deliberate compact encoding of chord choices, not a chromatic chord-root editor.

## Playback and export

`AudioEngine.enable()` must run from an explicit user action. Browsers may suspend audio when backgrounded or require a renewed gesture after interruption. `play()` uses the audio clock, a 25ms polling interval, and a 100ms scheduling horizon. Accepted updates swap at the next unscheduled bar boundary, with the existing musical transport retained. Voices use short gain ramps, bounded filters, a compressor, and a soft peak ceiling. Stop fades the transport and disconnects scheduled sources/effect nodes. There is one transport per engine; beginning another play cancels the previous play, including asynchronous render completion. Visual step callbacks report sixteenth positions 0–63.

Seeking realtime preview starts on the next sixteenth; sustained notes that began before the seek point are not reconstructed. Classroom listening uses `playRendered()` instead: it renders the complete final score and seeks into the normalized PCM buffer, retaining sustained notes/effects correctly. The listening duration is uniform; one or two complete releases plus the same 1.2-second effect tail. The UI should designate one host/projector output and keep audience devices silent unless personal listening is enabled. Local synthesis is not sample-accurate synchronization between phones.

`renderMusic()` uses the exact same graph in `OfflineAudioContext`, 48,000Hz, two channels. One play is 518,400 frames (10.8s = 9.6s score + 1.2s tail), two plays are 979,200 frames (20.4s). Exports are RIFF/WAVE interleaved little-endian signed 16-bit PCM, with the same normalized buffer used for listening. It applies a uniform integrated RMS target of 0.12 and peak ceiling 0.92, with maximum 4× upward gain to avoid boosting near-silence/noise. This is an RMS normalization policy, not a claim of broadcast LUFS compliance; sparse or highly transient music can remain quieter when peak protection binds. Silent/nonfinite renders reject explicitly. Every tail has the same final 30ms fade.

## Dependencies and verification

The runtime engine adds no npm audio dependencies or third-party audio assets. It uses the browser's native [Web Audio API](https://www.w3.org/TR/webaudio-1.1/). The generated code and procedural audio are part of this repository; no third-party audio asset license is required. Repository dependency versions/licenses remain documented in the package lockfile and project dependency inventory; no unsupported license is asserted here.

`tests/audio.test.ts` verifies score grid mapping, arrangement mute/volume handling, required timbre inventory, and WAV header/channel/sample encoding. `tests/audio-browser.test.ts` runs actual headless Chromium Web Audio, measures finite/nonempty normalized stereo samples and deterministic repeated renders, exercises all 12 melodic/bass/harmony timbres plus the six drum sounds, rejects silent music, and verifies both transport lifecycles, exact next-bar scheduling, and normalized seek playback. Scheduling checks wait on the native audio-clock condition with a bounded timeout rather than assuming wall-clock delays equal musical time. Run `npx playwright install chromium` once, then `npm test -- tests/audio.test.ts tests/audio-browser.test.ts`.

These automated tests verify rendered buffers and browser node scheduling. They do not prove sound quality through a physical speaker, headphone comfort, iOS/Safari device behavior, or venue Wi-Fi. Rehearse on the actual Mac and a physical participant phone before presenting. Start at a modest device volume, enable audio intentionally, check every editor/kit voice, test stop and browser interruption, and export/replay a final WAV. Everyone can participate using the visual pattern controls without listening.

The space effect uses 13 deterministic filtered delay taps (17–787 ms) with seeded signed decay gains. This avoids native multithreaded convolution differences observed on Linux CI while preserving the same realtime/offline graph and equal release tail.
