/**
 * Packs solver results into data/flops.json.
 *   node scripts/import-flops.ts <folder with ps-<flop>.json files> <flop>...
 * The solver itself lives outside this repository.
 */
import { readFileSync, writeFileSync } from 'node:fs'

interface SolvedNode {
  actions: string[]
  hands: Record<string, { w: number; s: number[]; ev: number[] }>
}

const [folder, ...ids] = process.argv.slice(2)
if (!folder || ids.length === 0) throw new Error('Usage: node scripts/import-flops.ts <folder> <flop>...')

/** Percentages for all but the first action, and values in hundredths of a big blind, with folding at 0. */
function pack({ hands }: SolvedNode, withValues: boolean) {
  const most = Math.max(...Object.values(hands).map((h) => h.w))
  const kept = Object.entries(hands).filter(([, h]) => h.w >= most / 1000)
  const list = (of: (h: SolvedNode['hands'][string]) => number) => kept.map(([, h]) => Math.round(of(h))).join()
  return {
    hands: kept.map(([hand]) => hand).join(''),
    weight: list((h) => (h.w / most) * 1000),
    ...(withValues
      ? { call: list((h) => h.s[1]! * 100), raise: list((h) => h.s[2]! * 100), callValue: list((h) => h.ev[1]!), raiseValue: list((h) => h.ev[2]!) }
      : { bet: list((h) => h.s[1]! * 100) }),
  }
}

const flops = ids.map((id) => {
  const nodes = JSON.parse(readFileSync(`${folder}/ps-${id}.json`, 'utf8')) as Record<string, SolvedNode>
  const node = (name: string, actions: RegExp) => {
    const found = nodes[name]
    if (!found || !actions.test(found.actions.join())) throw new Error(`${id}: unexpected actions at ${name}: ${found?.actions.join()}`)
    return found
  }
  return {
    id,
    first: pack(node('btn_after_check', /^Check,Bet\(182\)$/), false),
    facing_bet: pack(node('bb_vs_bet', /^Fold,Call,Raise\(546\)$/), true),
    facing_raise: pack(node('btn_vs_raise', /^Fold,Call,Raise\(1638\)$/), true),
  }
})

const out = {
  version: 'flops-1',
  source: 'postflop-solver, to 0.3% of the pot. Button raises to 2.5bb with rfi_BTN, big blind calls with BB_vs_BTN_open. 100bb, no rake. Bets 33% flop, 66% turn, 75% river. Raises 3x.',
  flops,
}
writeFileSync('data/flops.json', JSON.stringify(out, null, 1) + '\n')
console.log(`${flops.length} flops, ${(JSON.stringify(out).length / 1024).toFixed(0)}KB`)
