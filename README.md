# SOLSTICE

**Personal deep work desk & circadian energy orchestrator** — runs entirely in the browser, with no account required and full offline support.

SOLSTICE helps you schedule your most demanding work during your natural peak focus hours, lock a single target per session, and stay shielded from distractions while you work. Its interface draws inspiration from tactile hardware instruments (Braun, Teenage Engineering), featuring rotary knobs, a live oscilloscope, and LED indicators instead of generic web cards.

![Daylight theme](docs/daylight.png)

![Studio dark theme with an active locked session](docs/studio.png)

## Table of Contents

- [Features](#features)
- [Keyboard Shortcuts](#keyboard-shortcuts)
- [Getting Started](#getting-started)
- [Testing](#testing)
- [Project Structure](#project-structure)
- [Data & Privacy](#data--privacy)
- [Accessibility](#accessibility)
- [Known Limitations](#known-limitations)

## Features

### 1. 24-Hour Circadian Arc & Single-Target Focus Lock
- 24-hour Heliodon dial (`12:00` noon at the top, `00:00` midnight at the bottom). Drag sessions to reschedule or pull the end handle to resize in 15-minute steps.
- Each session locks exactly one goal. Engaging **Focus Lock** makes the goal read-only and runs a wall-clock-accurate countdown (stays accurate even when the tab is backgrounded).
- Shows circadian alignment score per time slot, pause/extend/shorten controls, and a completion stamp when finished.
- Live 24-hour **Celestial Hero** sky bar overhead with sun, moon, and stars synced to real time — scrub horizontally to preview lighting and energy levels at any hour.

### 2. Real-Time Synthesized Sound Mixer
- Generates sound procedurally with the **Web Audio API** — no audio file loops, no ads, works completely offline.
- Four channels: **Rain on Glass**, **Focus Waves** (binaural Theta 6 Hz, Alpha 10 Hz, Beta 14 Hz), **Cafe Ambience**, and **Vinyl Crackle**.
- Four mechanical rotary knobs with click detents and drag inertia, plus a **2D Acoustic XY Pad** to blend all four channels simultaneously.
- Three-mode OLED oscilloscope: **Waveform**, **Spectrum**, and **XY Lissajous**. Includes four quick presets: Night Rain, Deep Focus, Morning Cafe, and Studio.

### 3. Thought Catcher & Spatial Scratchpad
- When a stray thought pops up, hit `Ctrl+K`, capture it instantly, and return to your locked task. Promote captured items onto the scratchpad whenever you are ready.
- Spatial scratchpad with note cards, checklists, and mind-map nodes. Cards drag with smooth inertia and magnetic alignment guides. Wire, relabel, and disconnect Bezier cables between cards, and click **Auto-Arrange** to lay out the graph cleanly.
- Export and import `.json` backups anytime.

### 4. Command Palette & Guided Tour
- Accent-insensitive Vietnamese/English command palette (`/` or `Ctrl+J`) with an integrated keyboard shortcuts reference.
- Interactive 4-step first-run guided tour (re-open anytime with `?`).

### 5. Floating Mini Controller
Uses the **Document Picture-in-Picture API** to pin a compact controller above all other desktop apps. Falls back gracefully to an in-page floating HUD on browsers without Document PiP support.

### 6. Daily Energy Receipt
Generates a crisp end-of-day summary receipt showing total deep-work time, circadian alignment, distractions caught, a 24-hour energy histogram, session log, and personal reflection note. Export as a **1080 px PNG** or print directly (`Ctrl+P`).

![Daily Energy Receipt](docs/receipt.png)

### 7. Three Lighting Themes
**Solar Auto** (tracks real daylight), **Daylight Desk**, and **Studio Dark**.

![Command Palette](docs/command-palette.png)

## Keyboard Shortcuts

| Key | Action |
| --- | --- |
| `Ctrl+K` | Open Thought Catcher |
| `/` or `Ctrl+J` | Open Command Palette |
| `?` | Toggle interactive guided tour |
| `Alt+L` | Lock or pause the selected session |
| `Alt+S` | Toggle synthesized audio engine |
| `Alt+R` | Open Daily Energy Receipt |
| `Esc` | Close active dialog |

## Getting Started

Requires Node.js 20 or newer.

```bash
npm install
npm run dev        # Open http://127.0.0.1:5173
npm run build      # Type-check TypeScript and bundle into dist/
npm run preview    # Preview the production build
```

## Testing

```bash
npm run lint       # oxlint
npm test           # Vitest unit & integration tests
npm run test:e2e   # Playwright driving real Google Chrome
```

The E2E suite requires Google Chrome and a running dev server at `http://127.0.0.1:5173`. It verifies arc dragging, Focus Lock immutability, sequential keystroke typing inside modals, real Document Picture-in-Picture, PNG receipt exports, and zero horizontal overflow at `1440`, `1024`, `768`, and `320 px`.

## Project Structure

```text
src/
  App.tsx                    Root state, wall-clock timer, global shortcuts
  components/
    CelestialHero/           24h sky scrubber
    CircadianArc/            Heliodon dial & Focus Lock
    SoundSynth/              Rotary knobs, oscilloscope, 2D XY pad
    ThoughtCatcher/          Quick distraction capture modal & tray
    SpatialScratchpad/       Draggable cards & Bezier cable graph
    CommandPalette/          Quick command search & shortcuts modal
    GuidedTour/              4-step interactive onboarding
    CompletionSeal/          Session completion seal feedback
    FloatingMiniController/  Document PiP & in-page HUD
    EnergyReceipt/           Receipt preview modal
    HeaderChassis/           Top hardware bar
  lib/
    audioEngine.ts           Procedural Web Audio synthesis
    circadian.ts             Arc geometry & alignment scoring
    receiptRenderer.ts       1080 px HTML5 Canvas receipt exporter
    storage.ts               Local storage validation & hydration
    haptics.ts               Tactile sound ticks & vibration
  __tests__/                 Vitest test suite
tests/e2e.mjs                Real Chrome Playwright E2E suite
```

Built with React 19, TypeScript, Vite, Vitest, Playwright, and `lucide-react`.

## Data & Privacy

All data is stored locally in browser `localStorage`. SOLSTICE sends nothing to any server and includes no tracking or analytics. Clearing site data removes your workspace, so use **Backup** in the scratchpad to keep a `.json` copy. **Reset Demo Desk** uses two-step confirmation with **Undo**.

## Accessibility

- Fully keyboard operable with proper modal focus trapping and restoration.
- Respects `prefers-reduced-motion` (disables heavy animations and vibration).
- Passed automated `axe-core` checks across both Daylight and Studio themes and open modals with zero violations.
- Not yet tested with real screen readers (NVDA, VoiceOver).

## Known Limitations

- Document Picture-in-Picture is only supported on Chromium-based browsers; others fall back to an in-page floating HUD.
- Synthesized audio has been verified programmatically via live `AnalyserNode` telemetry, not yet auditioned on physical speakers.
- At very narrow viewports (`320 px`), the spatial scratchpad scrolls horizontally inside its viewport frame.
- First load while completely offline without cached Google Fonts falls back to system fonts instead of IBM Plex.
