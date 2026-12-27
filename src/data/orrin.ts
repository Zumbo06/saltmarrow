// What Orrin says during the fight. GDD: he talks the whole time and never raises his voice; first he reasons, then he
// pleads, then he speaks with everyone else's voices at once.
export type Mood = 'table' | 'ring' | 'water';
export const LINES: Record<Mood, string[]> = {
  table: [
    'Inspector Corrigan. Do come in. We have only just sat down.',
    'You will have questions. An inspector always does.',
    'No patient of mine ever rejected a graft. You read the figures, and you thought them false.',
    'They were not false. A body rejects what is foreign to it. Nothing here is foreign to anything else.',
    'My son could not breathe. Thirty years of surgery, and I could not give him one breath.',
    'My wife understood it first. She said that it does not heal. It gathers.',
    'Mrs Pryce brought me a heart that would not have seen the spring. Listen to it now.',
    'Please stand where I can see you. Nobody here wishes you harm. It is only that they reach.',
    'You are bleeding, I think. That is not a reproach. It is an opening.',
    'There are eleven of us at table. We have kept a place.',
  ],
  ring: [
    'Please. Not with that. They feel it, every one of them, and then I feel it eleven times.',
    'Isolde, forgive her. She does not know whom she is shooting.',
    'You have closed forty hospitals with a signature. I am only asking for the hand.',
    'I am asking you. I have never in my life had to ask.',
    'The boy is upstairs on my table. I cannot climb to him. You could carry him down.',
    'It does not hurt. It hurts until there is nobody left for it to hurt.',
    'Do stop running, Inspector. You will be so tired when you arrive.',
  ],
  water: [
    'We hear the tide. We were the tide.',
    'Leave the wheel, Ines. Leave the wheel.',
    'There is a chair. There is a chair. There is a chair.',
    'We know your hand. It opened. It can be closed.',
    'You do not know which way that gate opens.',
  ],
};
/** Said when something happens, whatever he was about to say. */
export const REMARKS = {
  governor1: 'That was a governor. It kept their hands slow. I would leave the others alone.',
  governor2: 'Two. You are very thorough. It says so in your file.',
  governor3: 'Ah. Now, that was holding us up.',
  valve: 'The steam. Of course. You looked at the pipes.',
  guest_lisle: 'Dr Lisle, sit down. Sit down. We had not finished.',
  guest_ashcombe: 'Lady Ashcombe has left the table. You see what you do to a family.',
  sea: 'There. The sea has come in. It has only come to see who is making the noise.',
  turn1: 'That is the gate. That is the gate. Ines, come away from it.',
  turn2: 'Ines. Ines. Ines. We can say it in every voice you have ever missed.',
  end: 'It is quite all right. Do finish. Thank you for com',
} as const;
export type Remark = keyof typeof REMARKS;
/** GDD: shot, he stops in the middle of the sentence, waits, and goes on politely. */
export const AGAIN = ['As I was saying.', 'If I may.', 'Quite. Where was I.', 'I do beg your pardon.'];
