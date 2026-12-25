import { useEffect, useState } from 'react';
import { Image, Text, View, useWindowDimensions } from 'react-native';
import type { MatchTiming } from '../domain/history.ts';
import { pointLabels, pointStakes } from '../domain/scoring.ts';
import type { MatchScore, PointStake, Side } from '../domain/scoring.ts';
import { currentServer, persistentServerOrder } from '../application/matchCommands.ts';
import { setTieBreakLabel } from '../reports/report.ts';
import type { MatchRecord } from '../storage/model.ts';
import { Icon } from './Icon.tsx';
import { Button, Card, PlayerBadge, playerBadgeColors, T, useContentWidth, useTheme } from './kit.tsx';
import { PointSavedConfirmation } from './PointSavedConfirmation.tsx';
import type { PointSavedSummary } from '../reports/pointSaved.ts';

const stakeLabels: Record<PointStake, string> = { match: 'Match point', set: 'Set point', break: 'Break point' };

function MatchClock({ playingMs, runningSinceMs }: { playingMs: number; runningSinceMs: number | null }) {
  const c = useTheme();
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (runningSinceMs === null) return;
    setNow(Date.now());
    const tick = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(tick);
  }, [runningSinceMs]);

  const elapsedMs = playingMs + (runningSinceMs === null ? 0 : Math.max(0, now - runningSinceMs));
  const totalSeconds = Math.floor(elapsedMs / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = String(Math.floor(totalSeconds / 60) % 60).padStart(2, '0');
  const seconds = String(totalSeconds % 60).padStart(2, '0');
  return <Text testID="match-clock" style={{ color: c.courtSub, flexShrink: 0, textAlign: 'right', fontSize: 12, lineHeight: 19, fontVariant: ['tabular-nums'] }}>
    {`Playing time · ${hours ? `${hours}:` : ''}${minutes}:${seconds}`}
  </Text>;
}

export function Scoreboard({ record, score, timing, awaitingServer, toggleServer, correctScore, onPause, showPointStakes, reportView, busy, savedPoint, onSavedPointDone }: {
  record: MatchRecord;
  score: MatchScore;
  timing: MatchTiming | null;
  toggleServer: (() => void) | undefined;
  correctScore: (() => void) | undefined;
  onPause?: (() => void) | undefined;
  awaitingServer: boolean;
  showPointStakes: boolean;
  reportView: boolean;
  busy: boolean;
  savedPoint: { id: string; summary: PointSavedSummary } | null;
  onSavedPointDone: (id: string) => void;
}) {
  type Column = { label: string; values: readonly [string, string]; large: boolean; tieBreak?: { label: string; winner: Side } };
  const { width, fontScale } = useWindowDimensions();
  const showControlIcons = width >= 375 && fontScale <= 1.1;
  const c = useTheme(); const columns: Column[] = [];
  for (const [i, result] of score.completedStages.entries()) {
    const label = reportView ? setTieBreakLabel(result) : '';
    columns.push({
      label: result.kind === 'set' ? `Set ${i + 1}` : 'MTB',
      values: (result.kind === 'set' ? result.games : result.points).map(String) as [string, string],
      large: false,
      ...(label ? { tieBreak: { label, winner: result.winner } } : {}),
    });
  }
  if (score.current) {
    if (score.current.phase === 'match-tie-break') columns.push({ label: 'MTB', values: pointLabels(score), large: true });
    else { columns.push({ label: `Set ${score.current.index + 1}`, values: score.current.games.map(String) as [string, string], large: false }); columns.push({ label: 'Points', values: pointLabels(score), large: true }); }
  }
  const overridden = persistentServerOrder(record, score.current?.server);
  const serving = score.status === 'in-progress' && !reportView && !awaitingServer
    ? currentServer(record, score.current!.server) : null;
  const stakes = showPointStakes ? pointStakes(score, serving ?? undefined) : null;
  const status = serving !== null
    ? `${record.players[serving].name} serving${overridden ? ' · order switched' : ''}${score.current!.phase !== 'game' ? ' · tie-break' : ''}`
    : score.winner !== null
      ? `${record.players[score.winner].name} wins${score.status === 'retired' ? ' by retirement' : ''}`
      : score.status === 'abandoned' ? 'Abandoned · no winner' : score.status === 'suspended' ? 'Match paused' : 'In progress';
  const scoreWidth = (col: Column) => col.large ? 51 : col.tieBreak ? Math.max(35, 14 + col.tieBreak.label.length * 6) : 35;
  const scoreArea = columns.reduce((total, col) => total + scoreWidth(col) + 5, 12);
  const courtRight = Math.max((useContentWidth() - 220) / 2, scoreArea - 12);
  const row = { flexDirection: 'row' as const, alignItems: 'center' as const, gap: 5 };

  return <Card style={{ backgroundColor: c.court, borderColor: c.courtLine, paddingHorizontal: 12, paddingTop: 10, paddingBottom: onPause ? 0 : 8, gap: 4, overflow: 'hidden' }}>
    {/* Centre the court where possible, keeping the ball clear of the scores. */}
    <Image source={require('../../assets/court-watermark.png')} accessible={false} pointerEvents="none"
      style={{ position: 'absolute', width: 220, height: 140, right: courtRight,
        top: '50%', marginTop: -70, opacity: 0.11 }} />
    <View style={{ ...row, alignItems: reportView ? 'flex-start' : 'center', gap: 12 }}>
      <Text numberOfLines={reportView ? 3 : 1} style={{ color: c.courtInk, flex: 1, minWidth: 0, fontSize: 13, fontWeight: '600', lineHeight: 19 }}>
        {record.group || 'Singles'}
      </Text>
      {timing && timing.playingMs !== null && <View style={row}>
        <Icon name="clock" size={14} color={c.courtSub} />
        <MatchClock playingMs={timing.playingMs} runningSinceMs={timing.runningSinceMs} />
      </View>}
    </View>
    <View style={{ ...row, justifyContent: 'flex-end', borderTopWidth: 1, borderColor: c.courtLine, paddingTop: 5 }}>
      {serving !== null && <Text numberOfLines={2} style={{ color: overridden ? c.highlight : c.courtSub, fontWeight: '600',
        fontSize: 12, lineHeight: 16, flex: 1, minWidth: 0 }}>{status}</Text>}
      {columns.map((col, i) => <Text key={i} style={{
        width: scoreWidth(col), textAlign: 'center', color: col.large ? c.lime : c.courtSub, fontSize: 11,
        fontWeight: col.large ? '700' : '500',
      }}>{col.label}</Text>)}
    </View>
    {([0, 1] as const).map(side => {
      const { backgroundColor, ink } = playerBadgeColors(c, side);
      return <View key={side} style={row}>
      <View style={{ ...row, flex: 1, minWidth: 0, paddingRight: 4 }}>
        {serving !== null && <View style={{ width: 16 }}>
        {serving === side && <Icon name="ball" size={16} color={backgroundColor} />}
      </View>}
        <PlayerBadge side={side} numberOfLines={2} style={{ alignSelf: 'center' }}>{record.players[side].name}</PlayerBadge>
      </View>
      {columns.map((col, i) => {
        const tieBreak = col.tieBreak && col.tieBreak.winner !== side ? col.tieBreak.label : '';
        return <View key={i} style={{
          width: scoreWidth(col), minHeight: 34, justifyContent: 'center', borderRadius: 8,
          backgroundColor: col.large ? backgroundColor : 'transparent',
        }}>
          <Text testID={`score-${side}-${i}`} accessibilityLabel={`${record.players[side].name}, ${col.label}, ${col.values[side]}${tieBreak}`} style={{
            textAlign: 'center', color: col.large ? ink : c.courtInk, fontSize: col.large ? 26 : 20,
            fontWeight: col.large ? '700' : '500', fontVariant: ['tabular-nums'],
          }}>{col.values[side]}{tieBreak && <Text style={{ fontSize: 11 }}>{tieBreak}</Text>}</Text>
        </View>;
      })}
    </View>;
    })}
    {stakes?.some(labels => labels.length > 0) && <View accessibilityLiveRegion="polite" style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 5, marginTop: 5 }}>
      {([0, 1] as const).map(side => {
        const { backgroundColor, ink } = playerBadgeColors(c, side);
        return stakes[side].length > 0 && <View key={side} style={{ maxWidth: '100%', backgroundColor, borderRadius: 7, paddingHorizontal: 8, paddingVertical: 2 }}>
        <Text testID={`point-stakes-${side}`} style={{ color: ink, fontSize: 12, lineHeight: 18, fontWeight: '700' }}>
          {[record.players[side].name, ...stakes[side].filter(stake => stake !== 'set' || !stakes[side].includes('match')).map(stake => stakeLabels[stake])].join(' · ')}
        </Text>
      </View>;
      })}
    </View>}
    {serving === null && !awaitingServer && <View style={{ ...row, marginTop: 3, borderTopWidth: 1, borderColor: c.courtLine, paddingTop: 7 }}>
      <Icon name={score.winner !== null ? 'award' : score.status === 'suspended' ? 'pause' : 'ball'} color={c.highlight} size={17} />
      <T small bold style={{ color: c.courtInk, flex: 1 }}>{status}</T>
    </View>}
    {onPause && <View style={{ ...row, marginTop: 2, borderTopWidth: 1, borderColor: c.courtLine, gap: 0 }}>
      {toggleServer && <Button quiet compact testID="toggle-point-server" disabled={busy} onPress={toggleServer}
        label={overridden ? 'Switch server back to the original order' : 'Switch server for the rest of the match'}
        style={{ flex: 1.25, paddingHorizontal: 0 }}>
        <View style={{ ...row, justifyContent: 'center' }}>
          {showControlIcons && <Icon name="swap" size={16} color={overridden ? c.highlight : c.courtInk} />}
          <T small style={{ color: overridden ? c.highlight : c.courtInk, textAlign: 'center', flexShrink: 1 }}>Switch server</T>
        </View>
      </Button>}
      {correctScore && <Button quiet compact label="Adjust score" disabled={busy} onPress={correctScore}
        style={{ flex: 1.25, paddingHorizontal: 0 }}>
        <View style={{ ...row, justifyContent: 'center' }}>
          {showControlIcons && <Icon name="edit" size={15} color={c.courtInk} />}
          <T small style={{ color: c.courtInk, textAlign: 'center', flexShrink: 1 }}>Adjust score</T>
        </View>
      </Button>}
      {onPause && <Button quiet compact label="Pause" disabled={busy} onPress={onPause}
        style={{ flex: 0.85, paddingHorizontal: 0 }}>
        <View style={{ ...row, justifyContent: 'center' }}>
          {showControlIcons && <Icon name="pause" size={15} color={c.courtInk} />}
          <T small style={{ color: c.courtInk, textAlign: 'center', flexShrink: 1 }}>Pause</T>
        </View>
      </Button>}
    </View>}
    {savedPoint && <PointSavedConfirmation key={savedPoint.id} summary={savedPoint.summary}
      names={[record.players[0].name, record.players[1].name]} onDone={() => onSavedPointDone(savedPoint.id)} />}
  </Card>;
}
