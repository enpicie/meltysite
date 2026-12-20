// Move data for the unit tests, written by hand so it can be in git: the move names are the frame
// data's own (the wiki's, as the frame data bot answers them), a few moves per character; the
// boxes are made up, not the game's. Look-alike groups are set by hand to the shapes the real
// data has (across moons, across inputs, ground and air). The real move data is checked by
// `npm run test:data` (test/data/).
import type { Answer, Moon, MoveNames, SlotBox } from '../../src/data.ts';
import type { Guess } from '../../src/guess.ts';
import type { MoveData, SourceMove } from '../../scripts/moves.ts';
import { groupsOf, toAnswer } from '../../scripts/queue.ts';

const AKIHA = 'Akiha_Tohno';
const RYOUGI = 'Shiki_Ryougi';

/** A collision box, a hurtbox and one attack box (slot 25); `reach` tells the stills apart. */
const boxes = (reach: number): SlotBox[] => [
  [0, -8, -90, 12, 0],
  [1, -10, -95, 30, 0],
  [25, 18, -70, reach, -60],
];

function akiha(moon: Moon, input: string, reach: number, alts: string[] = []): SourceMove {
  return { id: `akiha:${moon}:${input}`, character: AKIHA, moon, input, alts, answerable: true, image: null, boxes: boxes(reach) };
}

export const moveData: MoveData = {
  moves: [
    akiha('crescent', '5A', 40),
    akiha('crescent', '5C', 60),
    akiha('crescent', '236A', 100),
    akiha('crescent', '214A', 120),
    akiha('crescent', '214B', 120),
    akiha('crescent', '22C', 140),
    akiha('crescent', 'j.22C', 140),
    akiha('crescent', 'j.236C', 160),
    akiha('full', '5C', 60),
    akiha('full', '236A', 101),
    akiha('full', '22X', 180, ['22A', '22B', '22C']),
    akiha('full', 'j.236C', 160),
    // No attack box: never an answer.
    { ...akiha('full', '214C', 0), answerable: false, boxes: boxes(0).slice(0, 2) },
    akiha('half', '5C', 60),
    akiha('half', '214A', 120),
    akiha('half', '236C', 160),
    // Never an answer (as a move the match omits), and its boxes reach furthest: the view leaves it out.
    {
      id: 'ryougi:crescent:236A/B~236X',
      character: RYOUGI,
      moon: 'crescent',
      input: '236A/B~236X',
      alts: ['236A~236X', '236A~236A', '236A~236B', '236A~236C', '236B~236X', '236B~236A', '236B~236B', '236B~236C'],
      answerable: false,
      image: 'https://mizuumi.wiki/images/example.png',
      boxes: boxes(200),
    },
  ],
  lookAlikes: [
    ['akiha:crescent:5C', 'akiha:full:5C', 'akiha:half:5C'],
    ['akiha:crescent:214A', 'akiha:crescent:214B', 'akiha:half:214A'],
    ['akiha:crescent:22C', 'akiha:crescent:j.22C'],
    ['akiha:crescent:j.236C', 'akiha:full:j.236C', 'akiha:half:236C'],
  ],
  moveNames: {
    [AKIHA]: {
      crescent: [['5A'], ['5B'], ['5C'], ['2B~2B', '2B2B', '2BB', '2B~B'], ['j.2C'], ['236A'], ['236B'], ['214A'], ['214B'], ['22C'], ['63214C'], ['j.236C'], ['j.22C']],
      full: [['5A'], ['5B'], ['5C'], ['j.2C'], ['236A'], ['236B'], ['214A'], ['214B'], ['214C'], ['22X', '22A', '22B', '22C'], ['j.236C']],
      half: [['5A'], ['5C'], ['236A'], ['236C'], ['214A'], ['214B']],
    },
    [RYOUGI]: {
      crescent: [
        ['236A'],
        ['236B'],
        ['236C'],
        ['236A/B~236X', '236A~236X', '236A~236A', '236A~236B', '236A~236C', '236B~236X', '236B~236A', '236B~236B', '236B~236C'],
        ['236A/B~214X', '236A~214X', '236A~214A', '236A~214B', '236A~214C', '236B~214X', '236B~214A', '236B~214B', '236B~214C'],
        ['~214X/D (Ender)', '236A~214D', '236A214D', '236B~214D', '236B214D'],
      ],
    },
    Aoko_Aozaki: { crescent: [['5A'], ['236A']] },
  },
};

/** The valid guesses the page would fetch. */
export const names: MoveNames = moveData.moveNames;

/** Ten guesses, each wrong the same way against Crescent Akiha's 5A: the character alone is right. */
export const WRONG: Guess[] = [
  ...['j.2C', '5B', '5C', '236B', '214B', '214C', 'j.236C'].map((move): Guess => ({ moon: 'full', character: AKIHA, move })),
  ...['5C', '236C', '214B'].map((move): Guess => ({ moon: 'half', character: AKIHA, move })),
];

/**
 * The answer file for the group of move `id` (scripts/queue.ts groupsOf), with `id` the move shown,
 * as the build script writes it (toAnswer). A move no group holds (one that is never an answer) is
 * shown alone.
 */
export function answerFor(id: string, number = 1): Answer {
  const group = groupsOf(moveData).find((set) => set.includes(id)) ?? [id];
  return toAnswer({ number, pass: 1, moves: [id, ...group.filter((other) => other !== id)] }, moveData);
}
