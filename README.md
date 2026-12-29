# Saltmarrow

**A first-person survival horror game, seen through a body camera.**

[![Saltmarrow in motion: the house in the rain, a Footman, a Hound and the Groom](media/preview.webp)](media/saltmarrow.mp4)

**[Watch the video with sound](media/saltmarrow.mp4)**

It is 1987. The empire never left steam, and its surgeons have learned to join brass to bone. Ines Corrigan inspects such work for a living. Tonight she walks into Saltmarrow House to close it down, and the storm shutters fall behind her.

Nobody answers the bell. The household is still in there. It has only stopped being separate people.

<p align="center">
  <img src="media/causeway.jpg" alt="Saltmarrow House on its rock in the rain" width="49%">
  <img src="media/window.jpg" alt="Lightning behind the stained glass in the hall" width="49%">
  <img src="media/footman.jpg" alt="A Footman raises his arm in the lamplight" width="49%">
  <img src="media/globe.jpg" alt="The tide globe in the library" width="49%">
  <img src="media/hound.jpg" alt="A Hound circles the fountain in the conservatory" width="49%">
  <img src="media/groom.jpg" alt="The Groom in the operating theatre" width="49%">
  <img src="media/reload.jpg" alt="Reloading while the Footman comes closer" width="49%">
  <img src="media/lift.jpg" alt="Behind the gate of the lift, looking out into the hall" width="49%">
</p>

## What to expect

- **One house, three floors.** Locked doors you see early, shortcuts that fold the map, and rooms that change once the boiler is lit.
- **No health bar, no ammunition counter.** Look at her hands, listen to her breath, and hold **R** to check the magazine.
- **You aim the gun, not the picture.** The view follows the weapon, the way it does on body camera footage.
- **Every bullet counts.** Two guns, two kinds of ammunition for each, and a weak spot on everything that walks.
- **Three kinds of company.** Footmen in livery, Hounds that circle before they leap, and the Groom, who charges.
- **Puzzles made of things.** Turn the rings of a globe, ring for the servants, read what the dead wrote down.
- **A picture you can tune.** Fisheye lens, old cassette look, field of view, reduced flashes and reduced motion are all in the settings.

## Play

The game needs a graphics card that can run WebGPU.

### In the browser

Build it once as described [below](#build-it-yourself), then:

```sh
npm run dev
```

Open the address it prints in a current version of Chrome or Edge. Headphones help.

### As a Windows app

```sh
npm run app
```

| Result | What it is |
|---|---|
| `release/win-unpacked/Saltmarrow.exe` | The app in a folder. It starts in a few seconds. Keep the folder together. |
| `release/Saltmarrow.exe` | Everything in one file, easy to pass on. It unpacks itself at every start, which takes about half a minute. |

The app is not signed, so Windows may ask before it starts it for the first time.

## Controls

| Key | Action |
|---|---|
| **W A S D**, mouse | Walk, aim |
| Left button, right button | Fire, raise the sights |
| **R** | Tap to reload, hold to check the magazine |
| **V** | Shove |
| **E** | Use or take. Hold to keep turning |
| **Shift**, **C**, **Q** | Sprint, crouch, turn round |
| **1**, **2** or mouse wheel | Change weapon. Hold for other ammunition |
| **F** | Lamp |
| **H** | Tap for a bandage, hold for marrow salts |
| **M**, **N**, **Tab** | Plan of the house, notes, satchel |
| **Esc** | Pause and settings |
| **F11** | Full screen or window, in the Windows app |

A gamepad works too.

## Build it yourself

You need:

- [Node.js](https://nodejs.org) 23.6 or newer
- [Blender](https://www.blender.org), which bakes the light of the house. If it is not found, set `BLENDER_PATH` to its program file
- [ffmpeg](https://ffmpeg.org) on the `PATH`, which packs the sounds

```sh
git clone https://github.com/Zumbo06/saltmarrow.git
cd saltmarrow
npm install
npm run assets
npm run dev
```

`npm run assets` turns the models in `Assets/` and the recordings in `sound/` into what the game loads. The first run takes a while, because the light of every room is calculated. After that, only what has changed is built again.

## How it is made

| Part | Made with |
|---|---|
| Picture | [Three.js](https://threejs.org) on WebGPU, with light baked in Blender Cycles |
| Collisions | [Rapier](https://rapier.rs) |
| Paths of the enemies | [Recast Navigation](https://github.com/isaac-mason/recast-navigation-js) |
| Sound | Web Audio: every sound passes through one small microphone, with the echo of the room she stands in |
| Windows app | [Electron](https://www.electronjs.org) |

There is no game engine underneath. The code is TypeScript.

| Folder | Contents |
|---|---|
| `src/game/` | Ines, her guns, the enemies, the puzzles |
| `src/engine/` | Picture, sound, physics, loading |
| `src/data/` | The house, its doors, items, notes and balance |
| `tools/` | Builds the house, plays the tests, records the video |
| `Assets/`, `sound/` | The original models and sounds |

### Checks

```sh
npm test        # rules, doors, saves, sounds
npm run play    # a script plays through the house
npm run foes    # the enemies: finding a way, attacking, dying
npm run speed   # time per picture in the heaviest rooms
npm run film    # records the video on this page; add "-- --stills" for the pictures
```

[SOUNDS.md](SOUNDS.md) explains how to add or replace a sound.
