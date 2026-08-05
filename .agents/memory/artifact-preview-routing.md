---
name: Artifact preview routing
description: Health checks for the shared router when an API artifact is mounted under a path.
---

API artifacts mounted at `/api` must answer both `/api` and deeper health paths such as `/api/healthz`.

**Why:** The shared artifact router probes the service base path during startup; exposing only a deeper health endpoint can make preview or publishing report the service as unavailable even when the application is otherwise healthy.

**How to apply:** Keep a lightweight JSON 200 response on the artifact's configured base path whenever its service is runnable and path-mounted.