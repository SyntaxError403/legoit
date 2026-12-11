# BrickForge Studio (legoit)

Prompt → animated, brick-by-brick toy-brick diorama in the browser.

- **Claude** designs a structured build schema (scene, baseplates, structures, minifigs)
- **Nano Banana** paints a concept blueprint (fed to Claude) and a panoramic backdrop
- **Procedural generators** turn structures into bricks in build order
- **three.js / R3F** instanced renderer with drop-in animation, shadows, AO, bloom
- **POV mode**: walk around the build in first person
- **Supabase** stores every generated build

```bash
cp .env.example .env   # fill keys
npm install
npm run dev            # web http://127.0.0.1:5199, api :8787
```
