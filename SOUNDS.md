# Sounds

The sound files are in `sound/`, in any subfolder. The game does not read them from there. After a change, run:

```
node tools/sounds.ts
```

This packs them into three files in `public/sounds/`. It needs ffmpeg.

## Change or add a sound

- **Replace a sound:** put a new file in place of the old one, with the same name.
- **Add another version of a sound:** the files of the big set are listed in its `sounds.json`; add the new file there. For a file outside that set, add a number to the name (`knock_2.ogg`). The game picks one version at random.
- **Use a new sound:** add its name to the event in `CUES` in `src/data/sounds.ts`. Room sounds are in `BEDS`, thunder in `SKY`, spoken lines in `SPEECH`.

Record dry and close. The game adds the echo of the room, the muffling of closed doors and the sound of the old microphone. Leave no silence at the start of a file. WAV, OGG, MP3 and FLAC work.

## Check

- `npm test` fails if the game asks for a sound that has no file.
- `npm run hear` plays scenes in a browser, measures how loud they are and saves the recordings in `.cache/hear/`.
