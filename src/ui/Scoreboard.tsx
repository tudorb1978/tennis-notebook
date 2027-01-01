import { useEffect, useState } from 'react';
import { Image, Text, View, useWindowDimensions } from 'react-native';
import type { MatchTiming } from '../domain/history.ts';
import { pointLabels, pointStakes, standaloneTieBreak } from '../domain/scoring.ts';
import type { MatchScore, Side } from '../domain/scoring.ts';
import { currentServer, persistentServerOrder } from '../application/matchCommands.ts';
import { pressureLabels, setTieBreakLabel } from '../reports/report.ts';
import type { MatchRecord } from '../storage/model.ts';
import { Icon } from './Icon.tsx';
import { Button, Card, PlayerBadge, playerBadgeColors, T, useContentWidth, useTheme } from './kit.tsx';
import { PointSavedConfirmation } from './PointSavedConfirmation.tsx';
import type { PointSavedSummary } from '../reports/pointSaved.ts';

function MatchClock({ playingMs, runningSinceMs, short }: { short: boolean; playingMs: number; runningSinceMs: number | null }) {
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
  const time = `${hours ? `${hours}:` : ''}${minutes}:${seconds}`;
  return <Text testID="match-clock" accessibilityLabel={`Playing time · ${time}`} style={{ color: c.courtSub, flexShrink: 0, textAlign: 'right', fontSize: 12, lineHeight: 19, fontVariant: ['tabular-nums'] }}>
    {short ? time : `Playing time · ${time}`}
  </Text>;
}

export function Scoreboard({ compact, tight, hideEvent, record, score, timing, awaitingServer, toggleServer, correctScore, onPause, showPointStakes, reportView, busy, savedPoint, onSavedPointDone }: {
  compact: boolean;
  tight: boolean;
  hideEvent: boolean;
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
  const standalone = standaloneTieBreak(record.format);
  const tieLabel = standalone ? 'Points' : 'MTB';
  for (const [i, result] of score.completedStages.entries()) {
    const label = reportView ? setTieBreakLabel(result) : '';
    columns.push({
      label: result.kind === 'set' ? `Set ${i + 1}` : tieLabel,
      values: (result.kind === 'set' ? result.games : result.points).map(String) as [string, string],
      large: !!standalone,
      ...(label ? { tieBreak: { label, winner: result.winner } } : {}),
    });
  }
  if (score.current) {
    if (score.current.phase === 'match-tie-break') columns.push({ label: tieLabel, values: pointLabels(score), large: true });
    else { columns.push({ label: `Set ${score.current.index + 1}`, values: score.current.games.map(String) as [string, string], large: false }); columns.push({ label: 'Points', values: pointLabels(score), large: true }); }
  }
  const overridden = record.draft.revisingPointId && !reportView
    ? record.draft.actualServer !== score.current?.server : persistentServerOrder(record, score.current?.server);
  const serving = score.status === 'in-progress' && !reportView && !awaitingServer
    ? currentServer(record, score.current!.server) : null;
  const stakes = showPointStakes ? pointStakes(score, serving ?? undefined).map(pressureLabels) : null;
  const tieStatus = standalone
    ? `To ${standalone.pointsToWin} · ${standalone.winBy === 1 ? 'Sudden death' : 'Two clear'}`
    : score.current?.phase !== 'game' ? 'Tie-break' : '';
  const status = serving !== null
    ? `${record.players[serving].name} serving${overridden ? ' · order switched' : ''}${tieStatus ? ' · ' + tieStatus : ''}`
    : score.winner !== null
      ? `${record.players[score.winner].name} wins${score.status === 'retired' ? ' by retirement' : ''}`
      : score.status === 'abandoned' ? 'Abandoned · no winner' : score.status === 'suspended' ? 'Match paused' : 'In progress';
  // Leave room for the player's name and two pressure labels even in a third set.
  const narrowSets = !reportView && width < 400 && columns.length >= 3 && fontScale <= 1.15;
  // Leave space for enlarged two-digit point scores and tie-break suffixes.
  const scoreWidth = (col: Column) => {
    const base = col.large ? 51 : col.tieBreak ? Math.max(35, 14 + col.tieBreak.label.length * 6) : narrowSets ? 24 : 35;
    return Math.max(base, Math.ceil((col.large ? 36 : col.tieBreak ? base : 23) * fontScale));
  };
  const shortStatus = serving === null ? '' : [
    overridden && 'Switched', !standalone && tieStatus, record.players[serving].name + ' serving', standalone && tieStatus,
  ].filter(Boolean).join(' · ');
  const scoreArea = columns.reduce((total, col) => total + scoreWidth(col) + 5, 12);
  const courtRight = Math.max((useContentWidth() - 220) / 2, scoreArea - 12);
  const inlineAlerts = record.mode !== 'score' && fontScale <= 1.15 && width / fontScale >= 320;
  const row = { flexDirection: 'row' as const, alignItems: 'center' as const, gap: 5 };

  const clock = timing && timing.playingMs !== null && <View style={row}>
    <Icon name="clock" size={14} color={c.courtSub} />
    <MatchClock short={hideEvent} playingMs={timing.playingMs} runningSinceMs={timing.runningSinceMs} />
  </View>;
  return <Card style={{ backgroundColor: c.court, borderColor: c.courtLine, paddingHorizontal: compact ? 9 : 12,
    paddingTop: tight ? 5 : compact ? 7 : 10, paddingBottom: onPause ? 0 : 8, gap: tight ? 2 : 4, overflow: 'hidden' }}>
    {/* Centre the court where possible, keeping the ball clear of the scores. */}
    <Image source={require('../../assets/court-watermark.png')} accessible={false} pointerEvents="none"
      style={{ position: 'absolute', width: 220, height: 140, right: courtRight,
        top: '50%', marginTop: -70, opacity: 0.11 }} />
    {!hideEvent && <View style={{ ...row, alignItems: reportView ? 'flex-start' : 'center', gap: 12 }}>
      <Text numberOfLines={reportView ? 3 : 1} style={{ color: c.courtInk, flex: 1, minWidth: 0, fontSize: 13, fontWeight: '600', lineHeight: 19 }}>
        {record.group || 'Singles'}
      </Text>
      {clock}
    </View>}
    <View style={{ ...row, justifyContent: 'flex-end', borderTopWidth: hideEvent ? 0 : 1, borderColor: c.courtLine, paddingTop: tight ? 0 : 5 }}>
      {hideEvent && clock}
      {serving !== null && <Text accessibilityLabel={status} numberOfLines={compact ? 1 : 2} style={{ color: overridden ? c.highlight : c.courtSub, fontWeight: '600',
        fontSize: 12, lineHeight: 16, flex: 1, minWidth: 0 }}>{compact ? shortStatus : status}</Text>}
      {columns.map((col, i) => <Text key={i} style={{
        width: scoreWidth(col), textAlign: 'center', color: col.large ? c.lime : c.courtSub, fontSize: 11,
        fontWeight: col.large ? '700' : '500',
      }}>{narrowSets ? col.label.replace('Set ', 'S') : col.label}</Text>)}
    </View>
    {([0, 1] as const).map(side => {
      const { backgroundColor, ink } = playerBadgeColors(c, side);
      const alerts = stakes?.[side] ?? [];
      return <View key={side} style={row}>
      <View style={{ ...row, flex: 1, minWidth: 0, paddingRight: 4 }}>
        {serving !== null && <View style={{ width: 16 }}>
        {serving === side && <Icon name="ball" size={16} color={backgroundColor} />}
      </View>}
        <PlayerBadge side={side} numberOfLines={compact ? 1 : 2} style={{ alignSelf: 'center' }}>{record.players[side].name}</PlayerBadge>
        {inlineAlerts && alerts.length > 0 && <Text testID={`point-stakes-${side}`} accessibilityLiveRegion="polite"
          accessibilityLabel={`${record.players[side].name} · ${alerts.join(' · ')}`}
          style={{ flexShrink: 0, color: backgroundColor, fontSize: 12, fontWeight: '700', lineHeight: 14 }}>
          {alerts.join('\n')}
        </Text>}
      </View>
      {columns.map((col, i) => {
        const tieBreak = col.tieBreak && col.tieBreak.winner !== side ? col.tieBreak.label : '';
        return <View key={i} style={{
          width: scoreWidth(col), minHeight: tight ? 29 : 34, justifyContent: 'center', borderRadius: 8,
          backgroundColor: col.large ? backgroundColor : 'transparent',
        }}>
          <Text numberOfLines={1} adjustsFontSizeToFit testID={`score-${side}-${i}`} accessibilityLabel={`${record.players[side].name}, ${col.label}, ${col.values[side]}${tieBreak}`} style={{
            textAlign: 'center', color: col.large ? ink : c.courtInk, fontSize: col.large ? (tight ? 23 : 26) : 20,
            fontWeight: col.large ? '700' : '500', fontVariant: ['tabular-nums'],
          }}>{col.values[side]}{tieBreak && <Text style={{ fontSize: 11 }}>{tieBreak}</Text>}</Text>
        </View>;
      })}
    </View>;
    })}
    {!inlineAlerts && stakes?.some(labels => labels.length > 0) && <View accessibilityLiveRegion="polite" style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 5, marginTop: 5 }}>
      {([0, 1] as const).map(side => {
        const { backgroundColor, ink } = playerBadgeColors(c, side);
        const alerts = stakes[side] ?? [];
        return alerts.length > 0 && <View key={side} style={{ maxWidth: '100%', backgroundColor, borderRadius: 7, paddingHorizontal: 8, paddingVertical: 2 }}>
        <Text testID={`point-stakes-${side}`} style={{ color: ink, fontSize: 12, lineHeight: 18, fontWeight: '700' }}>
          {[record.players[side].name, ...alerts].join(' · ')}
        </Text>
      </View>;
      })}
    </View>}
    {serving === null && !awaitingServer && <View style={{ ...row, marginTop: 3, borderTopWidth: 1, borderColor: c.courtLine, paddingTop: 7 }}>
      <Icon name={score.winner !== null ? 'award' : score.status === 'suspended' ? 'pause' : 'ball'} color={c.highlight} size={17} />
      <T small bold style={{ color: c.courtInk, flex: 1 }}>{status}</T>
    </View>}
    {onPause && <View style={{ ...row, marginTop: tight ? 0 : 2, borderTopWidth: 1, borderColor: c.courtLine, gap: 0 }}>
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
    {savedPoint && <PointSavedConfirmation key={savedPoint.id} compact={tight} summary={savedPoint.summary}
      names={[record.players[0].name, record.players[1].name]} onDone={() => onSavedPointDone(savedPoint.id)} />}
  </Card>;
}
