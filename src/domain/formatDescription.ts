import { standaloneTieBreak } from './scoring.ts';
import type { MatchFormat, StageRules, TieBreakRules } from './scoring.ts';

function tieBreak(rules: TieBreakRules) {
  const margin = rules.winBy === 1 ? '' : rules.winBy === 2 ? ', two clear' : `, ${rules.winBy} clear`;
  const cap = rules.cap === null ? '' : `, capped at ${rules.cap}`;
  return `to ${rules.pointsToWin}${margin}${cap}`;
}

function describeStage(stage: StageRules) {
  if (stage.kind === 'match-tie-break') return `Match tie-break ${tieBreak(stage.tieBreak)}.`;
  const deuce = stage.deuce === 'advantage' ? 'Advantage games.' : 'Deciding point at deuce.';
  const margin = stage.winBy > 1 ? `, win by ${stage.winBy}` : '';
  const end = stage.tieBreak
    ? `Tie-break at ${stage.tieBreakAt}–${stage.tieBreakAt} ${tieBreak(stage.tieBreak)}.`
    : 'No set tie-break.';
  return `First to ${stage.gamesToWin} games${margin}. ${deuce} ${end}`;
}

// An event may have kept an earlier version of a preset under its original ID.
export function describeFormat(format: MatchFormat) {
  const single = standaloneTieBreak(format);
  if (single && single.cap === null && (single.winBy === 1 || single.winBy === 2)) {
    const level = single.pointsToWin - 1;
    if (level === 0) return single.winBy === 1 ? 'The first point wins.' : 'The first player to lead by two points wins.';
    const margin = single.winBy === 2 ? 'Win by two.' : `At ${level}–${level}, the next point wins.`;
    return `First to ${single.pointsToWin} points. ${margin}`;
  }
  const stages = format.stages.map(describeStage);
  const first = stages[0]!;
  const last = stages.at(-1)!;
  const lets = format.serviceLet === 'play-on' ? ' Play on after a service let.' : '';
  if (stages.length === 1) return first + lets;
  if (stages.length === 3 && first === stages[1]) {
    if (first === last) return first + ' Play a full deciding set.' + lets;
    const decider = format.stages[2]!;
    if (decider.kind === 'match-tie-break') {
      return first + ' At one set each, play a match tie-break ' + tieBreak(decider.tieBreak) + '.' + lets;
    }
    return first + ' Deciding set · ' + last + lets;
  }
  return stages.map((stage, i) => `Stage ${i + 1} · ${stage}`).join(' ') + lets;
}
