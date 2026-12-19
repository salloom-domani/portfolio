# Lab Studio

An interactive portfolio and a private, single-owner room editor. The lab includes 32 individually editable vector assets and an optional illustrated floor. The editor preview and visitor page share one renderer.

![The default lab with Jev on the charging pad](docs/lab.png)

## Start locally

Use Node.js 24 LTS (minimum 22.23.4) and npm. From the project root:

```sh
npm ci
npm run setup  # first time only; skip if you already have .data/admin.json
npm start
```

`npm start` builds the Astro pages, shared TypeScript engine and private React bundle, then runs the Node server. If you have already built with `npm run build`, use `node server.js` to start without rebuilding. Use the Node entry point, not `astro dev`, to keep the owner checks and room APIs in front of the pages.

Save the password printed by `setup` **before** closing the terminal. It is generated locally and only a salted scrypt hash is stored. There is no default password or web registration. If setup has not run, sign-in is disabled. To rotate a lost password, run `npm run setup -- --reset` and restart the server. Restarting also expires all sessions.

- [Public lab](http://localhost:3000/) — published version only. Click a station or press `/` or Ctrl/⌘ K. The guide matches configured phrases, not an external AI service.
- [Owner studio](http://localhost:3000/admin) — sign in on a desktop browser. Use **Save draft** to persist privately. **Preview** runs the current edits without saving. **Publish** saves the current room and replaces the public version; visitors see it on reload. There is no autosave or version history beyond in-session undo.

## Interacting with Jev

Click Jev or press `/` to open the question palette. Choose **Go home**, **Wave**, **Dance** or **Spin**, or type a command such as `Jev, go home!`. Click the charging dock or landing mat, or use the footer’s **Go home** button, even mid-trip. Jev follows the stairs back to his saved starting position. In Studio, set **When clicked → Send Jev home** on any object to give it the same behavior.

The stock robot turns in eight directions, banks in flight and reacts to each station. Preview uses the same animations. Reduced motion skips travel and gestures. Personal drawings keep their artwork and use whole-body motion instead of the stock joints.

![Jev’s eight flight directions and gestures](docs/jev.png)

## Editing

![The editor with Jev selected](docs/studio.png)

Studio shows the raised wall, overhead rail, pipe extension and side walls around the editable 36 × 19 grid. Press **F** to fit the whole scene. The surround adds no tiles and does not change object positions.

Stock objects use the current artwork until you apply a shape edit. Edited drawings and saved templates keep their own shapes. Add a new copy from **Library** to use an updated stock design without replacing your custom version.

- **Clock:** the `{damascus}` text token displays live 24-hour time in `Asia/Damascus`, including after converting to editable shapes. The colon blinks once per second unless reduced motion is enabled. Replace it with plain text for a fixed sign.
- **Layers:** the stack shows front to back. Furniture and decorations sort by their bottom edge, and Jev sorts by his feet as he walks. Floor pieces and coverings stay underneath. Use **Design → Y sorting → Depth offset** to adjust the sorting point without moving a layer or changing its footprint. Drag rows at equal depth to break ties. The eye hides a layer from the published scene; the lock prevents accidental edits. The wall starts locked. Hiding Jev disables guided walks without deleting his setup.
- **Library:** click or drag an object into the room. Add text, rectangles, ellipses, or import PNG/JPEG/WebP files. The browser converts images to WebP up to 1024 px on the longest edge. Limits: 150 layers, 900,000 characters per encoded image, 6 MiB per save.
- **Design:** set the column and row, artwork dimensions, opacity, rotation, mirror, colors and lettering. Drag any corner to resize; hold Shift to preserve proportions. Use **Edit shapes** to open the individual parts of a vector object.
- **Actions:** configure labels, replies, suggested questions, keywords, HTTPS or email links, and linked actions. For example, the whiteboard triggers the lab bench. To set up contact details, select **Shutter → Actions**, enter your message and `mailto:` URL. Treat all published content as public; never store secrets in layers.
- **Motion:** choose an effect, timing and trigger (always, hover/focus or click). The visitor respects reduced-motion preferences.
- **Room settings:** change the portfolio title, theme, accent, floor, grid, welcome text, intro and movement speed.

### Multiple selections

Shift-click objects on the canvas or in the layer list to add or remove them. Drag from empty space to select everything the rectangle touches. Hold Shift to extend the selection. Locked and hidden layers are skipped. Drag any selected object to move the set. Room objects move by the same tile distance; a collision cancels the entire move. Duplicating finds a nearby spot that fits the whole selection and keeps links between the copies. Cutting or deleting never removes Jev.

Use the inspector to align edges or centers, distribute three or more items with **Space X / Space Y**, change opacity, lock or hide. In the object creator, drag a corner to scale the selection, use the round handle to rotate it, or change fills and strokes together.

### Grid and floor reservations

The lab has 36 × 19 squares, each 40 px. Dragging snaps the base of furniture to these squares without stretching the art. The **Grid** button only changes the editor overlay. **Room settings → Show grid to visitors** controls the floor grid in preview and the public lab. The artwork keeps its original proportions. The floor and built-in wall extend to the edges of wide screens. The title and room name sit on the wall under the top rail. Swipe horizontally on portrait screens to explore the full room. **Blocks** reveals occupied squares. **Floor** fades the furniture and lets you select a rug or cable underneath it.

- **Show lab platforms** in Room settings turns the illustrated decks and side rails on or off separately from the grid. **Edit floor shapes** opens the platform artwork in the object creator. Platforms don't reserve furniture squares, but Jev changes levels only via stairs. Keep the narrow outer tread and its approach clear. In the floor editor, the named **surface · Path** and **stairs top · Rectangle** parts determine the walkable decks and entrances. Hide the platforms to return to a flat floor. Turning it off keeps your edits in the draft; **Reset platform artwork** restores the original illustration.
- Furniture, floor pieces, and floor coverings have separate reservations. A chair can sit on a rug, but two chairs cannot share reserved squares. Decorations don't reserve space. Click a library item to use the nearest open spot, or drag to a specific spot. A red footprint means the drop will be rejected.
- **Blocks wide / deep** describe the physical base, not the sprite. A tall bookcase can be just one tile deep. Zero means automatic. Click squares in the miniature to release or reclaim individual tiles. This fixes the dimensions; changing the block counts resets the pattern. The footprint stays aligned to the room axes.
- The **Service pipe** is a separate solid layer. Its foot reserves one square; its shaft extends up the wall without taking extra floor space. The bookshelf reserves an L-shaped footprint under its shelving and side support.
- Hidden objects release their squares. **Blocks guide movement** controls whether Jev also avoids those squares. Jev's starting position is his home. He walks to the closest reachable point.
- Older rooms with the original 160px wall get taller panels, a grounded bookshelf, a live clock, and a separate service pipe if its square is free. Matching copies of the original Succulent get the new pots, with the corner planter lifted onto the wood. The saved template remains in My objects. Legacy overlaps on the same plane are treated as decorations. Changes are persisted only on save or publish.

### Object creator

![Editing multiple shapes from a pasted SVG](docs/creator.png)

Click **Create object** for a blank canvas, or **Edit shapes** on an unlocked vector layer. Add rectangles, ellipses, lines, polygons, Bézier paths and text. Drag the corners to resize, the round handle to rotate and the colored points to reshape polygons or curves. Use the shape inspector for precise values, fill, stroke, opacity, lettering and alignment. The shape editor has its own snap interval and undo history. Imported photos remain single raster images.

**Paste SVG:** copy SVG markup, focus the canvas and press Ctrl/⌘ V, or click **Paste SVG** to enter markup or choose a `.svg` file. Imported shapes are selected together but remain individually editable. Supports vector primitives, paths, simple text, solid colors, and translated, scaled or rotated groups. Convert gradients, clipping masks, filters and external references to plain shapes first. Limits: 500 KB per import, 400 shapes per drawing and 4,096 characters per path. The editor stores only validated primitives, not the incoming markup.

Choose **Place object** or **Apply changes**, then **Save draft**. With **Save a copy to My objects** checked, the design is also available in **Library → My objects**. Templates are private, and editing one does not change existing copies. Each placed copy can have its own interactions and motion.

| Shortcut | Action |
| --- | --- |
| V / H | Select / Pan tool in either editor |
| Space + drag / middle-mouse drag | Temporarily pan from anywhere, including over selected objects |
| Wheel / F | Zoom at pointer / fit and center the room or artboard |
| G / B | Toggle room grid / show reserved blocks |
| Arrows / Shift + arrows | Move 1 / 5 room tiles, or 1 / 10 px in the object creator |
| Shift-click / drag from empty space | Toggle selection / box-select |
| Ctrl/⌘ A / Esc | Select all visible, unlocked items / clear selection |
| Ctrl/⌘ C / X / V | Copy / cut / paste within this tab, or paste SVG in the creator |
| Ctrl/⌘ D / Delete | Duplicate / delete |
| [ / ] | Send shapes backward / bring forward |
| Ctrl/⌘ Z / Ctrl/⌘ Shift Z | Undo / redo |
| Ctrl/⌘ S | Save draft, or apply the open shape edit |

## Deploy to Cloudflare Workers

Use **Workers**, not a static Pages upload. The project pins `cf` and `@astrojs/cloudflare` v15. Use the npm scripts or `npx cf` from the project root, not a global CLI. The Worker renders Astro pages and protects Studio. The `Lab` SQLite Durable Object in `cloudflare.config.ts` holds the draft, published room, revision, eight-hour sessions and login rate limits. The Worker calls its own class through `ctx.exports.Lab`, so no D1 database, R2 bucket, separate KV namespace or cross-Worker binding is needed. The static assets directory contains only the visitor engine, public styles, fonts and artwork. The React bundle and Studio styles stay inside the Worker.

### Check locally

Use Node.js 24 and run `npm ci` on a fresh checkout. The following commands do not deploy:

```sh
npm test                   # original Node server and engine tests
npm run test:cloudflare    # local workerd, temporary credentials and SQLite data
npm run deploy:check       # build and validate with cf deploy --prebuilt --dry-run
npm run preview:cloudflare # local Worker at http://localhost:8787
```

The preview uses `.cloudflare/state/`, separate from Node's `.data/`, the previous `.wrangler/` preview and production. Login is disabled unless `LAB_ADMIN` is configured. If Astro starts in the background, stop it with `npx astro preview stop`.

To preview with the existing owner, create an ignored `.dev.vars` once from the project root. This Bash command requires an existing `.data/admin.json` and refuses to overwrite `.dev.vars`:

```sh
(umask 077; set -C; test -s .data/admin.json && printf "LAB_ADMIN='%s'\n" "$(<.data/admin.json)" > .dev.vars)
```

### First deployment

1. If `.data/admin.json` exists, **skip setup**. Only on a new installation, run `npm run setup` and save the generated password. Create `.dev.vars` as shown above. The file should contain **only** `LAB_ADMIN`, not your password, API tokens, room data or other variables. `--secrets-file` uploads every key in the file. If you already have other local variables, use a separate ignored `.secrets` file containing only the `LAB_ADMIN` line instead.
2. Sign in to the intended Cloudflare account. `cf` uses its own authentication, even if you've used Wrangler before. The first deployment supplies the owner verifier as an encrypted secret alongside the Worker:

   ```sh
   npx cf auth login
   npm run deploy:check -- --secrets-file .dev.vars  # dry run, no upload
   npm run deploy -- --secrets-file .dev.vars
   ```

   Never put the verifier in `cloudflare.config.ts`, a build variable, a commit or the public asset directory. The default lab is public until you import or publish your room.
3. Open the printed HTTPS URL at `/admin` and sign in. **Before saving or publishing**, open **Room settings → Import room.json**, choose your local `.data/room.json` (not `admin.json`) and confirm. The saved published snapshot goes live immediately; the separate draft and templates stay private. The import is atomic and only available at revision zero. Skip this step if you want to start with the stock lab.
4. Check `/` in a signed-out window. Later, run `npm run deploy` for code changes. Room edits are made in the hosted Studio and persist across deployments; local edits do not automatically sync. Keep independent backups of the original files.

### Existing Workers and Git deployments

If you previously deployed with Wrangler, keep the same account, Worker name (`jev-lab-studio`), class (`Lab`), SQLite storage and object name (`portfolio`). Run `npx cf auth login` and `npm run deploy`. Do not re-import an existing room or replace an existing `LAB_ADMIN` secret. To intentionally rotate the secret after changing the local password, refresh your local `.dev.vars` and run `npx cf workers secrets update LAB_ADMIN --worker jev-lab-studio --type secret_text < .data/admin.json`. Changing it invalidates existing Studio sessions.

For **Workers Builds** connected to Git, use `npm run build:cloudflare` as the build command and `npx cf deploy --prebuilt` as the deploy command. Configure `LAB_ADMIN` as a Worker secret. The Cloudflare build generates `.cloudflare/output/v1/` and checks the public asset allowlist. Use `--prebuilt` to deploy that exact output; the default `npm run build` targets Node, not Cloudflare. Do not upload `dist/` as a static site.

For a custom domain, use Workers → Settings → Domains & Routes. POSTs must match the request origin by default. To pin one HTTPS origin, add `ORIGIN: bindings.text('https://your-domain.example')` alongside `LAB_ADMIN` in `worker.env` in `cloudflare.config.ts` and redeploy. Do not cache `/admin*` or `/api/*` with custom cache rules.

## Self-hosting with Node

Run **one Node process** with a persistent writable data directory. Static hosting alone cannot protect the editor or save rooms. The default bind address is `127.0.0.1:3000`. To deploy, put it behind an HTTPS reverse proxy forwarding all paths, including `/admin` and `/api`, and provide the exact public origin. Do not serve the project directory or `.data` directly.

```sh
export DATA_DIR=/path/to/private/persistent/lab-data
export ORIGIN=https://your-domain.example
npm run setup  # once per data directory, in a private terminal
npm start
```

`HOST` and `PORT` override the listen address. Use the same `DATA_DIR` for setup, reset and the server. Back up `room.json` (draft and published room) and protect `admin.json`. The server writes a temporary file before renaming it and rejects stale revisions from other tabs. Sessions last eight hours, are held in memory and use HttpOnly, SameSite=Strict cookies (also Secure with HTTPS `ORIGIN`). Sign-in attempts are limited per connecting address; clients behind a reverse proxy share this limit. If a session expires during editing, sign in in another tab, then save in the original tab.

## Code and tests

- `public/art.svg`, `catalog.ts`, `themes.ts`: vector assets, default dimensions and palettes adapted from the supplied design. Inter and JetBrains Mono are local; see `public/fonts/LICENSES.txt`.
- `public/*.ts`: framework-independent scene types, validation, grid placement, collision rules, vector drawing, rendering, animation and navigation. The server serves compiled modules from `dist/engine/`. Preview and the public lab share the same visitor code. Visitors do not load React.
- `src/pages/` and `src/components/`: Astro server-rendered public page, sign-in form and authenticated studio shell. The public HTML includes the published station text without JavaScript. Publishing updates both the HTML and the interactive lab without a rebuild.
- `src/studio/`: private React + TypeScript application. `Editor.tsx` composes the toolbar, layers, library, canvas, inspector and preview. `document.ts` handles room commands and `store.ts` uses Zustand and Immer for undo, redo, revisions and save state. `shapes/` edits a detached copy with independent history until Apply. Both canvases use `viewport.tsx` and `selection.ts`.
- `vite.studio.config.ts` builds a separate `dist/studio/editor.js`. That bundle and the two stylesheets in `admin/` require a signed-in owner. No editor source modules are served directly.
- `server/application.js` and `server/assets.js`: shared authentication, publication filtering, API routes and public file allowlist. `server.js` uses Node filesystem storage; `cloudflare/worker.js` and `cloudflare/storage.js` use a Durable Object. Keep `src/`, `admin/` and `dist/` private; never mount them as static directories.
- `npm run check` type-checks TypeScript. `npm test` builds, type-checks and runs Node's tests against temporary storage, not your working room.
