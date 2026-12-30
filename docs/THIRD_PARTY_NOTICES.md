# Third-Party Notices

Doodle Desk incorporates open-source skills, presets, shaders, and runtime libraries under their respective permissive licenses:

| Resource | Upstream Repository | License | Usage in Doodle Desk |
| --- | --- | --- | --- |
| HyperFrames skills & motion blocks | [heygen-com/hyperframes](https://github.com/heygen-com/hyperframes) | Apache-2.0 | Imported `SKILL.md` playbooks (`hyperframes`, `reverse-any-video`, `style-sampling`, `slideshow`, `media-use`, `remotion-to-hyperframes`, `motion-doctrine`, `captions-overlay`, `changelog-video`, `cut-the-curve`, `oversized-cursor`, `seam-craft`, and motion blocks) in `apps/desktop/agent-skills/`. |
| HyperFrames community skills | [heygen-com/hyperframes-community-skills](https://github.com/heygen-com/hyperframes-community-skills) | Apache-2.0 | Imported `SKILL.md` playbooks (`camera-3d-captions`, `vox-explainer`, `day-in-my-life`, `duo`, `p5-paint-animation`, `prod-by-claude`, `session-story`) in `apps/desktop/agent-skills/`. |
| Motion Design Skills | [iart-ai/motion-design-skills](https://github.com/iart-ai/motion-design-skills) | MIT | Imported motion design playbooks (`motion-art-direction`, `animation-principles`, `color-motion`, `logo-animation`, `motion-background`, `beat-sync-editing`, `shot-composition`) in `apps/desktop/agent-skills/`. |
| FFmpeg Skill & platform presets | [kajisho5/ffmpeg-skill](https://github.com/kajisho5/ffmpeg-skill) | MIT | Imported `ffmpeg-skill` playbook and social/delivery platform presets (`reels`, `shorts`, `tiktok`, `youtube`, `youtube-shorts`, `linkedin`, `facebook`, `x`, `podcast`, `audiogram`) in `apps/desktop/presets/platforms/`. |
| GL Transitions | [gl-transitions/gl-transitions](https://github.com/gl-transitions/gl-transitions) | MIT | Imported `gl-transitions` skill and 14 GLSL transition shaders in `apps/desktop/presets/transitions/` wrapped by the deterministic WebGL runtime helper. |
| PyCaps CSS caption presets | [francozanardi/pycaps](https://github.com/francozanardi/pycaps) | MIT | Imported 11 word-level CSS caption styles in `apps/desktop/presets/captions/` adapted into offline `lib/captions.css`. |
| Rough.js | [rough-stuff/rough](https://github.com/rough-stuff/rough) | MIT | Bundled locally (`roughjs`) for deterministic seeded hand-drawn callouts in compositions. |
| Lottie Web | [airbnb/lottie-web](https://github.com/airbnb/lottie-web) | MIT | Bundled locally (`lottie-web`) for deterministic frame-seeked vector animations. |
| IMG.LY Background Removal | [imgly/background-removal-js](https://github.com/imgly/background-removal-js) | AGPL-3.0 | Bundled locally (`@imgly/background-removal`) for in-renderer WebGPU/WASM product cutouts. |
| Kokoro JS | [hexgrad/kokoro](https://github.com/hexgrad/kokoro) / `kokoro-js` | Apache-2.0 | Bundled locally (`kokoro-js`) for offline on-demand ONNX voiceover synthesis. |
| Transformers.js | [huggingface/transformers.js](https://github.com/huggingface/transformers.js) | Apache-2.0 | Runs local speech recognition and subtitle translation through the ONNX runtime bundled with `kokoro-js`. |
| ONNX Runtime | [microsoft/onnxruntime](https://github.com/microsoft/onnxruntime) | MIT | Native inference runtime used by the bundled Transformers.js stack. |
| Whisper models | [openai/whisper](https://github.com/openai/whisper) | MIT | Quantized ONNX `Xenova/whisper-base` downloaded on first transcription use. |
| Opus-MT models | [Helsinki-NLP/Opus-MT](https://github.com/Helsinki-NLP/Opus-MT) | CC-BY-4.0 | Quantized ONNX translation models downloaded on first use. |
| yt-dlp | [yt-dlp/yt-dlp](https://github.com/yt-dlp/yt-dlp) | Unlicense | Bundled in Windows builds (and fetched automatically in development) to download videos from supported sites. |
| Chrome Headless Shell | [Chrome for Testing](https://github.com/GoogleChromeLabs/chrome-for-testing) | BSD-3-Clause and third-party licenses | Bundled headless renderer used by HyperFrames for exports. |
