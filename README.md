<img src="docs/assets/ell-banner.svg" alt="English Language Lab — Listen closely. Speak clearly." width="100%">

# English Language Lab

**[Open the interactive laboratory →](https://theaibreakfastclub.github.io/english-language-lab-public/?v=rc23)**


**A browser-based learning laboratory for English pronunciation, listening and formative certification preparation.**

![Release candidate](https://img.shields.io/badge/release-RC2.3-51424f) ![General English](https://img.shields.io/badge/General%20English-A2%E2%80%93C1-786029) ![Local first](https://img.shields.io/badge/audio-local%20first-53723d) ![Status](https://img.shields.io/badge/status-controlled%20evaluation-c28b40)

[**Launch the lab**](https://theaibreakfastclub.github.io/english-language-lab-public/) · [Learning design](#learning-design) · [Release status](#release-status) · [Run locally](#run-locally)


> **Experimental release candidate.** For formative practice and controlled evaluation, not an official language assessment, secure exam or validated proficiency test. RC2.3 is intended for a small voluntary pilot. Browser and device validation remains in progress.

## Why English Language Lab?

Understanding spoken English is not simply a matter of vocabulary. Learners need to recognise sound contrasts, word boundaries, stress, connected speech and meaning in context. ELL brings these skills into a single interactive workspace where students can listen, respond, record themselves and reflect on their progress. The aim is intelligibility and autonomy, not conformity to a native accent.

Designed for general English in higher education, the lab offers practice activities intended for A2–C1 working bands, with routes connected to TOEIC, TOEFL iBT, Cambridge English and CLES. The activity levels are design intentions pending human validation.

## Inside the laboratory

| Workspace | What learners can do |
| :--- | :--- |
| Learning path | Complete diagnostic activities and receive recommendations for further practice. |
| Phonetics | Explore dental fricatives, voicing, vowel contrasts and lexical stress using schematic guides. |
| Audio workspace | Listen to references, record a take, adjust playback speed, and compare recordings. |
| Listening | Practise gist, detail, inference, segmentation, weak forms, dictation and note-taking. |
| Shadowing | Listen, repeat, record and compare, with segment loops and progressive transcript assistance. |
| Connected Voice Studio (optional) | Copy a level-specific speaking scenario into Gemini Live (mobile app) or ChatGPT Voice (where available). No ELL API key. |
| Certification practice | Work through original mini-sessions, timed practice, structured responses and explanations. |
| Local progress | Review observed results, assistance, transfer, retention and recommended working bands. |
| Teacher Studio | Author, validate, preview and exchange versioned CasePacks with reference audio. |

<div align="center">
<img src="apps/j3-demonstrator/lab-diagrams.svg" alt="Four schematic phonetic teaching illustrations: dental airflow, voicing, vowel quality and lexical stress" width="640">

<sub>Illustrations included in the release. Schematic teaching aids; human phonetic review pending.</sub>
</div>

## Learning design

**Perception → response → explanation → production → self-review → transfer → delayed practice.**

ELL combines deterministic correction for objective tasks with manual review of oral production. The learning engine separates independent and assisted attempts, tracks evidence locally and recommends a working band based on transparent pedagogical rules. Not every activity uses every stage.

The RC1 catalogue contains 95 documented synthetic WAV references, 10 guided activities, 16 listening activities, 32 learning-path activities and 24 tasks across 10 certification mini-sessions. These are counts of the supplied catalogue, not a measure of proficiency coverage or validation.

## Certification preparation

| Family | Practice profiles |
| :--- | :--- |
| TOEIC | Listening and Reading profile (listening-focused practice), Speaking |
| TOEFL iBT | January 2026 format-oriented listening and speaking practice |
| Cambridge English | A2 Key, B1 Preliminary, B2 First, C1 Advanced |
| CLES | B1, B2, C1 task-oriented practice |

Activities are original practice materials, not official examination questions. Coverage is partial; interaction and some speaking tasks require manual or human review. ELL is not affiliated with or endorsed by the examination providers.

> This profile is indicative and intended for formative learning purposes only. It does not constitute an official assessment, certification or guarantee of examination performance.

The recommended working band is a curriculum recommendation, not a calibrated CEFR proficiency estimate. ELL does not predict official scores, award a certification or automatically grade pronunciation.

## Technical design

The standalone application is the public-facing distribution of a modular TypeScript/ES-module architecture. It requires no mandatory account, paid API, inference server or runtime npm dependencies.

```text
index.html                 Standalone entry point
apps/j3-demonstrator/       Learner interface and Teacher Studio
packages/                  Compiled reusable learning and audio modules
content/                   Versioned activities and reference media
docs/                      Public-facing release documentation
production-manifest.json   Original RC1 runtime inventory
SHA256SUMS                  Original RC1 file integrity manifest
```

The development repository and separate Integration SDK include additional research components and integration contracts. They are not distributed here. The standalone release excludes research-only acoustic and phoneme models; it cannot provide automated pronunciation judgments.

## Privacy and responsible use

- Microphone access requires permission and a secure browser context (HTTPS or localhost).
- ELL audio capture and practice processing are local by design. The optional Connected Voice Studio opens an external service chosen by the learner; that service handles its own conversation and audio under its privacy terms. ELL neither sends the conversation nor imports its results.
- Progress is stored locally in the browser. Raw learner recordings, response text and reflections are excluded from saved progress. Optional teacher draft recovery stores text and metadata; audio must be reattached.
- CasePack exports contain answers and reference audio. They are not secure examination materials. Only import and share media for which you have the necessary rights.
- Browser storage can be unavailable or cleared. Export important teaching materials and do not use the prototype for high-stakes assessment.

## Release status

| Component | RC1 scope |
| :--- | :--- |
| Learner application | Controlled formative evaluation |
| Teacher Studio | Local authoring pilot |
| Integration SDK (separate distribution) | Controlled integration evaluation |
| Automated pronunciation assessment | Research only; disabled in the standalone app |
| Calibrated proficiency assessment | Not validated; insufficient evidence |

The J9 release report records 63 cumulative Node tests, 10 symbolic alignment scenarios, and Chromium checks of static subpath deployment, storage, keyboard navigation and integration. Physical mobile devices, Firefox/WebKit, screen readers, live Moodle and independent human language validation remain outstanding. No claim of WCAG conformance is made.

All built-in fixed reference voices are synthetic and pending human review. They remain unchanged for controlled listening activities; external conversational speech is an optional alternative for open speaking practice. They do not establish accent diversity or authentic connected speech. See [release notes](docs/RELEASE_NOTES.md) and [evaluation guide](docs/EVALUATION.md).

## Run locally

Download or clone this repository. No build is needed for this distribution.

```sh
python -m http.server 8000 --bind 127.0.0.1
```

Open [http://localhost:8000](http://localhost:8000). Run the command from the folder containing `index.html`. Keep the relative file layout intact. On GitHub Pages, the project uses the root entry point and HTTPS.

## Feedback and provenance

Feedback on usability, linguistic content and device compatibility is welcome. Please do not include private recordings, personal information or student data in public issues. See [evaluation guide](docs/EVALUATION.md) for a reproducible testing checklist.

Built within **The AI Breakfast Club** research and development portfolio, at the intersection of applied linguistics, educational technology and browser-based speech tools.

The original project has not yet been assigned a public open-source license. Public access to this test distribution does not grant additional reuse rights. Third-party notices and reference-audio provenance remain in the relevant `content/*/reference/` directories. See [provenance](docs/PROVENANCE.md).


## RC2.3 pilot workspace

The public distribution retains the RC1 learning engines with a new modular interface, original ELL logo, projected 3D signal illustration, optional animation, independent module startup and non-blocking evidence storage. Use the root entry point for the current interface. The 3D illustration is procedural, not measured speech. The original source tests apply to the underlying RC1 engines; the new browser interface still requires smoke testing on real devices.

[Voluntary pilot checklist](docs/PILOT_CHECKLIST.md). This is a formative practice resource, never an official certification or an empirically calibrated language proficiency assessment.
