<p align="center">
  <a href="https://github.com/city-of-san-francisco/license"><img height="20" src="https://img.shields.io/badge/license-SF-blue.svg" alt="The San Francisco License" /></a>
</p>

# Vim3D San Francisco Starter

Build San Francisco scenes with [Vim3D](https://github.com/pyramation/vim3d) and live public data. This repository holds scene recipes, reusable geometry and agent skills, not downloaded city datasets.

<table>
  <tr>
    <td align="center" width="33%">
      <a href="https://raw.githubusercontent.com/city-of-san-francisco/assets/main/renders/sf-skyline-sunset.jpg"><img src="https://raw.githubusercontent.com/city-of-san-francisco/assets/main/renders/sf-skyline-sunset.jpg" alt="Downtown San Francisco skyline at sunset" width="280" /></a><br />
      <sub>Downtown Skyline</sub>
    </td>
    <td align="center" width="33%">
      <a href="https://raw.githubusercontent.com/city-of-san-francisco/assets/main/renders/bay-bridge-sunset.jpg"><img src="https://raw.githubusercontent.com/city-of-san-francisco/assets/main/renders/bay-bridge-sunset.jpg" alt="Bay Bridge sunset view toward downtown San Francisco" width="280" /></a><br />
      <sub>Bay Bridge Sunset</sub>
    </td>
    <td align="center" width="33%">
      <a href="https://raw.githubusercontent.com/city-of-san-francisco/assets/main/renders/ferry-building.jpg"><img src="https://raw.githubusercontent.com/city-of-san-francisco/assets/main/renders/ferry-building.jpg" alt="Ferry Building and Embarcadero" width="280" /></a><br />
      <sub>Ferry Building</sub>
    </td>
  </tr>
  <tr>
    <td align="center" width="33%">
      <a href="https://raw.githubusercontent.com/city-of-san-francisco/assets/main/renders/grace-cathedral.jpg"><img src="https://raw.githubusercontent.com/city-of-san-francisco/assets/main/renders/grace-cathedral.jpg" alt="Grace Cathedral on Nob Hill" width="280" /></a><br />
      <sub>Grace Cathedral</sub>
    </td>
    <td align="center" width="33%">
      <a href="https://raw.githubusercontent.com/city-of-san-francisco/assets/main/renders/coit-tower.jpg"><img src="https://raw.githubusercontent.com/city-of-san-francisco/assets/main/renders/coit-tower.jpg" alt="Coit Tower on Telegraph Hill" width="280" /></a><br />
      <sub>Coit Tower</sub>
    </td>
    <td align="center" width="33%">
      <a href="https://raw.githubusercontent.com/city-of-san-francisco/assets/main/renders/golden-gate-park.jpg"><img src="https://raw.githubusercontent.com/city-of-san-francisco/assets/main/renders/golden-gate-park.jpg" alt="Golden Gate Park aerial view" width="280" /></a><br />
      <sub>Golden Gate Park</sub>
    </td>
  </tr>
</table>

## Getting started

Use Node.js 22 and pnpm (see `packageManager` in `package.json`).

```sh
git clone https://github.com/city-of-san-francisco/vim3d-sf-starter.git
cd vim3d-sf-starter
pnpm install --frozen-lockfile
pnpm scene --list
pnpm scene alamo-square --flat
pnpm run view dist/alamo-square.vim3d
pnpm scene sf-neighborhoods --flat
pnpm scene twin-peaks
pnpm render dist/twin-peaks.vim3d --frames 0-0 --out dist/twin-peaks-render
```

Outputs are in `packages/sf-scenes/dist/` (ignored by Git). Use `pnpm run view` for live DataSF layers: `source:tiles` queries bounded cells selected by the camera, so moving the camera changes what is fetched. Building a live scene does not fetch DataSF data. The render command is for static geometry and needs Chrome or Chromium. Copy `dist/materials/` and `dist/tile-builders.mjs` alongside generated scenes if you move them. `--flat` skips elevation, `--offline` skips all network sources and removes live bindings, and `--terraform` applies the illustrative terrain edits declared in recipes like Twin Peaks.

| Scene or group | What it demonstrates |
| --- | --- |
| `alamo-square`, `alamo-square-street`, `alamo-square-hf0` | Footprints, Victorian façades, street trees, parcels, parks, and local cameras |
| `alamo-square-ps2`, `alamo-square-ps2-wide` | Cartoon sunset picnic and wide park views of the Painted Ladies |
| `sf-neighborhoods` | Analysis Neighborhood fills, styled regions, and shared outlines |
| `twin-peaks`, `golden-gate-park` | Terrain and optional edits; park/roads/trees/water/footprints overlays in the park |
| `treasure-island`, `treasure-island-close` | Shoreline-masked terrain, streets, buildings, and bridge approaches |
| `civic-center`, `civic-center-regular` | City Hall, Civic Center Plaza, Fulton Mall and UN Plaza in high detail, with a regular tier of surrounding blocks, sidewalks, Market/Polk green bike lanes, street trees and Path of Gold lamps |
| `ferry-building`, `telegraph-hill` | Ferry Building and Coit Tower with live building footprints |
| `embarcadero`, `market-street` | Embarcadero and Harry Bridges Plazas with palm trees, plus the Market Street corridor from the waterfront to Castro |
| `frontier-tower` | An eight-second, driver-height approach up Sixth Street to a conceptual sunshine mural on Frontier Tower |
| `frontier-tower-helicopter`, `frontier-tower-street-hero`, `frontier-tower-rooftop-rise` | A helicopter orbit over Sixth and Market, a low street-level glide, and a rise above the tower roof |
| `caltrain-pennsylvania` | Caltrain tracks, I-280 overpass, and the Pennsylvania Railroad Garden |
| `nob-hill-grace-cathedral` | Grace Cathedral and its rose window, Huntington Park, and the Fairmont |
| `potrero-hill` | Hill and waterfront terrain, streets, parks, buildings, and the Power Station stack |
| `bayview-hunters-point`, `bayview-hunters-point-baseline`, `bayview-hunters-point-terrain-108`, `bayview-hunters-point-storm-42`, `bayview-hunters-point-slr-66`, `bayview-hunters-point-extreme-144`, `bayview-hunters-point-treatment-plant`, `bayview-hunters-point-seawall`, `bayview-hunters-point-seawall-corridor`, `bayview-hunters-point-shipyard`, `bayview-hunters-point-shipyard-baseline`, `bayview-hunters-point-shipyard-terrain`, `bayview-hunters-point-shipyard-seawall`, `bayview-hunters-point-shipyard-42`, `bayview-hunters-point-shipyard-66`, `bayview-hunters-point-shipyard-144`, `bayview-hunters-point-shipyard-waterfront`, `bayview-hunters-point-shipyard-waterfront-baseline`, `bayview-hunters-point-shipyard-waterfront-42`, `bayview-hunters-point-shipyard-waterfront-66`, `bayview-hunters-point-shipyard-waterfront-144`, `bayview-hunters-point-shipyard-waterfront-seawall`, `bayview-hunters-point-shipyard-parcel-b`, `bayview-hunters-point-shipyard-parcel-b-baseline`, `bayview-hunters-point-shipyard-parcel-b-42`, `bayview-hunters-point-shipyard-parcel-b-66`, `bayview-hunters-point-shipyard-crane`, `bayview-hunters-point-shipyard-drydock-4`, `bayview-hunters-point-shipyard-building-101`, `bayview-hunters-point-shipyard-building-115`, `bayview-hunters-point-shipyard-wharf` | Example coastal flood & sea-level testing use case covering Bayview Hunters Point and the full Hunters Point Naval Shipyard (the 1947 Regunning gantry crane on the Gun Mole Pier, Drydocks 2–4 at their surveyed sizes with Drydock 4's 40 ft gauge portal-crane tracks and portal cranes, moored ships & tugboats, footprint-accurate Navy Buildings 101, 115, 140, 204, 205, 207, 211, 231, 253 and 281 with Shipyard-derived textures, Parcels A–G outlines & per-parcel flood impact, Southeast Treatment Plant & sewer pump stations), with reusable depth-banded surge/seawall/parcel/shipyard modules, with-buildings and terrain-only views, dry baseline (+0") through 42"/66"/108"/144" gradual flood progression, unbuilt vs built seawall scenarios, low-oblique waterfront hero angles, and close-ups of the crane, Drydock 4, Building 101 and the Wharf District shops (build with `--bake-live` to include the surrounding DataSF footprints in renders) |
| `sutro-tower` | An illustrative lattice tower and antennas on local terrain with live street context |
| `bay-bridge`, `bay-bridge-sunset` | Procedural bridge geometry with daytime and winter sunset views; the sunset view frames the westbound skyline with custom FiDi landmarks (Salesforce Tower, Transamerica Pyramid, 181 Fremont, 555 California, 345 California, One Rincon Hill) |
| `golden-gate-bridge` | Procedural bridge with stepped Art Deco towers, public elevation for the approaches, and a 12-second top-down flyover in the same scene |
| `golden-hour`, `golden-hour-gate`, `golden-hour-headlands`, `golden-hour-bay`, `golden-hour-ocean-beach` | A late-July evening with Karl the Fog: a physically based sky written as an HDR environment, a fog bank shaped by how easily ocean air reaches each point, and views of the bridge towers standing out of the fog, the Gate from Battery Spencer, the bay at six and Ocean Beach at sunset |
| `sf-explore` | The whole city to fly over through Fly for Fog's renderer, with 18 places at their own hours; open with `pnpm run view dist/sf-explore.vim3d --explore` |
| `architecture-terrain`, `city-builder`, `city-builder-architectural` | Synthetic terrain, five attribute-driven window profiles, draped double yellow road paint and a terrain apron |
| `character-lineup`, `character-lineup-closeup`, `character-lineup-rear` | Reusable early-2000s PS2-style low-poly character templates, variations, and showcase lineup |
| `vehicle-lineup`, `vehicle-lineup-closeup`, `vehicle-lineup-rear` | Reusable PS2-era low-poly vehicles (convertible, lowrider, sedan, muscle car, DeLorean DMC-12, taxi, van, motorcycle, high-roof cargo van) and showcase lineup |
| `vehicle-lineup-robotaxis` | Waymo I-Pace, Zoox-style shuttle, and Cruise-style electric hatchback with three faceted sensor rigs |
| `vehicle-lineup-waymo-front`, `vehicle-lineup-waymo-side`, `vehicle-lineup-waymo-rear`, `vehicle-lineup-waymo-top` | I-Pace design views with the cream paint, geometric W decals, and roof lidar |
| `vehicle-lineup-delorean-front`, `vehicle-lineup-delorean-side`, `vehicle-lineup-delorean-rear` | DMC-12 design views with stainless-steel tones, gullwing door seams, turbine wheels, and rear louvers |

### Golden Gate Bridge flyover

Build with public elevation and render the northbound `Deck-Flyover` camera. The default camera remains the oblique overview.

```sh
pnpm scene golden-gate-bridge
pnpm render dist/golden-gate-bridge.vim3d --camera Deck-Flyover --fps 24 --frames 0-288:72 --out dist/golden-gate-flyover
```

### Golden Gate Bridge pixel art

Julia created this separate, stylized render of the same landmark: a top-down journey from San Francisco to Marin through Day, Karl the Fog, Golden Hour, and Night. It generates its own geometry and uses a material-ID pass plus a lit pass to make the pixel-art palettes and effects. The [render skill](.agents/skills/render-goldengate-pixel-art/SKILL.md) documents how to generate all four stills or the 12-second reel locally without fetching geodata.

### Golden hour and Karl the Fog

These scenes light the city with a sky computed for the scene's date and place, and lay Karl the Fog over the terrain:

```sh
pnpm scene golden-hour golden-hour-gate
pnpm render dist/golden-hour-gate.vim3d --frames 0-0 --out dist/golden-hour-gate-render
```

The sky follows sunlight through the atmosphere, scattered by air and haze, with two decks of cloud each lit by the sun at its own height, so they stay red after the ground has gone dark. `pnpm scene` writes it beside the scene as `dist/skies/<scene>.hdr`, and the scene reads it with `world environment hdr`. In the browser renderer it is the background and lights physical materials, which is why the water mirrors it. A district asks for it with `"environment": { "mode": "atmosphere" }` in `sceneLighting`, with optional `intensity`, `cloud` (cover from 0 to 1) and `murk`. When the lighting also sets `haze`, its colour defaults to the horizon at that moment.

Karl comes from a map of how hard it is for ocean air to reach each point of the terrain while keeping to low ground. Air reaches the sea and the Golden Gate most easily, then the western avenues, and downtown last; Twin Peaks is too high for it. The fog covers everything easier to reach than a front that follows the solar hour: it clears from the beach in the early afternoon and is back through the Gate by sunset. A district turns it on with `"karl": {}`. `front` sets it by hand (Ocean Beach is about 0.1, the Golden Gate 0.24, the Marina 0.44 and downtown 0.66), and `late: true` keeps it offshore at sunset, as `golden-hour-ocean-beach` does. The fog is a mesh, so every Vim3D renderer draws it, and its top glows in the colour of the low sun. Buildings stream into these scenes in `pnpm run view`; the render command leaves out live layers, so stills show the terrain, the bridge, the water and the fog.

### Explore San Francisco

The explorer is the whole city to fly over, drawn by the renderer of Fly for Fog, a San Francisco game by William Chen:

```sh
pnpm scene sf-explore
pnpm run view dist/sf-explore.vim3d --explore
# Every place in the panel as a 1600 by 900 PNG in dist/explore-shots:
pnpm shots
# The explorer as a static site in dist/explore-site, for GitHub Pages or any web server:
pnpm explore:site
```

The panel lists 18 places, from the surf at Ocean Beach to the Bay Bridge at dusk, each at its own hour of a late-July day. A click on a place covers the view until the place has loaded, so it opens finished. The first visit to a part of the city waits on DataSF and can take 25 seconds; a place near one already seen opens in about 2. Fly with W, A, S and D, with Q and E for down and up and Shift for speed; drag to look round and scroll to move in. The slider sets the hour, and H hides the panel.

The city streams in round the camera from the same sources as city drive: DataSF's building footprints and streets, its parks, Urban Tree Canopy, street trees and water bodies, and Terrarium terrain. Past the streamed tiles the far city's buildings reach about 5.6 km, and further from higher up, so the view from a hill or from the air goes to the horizon; its trees reach about 2.8 km. The buildings are read and built in a web worker, so streaming does not stall the frames. The static site still streams from DataSF at run time.

Everything is drawn with the game's materials and passes:

- The sky is computed per pixel from sunlight through air and haze, under a broken cloud deck at 2.7 km and cirrus at 9 km, with stars and a moon after dark. It also lights every surface.
- The sea is not a mesh. For each pixel a pass follows the line of sight to the water, whose swell is bent square to the shore by the sea bed and breaks where the water is as shallow as the wave is tall.
- Karl the Fog is a layer marched through per pixel. Its reach follows the terrain, so it fills the Golden Gate and the western avenues first, and its front follows the hour.
- Buildings are blocks whose walls draw their own storeys, windows and shop fronts, and after dark the rooms behind the windows light up. Near the camera, footprints shaped like row houses become the game's Italianate, Queen Anne, Edwardian and stucco houses, turned to face their street.
- The ground mixes lawn, woodland floor, dry grass, sand, rock and paving by a cover map painted from DataSF, and every street lamp lays a pool of light on it.
- Trees are Monterey cypress, eucalyptus, broad street trees and palms, planted from the canopy and the street tree inventory.
- Light shafts, bloom, an exposure meter and a film grade finish the frame.

The Palace of Fine Arts, the two windmills of Golden Gate Park, Alcatraz and the western crossing of the Bay Bridge come from the game's model kit.

These shaders need the browser. A `.vim3d` file cannot carry GLSL, so the native renderer and the Blender bridge draw `sf-explore` as the plain scene it is; the golden-hour scenes above are the part that works in every renderer. The explorer plugs into Vim3D as a different renderer for the player (`src/explore/stage.mjs`). City drive gained hooks that let a host reshape the terrain, supply the ground material, adjust the other materials, read DataSF through its own reader, ask for more layers with each tile, load more tiles at once, hold each tile's build until a frame is free, take its textures from another folder, and hear tiles come and go.

Still missing: the parks have no footpaths, and nothing moves on the water.

### Game mode: drive the Coastal Convertible

```sh
pnpm scene golden-gate-bridge --offline
pnpm run view dist/golden-gate-bridge.vim3d --game
# Full-city free roam, starting near Civic Center on Market Street:
pnpm scene sf-city-drive
pnpm run view dist/sf-city-drive.vim3d --game --radius 420
# The original downtown-only scene:
pnpm scene market-street --flat
pnpm run view dist/market-street.vim3d --game
```

Drive with **WASD** or the **arrow keys**. **Space** brakes, **R** resets,
**1–5** switch between rear chase, hood, driver POV, left side, and overhead,
and **⌘K / Ctrl+K** opens the Spotlight-style command palette (powered by
`@constructive-io/command-palette`) to teleport to San Francisco neighborhoods,
search live SF street addresses (via DataSF EAS), or run camera/mode actions.
Expand **Steering & tuning** in the HUD to adjust the low-pass steering filter,
max steering angle, speed damping, acceleration, and top speed live.
The **Time** control sets the hour and date: Vim3D's solar model places the sun
for the scene's location, so you get sunrise and sunset glow, daylight, and a dark
night sky with stars. **Sunrise**, **Noon**, **Sunset**, and **Night** jump to
that day's real sun times, the cycle menu runs the clock from real time up to
1 hr/s, and **[** / **]** step 15 minutes (also in the command palette).
Streetlights glow brighter after dark, and car headlights, tail lights and
cabin lights come on with it: traffic headlights follow the sky, and your car's
**Headlights** and **Interior** menus pick Auto, On or Off (**L** and **I**
toggle them, also in the command palette). Start at a given local time with
`--time HH:MM`, for example `pnpm run view dist/sf-city-drive.vim3d --game --time 19:10`.
The north-up minimap follows the car (or the free-fly camera), shows your recent
path, and maps nearby streets and buildings in `sf-city-drive`. The Mode menu
switches between your car and Vim3D's free-fly controls.
Select **Car**, **Paint**, and **Livery** to customize your ride without leaving
the game or moving your camera mount. The bridge has deck boundaries; the city
and downtown are free roam without building collision. The city drive covers mainland
San Francisco and nearby islands in the scene's [coverage bounds](packages/sf-scenes/src/city-drive-config.mjs);
roads are terrain-draped centerlines, not navigable elevated freeway or bridge
decks. Leave off `--game` for the standard viewer on the other scenes.

In `sf-city-drive`, traffic spawns near the active camera, follows the
streamed surface streets (including one-way directions), and rotates through
eight conventional and three self-driving car presets. Streetlights vary
their spacing, side, and fixture style. Set `--traffic 0` to turn traffic off
(default 24, maximum 60), `--no-streetlights` to omit the fixtures, or
`--seed 42` to vary the mix and placement. The NPCs are ambient traffic:
they follow the lane ahead but do not model right of way or collisions.

**How does the car stay on the ground?** The city mode finds the loaded terrain
cells under the four tires and samples the same triangulated Vim3D
`Heightfield` that draws the ground. Front/rear and left/right height
differences set pitch and roll; the chassis eases toward that angle and stays
high enough to clear the road at each tire and under the cabin floor at
sharp crests. The car moves up immediately and
eases down using elapsed seconds, including when a new tile arrives while
parked. There is no building/roof raycast. Where elevation isn't available
yet, Y falls back to `0`; pass `--flat` to use flat ground throughout.

**How does geometry follow the camera?** City Drive uses four distance tiers
in both the mounted car cameras and free-fly:

1. **Sky dome:** Vim3D's camera-centered sky is never distance-culled. It follows
   the game's time-of-day controls without moving the world lighting with the camera.
2. **Landmarks:** Golden Gate Bridge, Sutro Tower, Salesforce Tower, and the
   Transamerica Pyramid draw out to 6.5–8 km. They use simplified silhouettes
   at distance and switch to the detailed procedural models within 650–1,000 m.
   The bridge distance is measured to the span, not its midpoint.
3. **Horizon shell:** A coarse 180 m elevation grid covers 48 km across the
   Bay Area, with sea-level water extending to the camera's 30 km far plane.
   The shell fills in beyond loaded street cells and does not affect driving
   physics. With `--flat` or if the horizon DEM is unavailable, only the water
   shell is used.
4. **Local streets:** A 320 m grid selects cells around the active camera's
   world position (default `420` m radius, configurable from `150` to `1200` m).
   Nearby cells load first with at most three cell jobs in flight. A 90 m
   exit buffer keeps cells from flickering at the edge; leaving it cancels
   obsolete requests and releases meshes.

At runtime each cell requests bounded DataSF building footprints and active
street centerlines (up to 1,500 features each) and an 8 m terrain grid from
Terrarium. Buildings use footprint extrudes, with an 8 m fallback for missing
heights; crossing buildings belong to one cell while streets are clipped and
draped per cell. Missing or capped layers are marked as partial in the tile
counter. No GeoJSON or elevation is downloaded by the scene build or checked in;
see [Attribution](ATTRIBUTION.md) for data credits.

The player and traffic share [CarAsset](packages/sf-scenes/src/vehicles/car-asset.mjs),
a procedural digital asset with a registry of car types. Create an asset with
`new CarAsset({ type: 'waymo-i-pace' })`, then call
`car.configure({ type: 'mission-lowrider', color: '#9a51b4', livery: 'pinstripe' })`
to rebuild it at runtime. The same archetypes work in the `gen:vehicle` FBP node
for static scenes. Each car gets a seated driver (except driverless presets)
and a seeded selection of passengers from its remaining seats. Pass `seed`
to reproduce another crew, or `occupants: false` to display an empty car.
Custom car bodies can supply `seats` as `{ id, position: [x, y, z], driver?, yawDeg? }`
entries in car-local metres; `driverless: true` leaves any driver seat empty.
The `coastal-convertible` also accepts `surfboard: true`.
Select `delorean-dmc-12` in the Car menu or pass it as the `CarAsset` type
for the two-seat DeLorean.

**Vim3D integration:** Spec 2 already supports transform parenting, including
cameras. For example, `add null`, `name Car`, `add camera`, `name Chase`,
`parent Chase Car`, then `position 0 3 -6` and `camera lookat 0 2 15` (one
command per line) make a working car-relative camera. Moving `Car` in the
scene moves `Chase`. Vim3D's browser game keymap flies the view camera.
The stock `vim3d-cli view` host exposes no vehicle controller or
hook for mapping held keys to a scene object's live transform and switching
among cameras attached to it. Try WASD in the stock viewer with that rig: it
does not move `Car`. The starter's opt-in host supplies that input and
controller using the existing Vim3D player, adapter and tile loaders.

## Repository structure

- [District configs and FBP recipes](packages/sf-scenes/districts/) describe the data bounds, graph and views.
- [Scene inputs](packages/sf-scenes/scenes/) hold the citywide neighborhoods camera and style and the two landmark camera and lighting setups.
- [Reusable source modules](packages/sf-scenes/src/) cover data, terrain, landmark meshes, architecture, and scene generation.
- [Agent skills](.agents/skills/) include the three installed Vim3D skills plus bespoke [SF geodata](.agents/skills/sf-geodata/SKILL.md) and [SF scenes](.agents/skills/sf-scenes/SKILL.md).
- [Hunters Point Shipyard research](research/hunters-point-shipyard/) collects plans, room layouts, crane and Navy building facts, and textures for realistic Shipyard scenes.
- [Attribution](ATTRIBUTION.md) lists data and modeling sources and the terms that apply to them.

Run `pnpm build`, `pnpm check`, and `pnpm test` for the network-free build, scene compilation/evaluation and tests.

To preview the Frontier Tower mural with live building and street layers, open the scene. Playback starts automatically; press Space to pause or reload to replay the drive:

```sh
pnpm scene frontier-tower
pnpm run view dist/frontier-tower.vim3d
```

Use any of the three variant names in the same commands to play a seven-second alternate view.

For stills with the same DataSF geometry included, bake the bounded layers at scene load time before rendering:

```sh
pnpm scene frontier-tower --bake-live
pnpm render dist/frontier-tower.vim3d --fps 24 --frames 0-192:48 --out dist/frontier-stills
```

### Alamo Square: PS2-style sunset

```sh
pnpm scene alamo-square-ps2 alamo-square-ps2-wide
pnpm render dist/alamo-square-ps2.vim3d --ps2 --out dist/alamo-picnic
pnpm render dist/alamo-square-ps2-wide.vim3d --ps2 --out dist/alamo-park
ffmpeg -i packages/sf-scenes/dist/alamo-picnic/shot-0001.png -vf scale=iw*2:ih*2:flags=neighbor -frames:v 1 alamo-picnic.png
```

This recipe fetches six bounded DataSF footprint extrudes when built and adds authored façades. Use `--offline` for approximate rectangular shells. Park elevations and the compressed downtown skyline are illustrative, not survey geometry.

### PS2 style and procedural characters in other scenes

```sh
pnpm scene civic-center embarcadero --style ps2
pnpm render dist/civic-center.ps2.vim3d --ps2 --out dist/civic-ps2
```

Use `--style ps2` (or set `"look": "ps2"` in a district config) for matte materials, sunset lighting and native Vim3D haze. The flag writes `<scene>.ps2.vim3d`, leaving regular outputs and named recipes such as `alamo-square-ps2.vim3d` untouched. `--ps2` on the render command captures one 480×270 still with shadow maps and AO off; FFmpeg is optional for nearest-neighbor upscaling.

Alamo Square and other PS2 scenes build their crowds from walkable surfaces: sitters, dogs and picnics on lawns; walkers and joggers on paths; and standing groups in plazas. The generator uses the scene's seed (override with `--seed`), fits the figures to the surface under their feet, and avoids building footprints. PS2 builds bake eligible live layers for placement. Scenes with only streamed geometry or no mapped walkable surfaces get the look without a crowd.

Build an individual seeded NPC with [CharacterAsset](packages/sf-scenes/src/characters/character-asset.mjs)
or pass the same `seed` and `behavior` options to a `gen:character` FBP node.
The seed varies body proportions, hair, skin and clothing; explicit asset
options still override the generated appearance.

```js
const npc = new CharacterAsset({
  seed: 'market-7',
  behavior: { type: 'walk-path', path: [[0, 0], [0, 12], [6, 12]], speed: 1.25 },
});
const model = npc.modelAt(4); // Meshes, sampled four seconds into the walk
```

`idle` and `sit` stay in place, `wander` follows seeded waypoints within its
`radius`, and `walk-path` walks back and forth along world-space `[x, z]` points.
Generated Vim3D scenes animate `wander` and `walk-path` in the stock viewer
using Spec 2 channels. The FBP node's `time` sets the starting phase (default
`0`). PS2 crowds also animate walkers where a short route fits on the path.
Hosts can call `sample(seconds)` for position, heading and pose without building
meshes, and inject their own factories through the asset's `behaviors` option.

**Vim3D CLI gap (0.16.3):** run `vim3d-cli render scene.vim3d --frames 0-0 --out shots --width 480 --height 270`; the CLI rejects `--width`. Its headless capture implementation already accepts a framebuffer `size`, which the starter calls for `--ps2`. Exposing viewport size on the CLI would remove this wrapper path. The scene's sunset gradient is geometry because the built-in sky offers no authorable horizon/zenith color stops.

The architectural city selects each lot's window profile from `layerOptions.lots.attributesByLot` (explicit `windowStyle`, then `zone`, then seeded position). Its scene declares a Nishita environment and Cycles bounce/clamp settings for the [Vim3D Blender renderer](https://www.npmjs.com/package/@vim3d/blender):

```sh
pnpm scene city-builder-architectural --offline
pnpm dlx @vim3d/blender@0.4.0 packages/sf-scenes/dist/city-builder-architectural.vim3d -o city.png
```

## Update the Vim3D skills

From the repository root, run `npx skills add pyramation/vim3d` and select all three Vim3D skills, or use the non-interactive equivalent:

```sh
npx skills add pyramation/vim3d --skill vim3d-scenes vim3d-public-data vim3d-city-gis --agent codex --yes
```

The installer puts the generic skills in `.agents/skills/` and records their source and hashes in [`skills-lock.json`](skills-lock.json). Commit both together; keep the generic skills unchanged and edit the SF skills separately. See [Vim3D's install guide](https://github.com/pyramation/vim3d/blob/master/.agents/skills/README.md).

This pnpm workspace and its main-branch CI/README structure are adapted from [sf-boilerplates](https://github.com/city-of-san-francisco/sf-boilerplates/tree/1f48a3ab174c0efc233801e706cb8a8b8f657db0/default/workspace). It needs no Postgres or Docker. Starter code uses [The San Francisco License](LICENSE); the installed Vim3D skills retain their [upstream license](.agents/VIM3D-LICENSE.txt). Separate terms apply to third-party data and materials.
