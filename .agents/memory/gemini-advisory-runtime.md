---
name: Gemini advisory runtime
description: Model availability and quota behavior for AgriSmart's advisory generation.
---

The original `gemini-2.5-flash` model is unavailable to this project's new Gemini users. Current fallback models can also return quota exhaustion, so advisory creation must preserve the field note even when AI generation cannot complete.

**Why:** A valid Gemini key produced model-not-found for the original model and quota errors for newer models; treating either as a generic save failure made farmers lose their submitted observation.

**How to apply:** Prefer the supported model chain, parse fenced or plain JSON, and use a clearly labeled temporary observation plan when quota is exhausted. AI-generated guidance still requires available Gemini quota.