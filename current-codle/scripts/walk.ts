// A second pass over one .HA6 layer for the tags the sprite viewer's parser
// (sprite-viewer/src/formats/ha6.ts) reads past and `npm run match` needs: each frame's
// end-of-frame action tags AFF1 and AFF2, which say whether a pattern goes on after the frame
// (scripts/moves.ts pathOf). Every other tag is stepped over. The argument lengths are ha6.md
// §Argument table's; what the values mean is not documented there, so what is read into them is
// inference.

export interface FrameExtra {
  /** AF tags with their argument (0-argument tags map to null), last one wins. */
  af: Record<string, number | null>;
}

type Shape = number | 'lenBytes' | 'lenWords';

const SHAPES: Record<string, Shape> = {};
const def = (shape: Shape, tags: string) => tags.split(' ').forEach((t) => (SHAPES[t] = shape));
def(1, 'PSTR PLVL PFLG PUPS PDST PSTS FSNA FSNH FSNE FSNI ASSM AFDL AFFL AFFE AFAX AFAY AFAZ');
def(1, 'AFJP AFJC AFHK AFPR AFCT AFLP AFRT AFPA AFPL AFID AFJH');
def(1, 'ASMV ASCN ASCS ASCT ASCF ASMX ASAA ASYS ASF0 ASF1 EFST EFTP EFNO IFST IFTP');
def(1, 'ATGD ATHS ATHT ATHH ATF1 ATAT ATAM ATCA ATKK ATNG ATUH ATBT ATSN ATSU ATSP ATSA ATSH ATGN');
def(0, 'PEND FSTR FEND AFST AFED ASST ASED ATST ATED EFED IFED AFF1 AFF2 ASVX ASS1 ASS2 _END');
def(0, 'AFY0 AFY1 AFY2 AFY3 AFY4 AFY5 AFY6 AFY7 AFY8 AFY9 AFYX');
def(0, 'AFD0 AFD1 AFD2 AFD3 AFD4 AFD5 AFD6 AFD7 AFD8 AFD9');
def(2, 'HRNS HRAS AFGP AFOF AFAL AFZM AFTN ATVV ATHE');
def(3, 'AFRG AFGX ATC0');
def(5, 'HRNM HRAT ASV0');
def(7, 'AST0');
def(14, 'ATV2');
def('lenBytes', 'PTT2 PTCN PDS2');
def('lenWords', 'ATGV ATHV EFPR IFPR');
const PTIT_BYTES = 32;
const KEPT_AF = new Set(['AFF1', 'AFF2']);

/** Per pattern id, per frame (FSTR order), the extra tags of that frame. */
export function walkExtras(buffer: ArrayBuffer): Map<number, FrameExtra[]> {
  const v = new DataView(buffer);
  const out = new Map<number, FrameExtra[]>();
  let pos = 0x28;
  let frames: FrameExtra[] | null = null;
  let frame: FrameExtra | null = null;
  for (;;) {
    const tag = String.fromCharCode(v.getUint8(pos), v.getUint8(pos + 1), v.getUint8(pos + 2), v.getUint8(pos + 3));
    pos += 4;
    if (tag === '_END') return out;
    if (tag === 'PTIT') {
      pos += PTIT_BYTES;
      continue;
    }
    const shape = SHAPES[tag];
    if (shape === undefined) throw new Error(`walkExtras: unknown tag ${tag} at 0x${(pos - 4).toString(16)}`);
    const word = shape === 0 ? 0 : v.getInt32(pos, true);
    if (tag === 'PSTR') {
      frames = [];
      out.set(word, frames);
    } else if (tag === 'FSTR') {
      frame = { af: {} };
      frames!.push(frame);
    } else if (KEPT_AF.has(tag)) frame!.af[tag] = shape === 0 ? null : word;
    if (shape === 'lenBytes') pos += 4 + word;
    else if (shape === 'lenWords') pos += 4 + word * 4;
    else pos += shape * 4;
  }
}
