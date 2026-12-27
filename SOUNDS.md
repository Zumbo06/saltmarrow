# Sound files for Saltmarrow

177 sounds and 42 spoken lines. The 57 sounds in part 1 are enough for the whole game to work by ear; everything else makes it richer.

## Rules

- Put the files in `Assets/sounds/`. Subfolders are fine.
- Use the file name from the list: `shot.wav`. More versions of one sound get a number: `shot.wav`, `shot_2.wav`, `shot_3.wav`. The game picks one at random, so it does not sound repeated.
- WAV is best (44.1 or 48 kHz). MP3, OGG and FLAC work too.
- Mono is best, because the game places each sound in the room. Music may be stereo.
- Record dry and close: no echo, no muffling, no old-camera effect. The game adds the echo of each room, muffles sounds behind doors and makes everything sound like one old microphone.
- No silence at the start of a file. A bullet hit must be heard at once.
- "Loop" means the sound repeats without end.
- You can send them in any order and in parts.

## Part 1: make these first

| File name | What we hear | Length |
|---|---|---|
| `step_marble` | Boot on marble (Entrance Hall, tiles of the Operating Theatre) | 0.3 s, 4 versions |
| `step_wood` | Boot on old floorboards | 0.3 s, 4 versions |
| `step_stone` | Boot on stone | 0.3 s, 4 versions |
| `step_carpet` | Boot on carpet, dull | 0.3 s, 4 versions |
| `step_water` | Boot in ankle-deep water | 0.4 s, 4 versions |
| `step_iron` | Boot on an iron grating or walkway | 0.4 s, 4 versions |
| `breath_calm` | Quiet breathing, close to the microphone | loop, 20–40 s |
| `breath_run` | Out of breath after sprinting | loop, 20–40 s |
| `breath_hurt` | Badly hurt: shaky, painful breathing | loop, 20–40 s |
| `heartbeat` | Heartbeat inside the microphone, about 100 beats a minute | loop, 10 s |
| `hurt` | She is hit: short cry and a thump on the microphone | 0.6 s, 4 versions |
| `take` | She picks something up | 0.4 s, 3 versions |
| `shot` | .38 pistol shot | 1 s, 3 versions |
| `shot_high` | The same shot, a little higher: the last two rounds in the magazine | 1 s, 2 versions |
| `blast` | Double-barrelled shotgun | 1.5 s, 2 versions |
| `dry` | Trigger on an empty gun | 0.2 s |
| `mag_out` | Magazine comes out | 0.4 s |
| `mag_in` | Magazine goes in and locks | 0.4 s |
| `slide` | Slide is pulled and springs forward | 0.5 s |
| `break` | Shotgun breaks open | 0.5 s |
| `shell_in` | One shell slides into the barrel | 0.4 s, 2 versions |
| `close` | Shotgun snaps shut | 0.4 s |
| `bone` | Head: dry crack of bone | 0.3 s, 3 versions |
| `thud` | Body: dull thud | 0.3 s, 3 versions |
| `snap` | Arm or leg: wet snap | 0.4 s, 3 versions |
| `ring` | Brass: bright ring and a ricochet | 0.8 s, 3 versions |
| `whistle_short` | Weak point: short burst of steam, tearing leather | 0.7 s, 2 versions |
| `hit_stone` | Bullet in stone or plaster | 0.4 s, 3 versions |
| `hit_wood` | Bullet in wood | 0.4 s, 3 versions |
| `hit_metal` | Bullet on metal | 0.5 s, 3 versions |
| `door` | Old wooden door opens or closes | 1 s, 2 versions |
| `door_iron` | Heavy iron door | 1.5 s |
| `locked` | Handle rattles, the door is locked | 0.6 s, 2 versions |
| `lift` | Old lift starts: motor, cables, a jerk | 3 s |
| `camera_hiss` | Quiet noise of the old camera and its microphone | loop, 20–40 s |
| `rain` | Rain and wind outside | loop, 20–40 s |
| `tide` | Sea moving deep under the floor, slow and low | loop, 20–40 s |
| `pipes` | Steam pipes knocking and humming (after the boiler is lit) | loop, 20–40 s |
| `servo_step` | One mechanical step | 0.4 s, 4 versions |
| `hiss` | It attacks: valve hisses, one second before the blow | 1 s, 2 versions |
| `swing` | Brass arm swings through the air | 0.4 s, 2 versions |
| `whistle` | Governor breaks: loud steam scream | 2.5 s |
| `fall` | Heavy body falls down | 0.8 s, 2 versions |
| `growl` | It has noticed you | 1.5 s, 3 versions |
| `teeth_click` | Clicks its teeth to hear the room, like a bat | 0.3 s, 4 versions |
| `teeth` | Jaws open wide: the warning before a leap | 1 s |
| `neigh` | Wrong, half-human horse scream; also the warning before a charge | 1.5 s, 3 versions |
| `gallop` | One beat of the charge | 0.3 s, 4 versions |
| `stamp` | Hooves come down | 0.6 s |
| `chain` | Huge chains move and tighten | 1.5 s, 3 versions |
| `whoosh` | Many arms sweep over the walkway | 1.2 s |
| `slam` | The whole body slams down | 1.2 s, 2 versions |
| `choir_cry` | All the bodies cry out together | 2 s, 3 versions |
| `sea` | The sea breaks into the shaft | 6 s |
| `music_lodge` | Safe room: slow, warm glass harmonica | loop, 1–2 min |
| `music_boss` | Boss fight: glass harmonica and bowed metal, tense | loop, 1–2 min |
| `marrow_voice` | Faint whispering voice; one more is added for every dose of salts | loop, 20–40 s, 6 versions |

## Part 2: the rest

### Ines

What the player reads her health, tiredness and noise from.

| File name | What we hear | Length |
|---|---|---|
| `land` | She lands after a drop | 0.4 s |
| `wade` | She pushes through knee-deep water (boss fight) | 0.7 s, 3 versions |
| `grabbed` | Something takes hold of her: gasp, cloth, struggle | 1 s |
| `shove` | She pushes something away with force | 0.5 s, 2 versions |
| `torn_off` | The camera is torn off and hits the floor (she dies) | 1.5 s |
| `cloth` | Sleeve wipes the lens | 0.6 s |

### Healing and satchel

| File name | What we hear | Length |
|---|---|---|
| `linen` | Bandage is unrolled and wound round the arm | 3 s |
| `jar` | Glass jar of salts is opened | 1 s |
| `salts` | The salts work: fizzing crystals, a sharp breath in | 1.2 s |
| `cork` | Cork out of a small bottle, one swallow | 1.2 s |
| `stitch` | Needle and thread through skin | 1 s, 2 versions |
| `case` | Small metal or wooden case opens | 0.8 s |
| `satchel` | Leather satchel opens or closes | 0.6 s |
| `touch` | Fingers brush over things in the satchel | 0.2 s, 2 versions |
| `paper` | Sheet of paper is unfolded | 0.6 s, 2 versions |
| `pencil` | Pencil writes a short note | 1 s |
| `lamp` | Click of the chest lamp | 0.2 s |

### Guns

Record these loud. The game clips them the way a cheap microphone would.

| File name | What we hear | Length |
|---|---|---|
| `phosphor` | Phosphor shell catches fire and burns | 2.5 s |
| `mag_half` | Magazine is pulled halfway out to check it | 0.4 s |
| `click` | Finger counts one round in the magazine | 0.1 s, 2 versions |
| `eject` | Spent shells jump out | 0.4 s |
| `tap` | Finger taps one loaded shell | 0.1 s |
| `draw` | Gun is taken out | 0.4 s |
| `case_brass` | Brass case falls on the floor | 0.6 s, 3 versions |
| `case_shell` | Empty paper shell falls on the floor | 0.5 s, 2 versions |

### Bullet hits

There is no hit marker in the game, so these tell the player where the bullet landed.

| File name | What we hear | Length |
|---|---|---|
| `hit_soft` | Bullet in carpet, cushion or curtain | 0.3 s |
| `hit_glass` | Bullet through glass | 0.8 s |
| `hit_flesh` | Bullet in a dead body | 0.3 s |
| `hit_soil` | Bullet in earth | 0.3 s |

### Doors and lift

| File name | What we hear | Length |
|---|---|---|
| `bar` | Heavy bar is lifted off a door | 1 s |
| `cage` | Folding iron gate of the lift | 1.5 s |
| `shutter` | Steel storm shutter rolls down and slams | 2.5 s |
| `crank` | One turn of an iron crank | 0.5 s, 3 versions |
| `bookcase` | Bookcase swings open on hidden hinges | 2.5 s |
| `lift_run` | Lift on its way down | loop, 20–40 s |
| `lift_stop` | Lift lands at the bottom | 1.5 s |
| `lift_shift` | The empty lift moves a little by itself, far away | 3 s, 2 versions |

### The house

Endless background sounds. They should start and end at the same loudness; I blend the ends together.

| File name | What we hear | Length |
|---|---|---|
| `rain_glass` | Rain on the glass roof of the Conservatory | loop, 20–40 s |
| `clock` | Slow tick of the tall clock in the Entrance Hall | loop, 10 s |
| `gaslight` | Soft hiss of a gas lamp | loop, 10 s |
| `fire` | Fire in a stove | loop, 20–40 s |
| `boiler_run` | Big boiler working | loop, 20–40 s |
| `drip` | Water dripping in the cellar | loop, 20–40 s |
| `kettle` | Kettle on the stove in the Porter’s Lodge | loop, 20–40 s |
| `well_air` | Huge wet shaft: air, far water | loop, 20–40 s |
| `creak` | The house creaks | 1.5 s, 4 versions |
| `thunder` | Thunder over the sea | 5 s, 3 versions |
| `gas` | Gas lamp lights with a soft pop | 0.8 s |
| `stone` | Piece of stone falls on the floor | 0.5 s, 2 versions |

### Puzzles

| File name | What we hear | Length |
|---|---|---|
| `bell` | Servants’ bell on the board in the Kitchen | 1.5 s |
| `bell_far` | A bell answers from an empty room upstairs | 1.5 s |
| `dumbwaiter` | Small food lift arrives | 2.5 s |
| `ratchet` | One click of a ring on the brass globe | 0.2 s, 3 versions |
| `grind` | Heavy stone or metal grinds aside | 2 s |
| `water_below` | Water rushes somewhere below | 3 s |
| `valve` | Small brass valve is turned | 0.7 s |
| `steam` | Jet of steam | 1.5 s, 2 versions |
| `flower` | The huge flesh flower opens: wet, slow | 3 s |
| `pressure_lost` | Boiler loses its pressure: long sinking hiss | 2.5 s |
| `boiler` | Boiler catches fire and the house wakes up | 5 s |
| `fit` | A metal part clicks into its place | 0.5 s, 2 versions |
| `clamp` | Clamp on the operating table springs open | 0.5 s |
| `scream` | The body on the operating table screams | 2 s |
| `recorder` | New spool goes into the recorder (saving) | 2 s |

### Footman

A servant with brass parts and steam valves, polite and stiff.

| File name | What we hear | Length |
|---|---|---|
| `footman_valve` | It is near: valve ticking and hissing softly | loop, 10 s |
| `servo` | It heard something: small motor turns its head | 0.6 s, 2 versions |
| `piston` | Piston loads before it grabs | 1 s |
| `grip` | Metal hand closes | 0.4 s |
| `knock` | It knocks politely on a closed door | 1 s, 2 versions |
| `wig` | Wig drops on the floor | 0.3 s |
| `ball` | Small brass ball bounces | 0.8 s |

### Hound

A blind hunting dog whose jaws split back to the shoulder.

| File name | What we hear | Length |
|---|---|---|
| `snore` | Asleep on the warm pipes | 2.5 s, 2 versions |
| `sniff` | Sniffs for you | 1 s, 2 versions |
| `claws` | Claws on the floor, one step | 0.2 s, 4 versions |
| `leap` | It leaps | 0.5 s, 2 versions |
| `bite` | It bites | 0.5 s, 2 versions |
| `yelp` | It is hurt | 0.6 s, 3 versions |
| `bellows_torn` | Its lung tears: leather and air | 1 s |
| `rod` | It tears itself off the brass wall mount | 1 s |

### Groom

A man hanging from the chest of a carriage horse.

| File name | What we hear | Length |
|---|---|---|
| `snort` | Heavy horse breath | 1 s, 2 versions |
| `groom_breath` | It is near: heavy double breathing | loop, 10 s |
| `slap` | Human hand slaps the wet floor (its step) | 0.3 s, 4 versions |
| `rear` | It rises before it stamps | 1 s |
| `crash` | It runs into a wall | 1 s |
| `bones` | Bones crack while it folds itself through a door | 3 s |
| `burst` | Its steam canister explodes | 1.5 s |
| `man_scream` | The hanging man screams | 1.5 s |
| `stall` | It kicks the stall door from inside | 0.7 s, 2 versions |
| `stall_open` | The stall door breaks open | 1.5 s |

### Boss: the Household

| File name | What we hear | Length |
|---|---|---|
| `chain_run` | Long chain runs over a wheel | 3 s |
| `chain_snap` | Chain breaks | 1 s |
| `climb` | Many wet hands climb up iron | 2.5 s |
| `drag` | Something enormous is dragged over iron | 3 s |
| `surface` | It breaks out of the water | 2 s |
| `splash` | Big splash | 1.2 s, 2 versions |
| `pillar` | Stone pillar breaks | 2 s |
| `household_breath` | Many people breathing at the same time | loop, 20–40 s |
| `sluice` | Rusty sluice wheel turns | 2 s |
| `gate` | Sea gate opens one step | 2 s |
| `flood` | Water keeps pouring in | loop, 20–40 s |
| `lights_out` | All gas lamps go out | 1.5 s |
| `silence` | It is over: the last echo, then nothing | 4 s |
| `deep` | Something as big as a whale moves below, very low | 9 s |

### Boss: single voices

Optional. One body in the mass cries out when it is shot. Without these files the game uses `choir_cry`.

| File name | What we hear | Length |
|---|---|---|
| `cry_cook` | The cook, a woman | 1 s |
| `cry_butler` | The butler, an old man | 1 s |
| `cry_maid` | The maid, a young woman | 1 s |
| `cry_scullion` | The scullion | 1 s |
| `cry_groomsman` | The stable hand | 1 s |
| `cry_isolde` | Isolde Orrin, she stays dignified | 1 s |
| `cry_guest1` | Dinner guest | 1 s |
| `cry_guest2` | Dinner guest | 1 s |
| `cry_guest3` | Dinner guest | 1 s |
| `cry_guest4` | Dinner guest | 1 s |
| `cry_horse` | A horse | 1 s |
| `cry_hound1` | A dog | 0.7 s |
| `cry_hound2` | Another dog | 0.7 s |
| `cry_hump` | Several voices, muffled by flesh | 1 s |
| `cry_core` | Something very deep in the middle | 1.5 s |

### Ending

| File name | What we hear | Length |
|---|---|---|
| `cut` | The recording breaks off | 0.5 s |
| `crust` | Salt crystals grow over skin | 3 s |

## Part 3: spoken lines

All of them have subtitles already, so the game works without them. Speak calmly; the subtitle will follow the length of your file.

### The recordings in the hall

Old wax cylinders, so scratchy and thin.

| File name | How | Words |
|---|---|---|
| `voice1` | Cornelius Orrin | The shaft rose eleven feet tonight. It is not rising towards us, it is rising past us. Fetch my son. Tobias, tell them how it feels. |
| `voice2` | Isolde Orrin | Every graft in this house is one body now, and I made the stitches. Let whoever hears this come down and see. Open the lift, Cornelius. |
| `voice3` | Tobias Orrin | It does not hurt, Father. It is only very crowded. There is singing under the floor. Ask Mother. Ask Isolde what she put in me. |
| `horn_ines` | Ines’s own voice, from the horn | Not yet. Ask for us in order. |

### Ines at the end

| File name | How | Words |
|---|---|---|
| `ines_end` | Ines | Order served. |

### Orrin

An old surgeon. He talks through the whole boss fight and never raises his voice.

| File name | How | Words |
|---|---|---|
| `orrin_table1` | calm, reasons | Inspector Corrigan. Do come in. We have only just sat down. |
| `orrin_table2` | calm, reasons | You will have questions. An inspector always does. |
| `orrin_table3` | calm, reasons | No patient of mine ever rejected a graft. You read the figures, and you thought them false. |
| `orrin_table4` | calm, reasons | They were not false. A body rejects what is foreign to it. Nothing here is foreign to anything else. |
| `orrin_table5` | calm, reasons | My son could not breathe. Thirty years of surgery, and I could not give him one breath. |
| `orrin_table6` | calm, reasons | My wife understood it first. She said that it does not heal. It gathers. |
| `orrin_table7` | calm, reasons | Mrs Pryce brought me a heart that would not have seen the spring. Listen to it now. |
| `orrin_table8` | calm, reasons | Please stand where I can see you. Nobody here wishes you harm. It is only that they reach. |
| `orrin_table9` | calm, reasons | You are bleeding, I think. That is not a reproach. It is an opening. |
| `orrin_table10` | calm, reasons | There are eleven of us at table. We have kept a place. |
| `orrin_ring1` | pleads | Please. Not with that. They feel it, every one of them, and then I feel it eleven times. |
| `orrin_ring2` | pleads | Isolde, forgive her. She does not know whom she is shooting. |
| `orrin_ring3` | pleads | You have closed forty hospitals with a signature. I am only asking for the hand. |
| `orrin_ring4` | pleads | I am asking you. I have never in my life had to ask. |
| `orrin_ring5` | pleads | The boy is upstairs on my table. I cannot climb to him. You could carry him down. |
| `orrin_ring6` | pleads | It does not hurt. It hurts until there is nobody left for it to hurt. |
| `orrin_ring7` | pleads | Do stop running, Inspector. You will be so tired when you arrive. |
| `orrin_governor1` | remark | That was a governor. It kept their hands slow. I would leave the others alone. |
| `orrin_governor2` | remark | Two. You are very thorough. It says so in your file. |
| `orrin_governor3` | remark | Ah. Now, that was holding us up. |
| `orrin_valve` | remark | The steam. Of course. You looked at the pipes. |
| `orrin_guest_lisle` | remark | Dr Lisle, sit down. Sit down. We had not finished. |
| `orrin_guest_ashcombe` | remark | Lady Ashcombe has left the table. You see what you do to a family. |
| `orrin_again1` | polite, after being shot | As I was saying. |
| `orrin_again2` | polite, after being shot | If I may. |
| `orrin_again3` | polite, after being shot | Quite. Where was I. |
| `orrin_again4` | polite, after being shot | I do beg your pardon. |
| `orrin_stop` | breaks off | (he stops in the middle of a word) |

### The Household

Orrin and everyone else, all speaking at the same time.

| File name | How | Words |
|---|---|---|
| `household_water1` |  | We hear the tide. We were the tide. |
| `household_water2` |  | Leave the wheel, Ines. Leave the wheel. |
| `household_water3` |  | There is a chair. There is a chair. There is a chair. |
| `household_water4` |  | We know your hand. It opened. It can be closed. |
| `household_water5` |  | You do not know which way that gate opens. |
| `household_sea` |  | There. The sea has come in. It has only come to see who is making the noise. |
| `household_turn1` |  | That is the gate. That is the gate. Ines, come away from it. |
| `household_turn2` |  | Ines. Ines. Ines. We can say it in every voice you have ever missed. |
| `household_end` | cut off in the last word | It is quite all right. Do finish. Thank you for com |
