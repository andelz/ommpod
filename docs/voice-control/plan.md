# Plan: voice control

Written 2026-12-26. A plan only, nothing is implemented.

## Recommendation

Build **push to talk inside the app, with speech recognised on the phone**: tap a microphone,
say one command, done. Before building it, spend a short test on your phone (step 0), because
one thing decides everything and could not be confirmed from documentation: **whether Chrome on
Android recognises German speech without sending it to a server.**

If the phone cannot do that, do not fall back to server recognition silently. Your product
direction says user data stays on the device, and a voice recording is user data.

## What voice can and cannot do in a web app

| Situation | Possible? |
| --- | --- |
| App open, screen on, after a tap | Yes, this is what the plan covers |
| App open, listening all the time for a wake word | Not recommended: battery, a permanent microphone indicator, and the podcast itself talks |
| Phone locked or app in the background | Not planned: a web page cannot rely on the microphone there |
| "Hey Google, pause" | Probably works already, because the app registers with the system media controls. Test in step 0 |

So voice in the app does not replace the headphone buttons while the phone is in a pocket. It
helps when the phone is in a holder or on the kitchen table. If your main wish is the pocket,
step 0 may show that the assistant already covers it, and the rest is not needed.

## Options

| Option | Data stays on the phone | Effort | Assessment |
| --- | --- | --- | --- |
| A. Browser recognition, on-device only (`processLocally = true`) | Yes | Small | **Recommended**, if step 0 succeeds |
| B. Browser recognition, default mode | No, may use a server | Small | Only with your explicit decision and a notice in the app |
| C. Own recogniser in the app (WebAssembly, for example Vosk) | Yes | Large | Fallback. Adds a model download and a dependency; no suitable German phone model confirmed yet |
| D. Rely on the phone's assistant only | Outside the app | None | Good enough if pause and play are all you want |

## Commands

Few, short, and only what the app already does. Skipping by voice does not conflict with "no
skip buttons": that rule is about buttons on screen, and the actions exist for the lock screen.
Please confirm (question 3).

| Command | German | English | Calls |
| --- | --- | --- | --- |
| Play | "abspielen", "weiter" | "play", "resume" | `player.togglePlay()` when paused |
| Pause | "pause", "stopp" | "pause", "stop" | `player.togglePlay()` when playing |
| Back / forward | "zurück", "vor", "zwei Minuten vor" | "back", "forward two minutes" | `player.seekRelative()` |
| Speed | "schneller", "langsamer", "normal" | "faster", "slower", "normal" | `player.setPlaybackRate()` |
| Next | "nächste Folge" | "next episode" | `downloads.nextAfter()`, then `player.play()` |
| Open a screen | "Downloads", "Startseite" | "downloads", "home" | `Router` |

- "Next" keeps the current episode and its position. It does not count as played.
- Nothing that deletes anything gets a voice command. A misheard word must be harmless.
- Playing a podcast by name comes later, if at all: names are the hardest thing to recognise.

## How it behaves

1. The user taps the microphone. The podcast pauses, because the phone would hear it as well.
2. A bottom sheet shows "Listening…" and the words as they are recognised.
3. A known command runs at once, and the sheet closes. Playback continues, unless the command
   was "pause" or the podcast was not playing before.
4. An unknown command shows what was heard and three examples. Silence closes the sheet.
5. A denied microphone or missing language pack gets a message that says what to do.

The microphone button is only shown where on-device recognition is available. It goes on Now
Playing. That needs a new exception in `CLAUDE.md`, because the transport there is limited to
play/pause, speed and seek bar.

## Structure

- `voice-commands.ts`: a pure function, text and language in, command or `null` out. No browser
  API, so all phrases can be tested quickly.
- `VoiceService`: owns the recogniser and the states idle, listening, failed. The only file that
  knows the browser API, so option C could replace it.
- `VoiceSheetComponent`: the bottom sheet.
- Commands call the existing `PlayerService` and `DownloadService`; no second path into playback.
- Texts in `en.json` and `de.json`. The recognition language follows the app language.

## Steps

### 0. Test on your phone (decides whether to go on)
Open the installed app or any https page in Chrome on the phone, connect it to
`chrome://inspect` on a computer, and run in the console:

```js
await SpeechRecognition.available({ langs: ['de-DE'], processLocally: true })
```

- [ ] `available`, `downloadable` or `downloading`: go on. `unavailable`, or an error: stop here and decide between C and D.
- [ ] If downloadable: does `SpeechRecognition.install({ langs: ['de-DE'], processLocally: true })` succeed, and how large is the download?
- [ ] In flight mode, are "pause", "zurück" and "zwei Minuten vor" recognised?
- [ ] Does the podcast pause and continue cleanly, on the speaker and with Bluetooth headphones?
      Bluetooth may switch to call quality while the microphone is on.
- [ ] Does "Hey Google, pause" control the app, also while locked?

### 1. Specify
- [ ] OpenSpec change `voice-control` with a new `voice-control` capability, using the results of step 0.

### 2. Commands
- [ ] `voice-commands.ts` with tests for every phrase in both languages, numbers as words and digits, and sentences that must *not* trigger anything.

### 3. Recognition
- [ ] `VoiceService`, always with `processLocally = true`. Tests with a fake recogniser: result, silence, denied microphone, missing language pack, cancel.
- [ ] A test that recognition never starts without `processLocally`.

### 4. Screen
- [ ] Button and sheet, following `node_modules/omm-ui/AGENTS.md`; new exception in `CLAUDE.md`.
- [ ] First use: explain in one sentence that speech stays on the phone, then ask for the microphone.

### 5. Check on the phone
- [ ] All commands in both languages, offline, on the speaker and with headphones, in a quiet and a noisy place. Agree on a target first, for example 9 of 10 commands understood.

## Risks

- **The browser feature is young.** Reports describe language packs that fail after installing, and it was switched off again on ChromeOS. The button must disappear when it is not available.
- **Microphone and playback compete for the sound output** on Android. That is why the podcast pauses first.
- **Commands are single words**, which are easier to mishear than sentences. Hence no deleting commands. The browser's word hints (`phrases`) may help; whether they work on Android is open.

## Questions for you

1. Where do you want to use it: phone in a holder, in the kitchen, or in a pocket? For the pocket, option D is the honest answer.
2. If on-device recognition is not available, is server recognition acceptable with a clear notice, or never?
3. Is skipping by voice fine, although the app shows no skip buttons?

## Sources

What they do not say matters as much: none confirms on-device recognition in Chrome for Android,
or a German language pack.

- [MDN: SpeechRecognition.available()](https://developer.mozilla.org/docs/Web/API/SpeechRecognition/available_static), [install()](https://developer.mozilla.org/docs/Web/API/SpeechRecognition/install_static), [processLocally](https://developer.mozilla.org/docs/Web/API/SpeechRecognition/processLocally), [phrases](https://developer.mozilla.org/docs/Web/API/SpeechRecognition/phrases)
- [Chromium: Intent to Ship, on-device Web Speech API](https://groups.google.com/a/chromium.org/g/blink-dev/c/VNOok2dbmHM)
- [Chromium discussion: problems with language packs, ChromeOS](https://groups.google.com/a/chromium.org/g/chrome-ai-dev-preview-discuss/c/Rlyc2uAsFCY)
- [Android: manage audio focus](https://developer.android.com/media/optimize/audio-focus)
- [vosk-browser](https://github.com/ccoreilly/vosk-browser)
