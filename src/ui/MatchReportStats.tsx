import { useState } from 'react';
import { errorTypes, type PointDetailStats } from '../domain/pointDetails.ts';
import { StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { pointDetailTables, coverageLabel, countRows, formattedRates, servePointTable, strokeMetrics, strokeRows } from '../reports/metrics.ts';
import type { PlayerStats, summarisePoints } from '../domain/points.ts';
import { pressurePointExplanation, pressurePointRows } from '../reports/report.ts';
import { SectionTitle } from './ScreenTitle.tsx';
import type { ReturnFilter } from '../domain/returns.ts';
import { returnCoverage, returnExplanation, returnFilters, returnReport, returnRows, strokeColumns, strokeExplanation } from '../reports/returns.ts';
import { Button, Card, Choices, T, useContentWidth, useTheme } from './kit.tsx';

const sides = [0, 1] as const;
type PlayerNames = readonly [string, string];
type MetricRow = { label: string; icon?: React.ReactNode; values: readonly (string | number)[]; leader?: 0 | 1 | null };

// A six-column table can split a two-digit count across lines at large
// system font sizes. Use the same data as labelled rows in that case.
function useStackedStats() {
  const { fontScale } = useWindowDimensions();
  const width = useContentWidth();
  return fontScale > 1.15 && width / fontScale < 290;
}

function PlayerHeading({ side, name, compact }: { side: (typeof sides)[number]; name: string; compact?: boolean }) {
  const { ink, header } = useTheme().reportPlayers[side];
  return <View style={[styles.column, styles.player, { backgroundColor: header }, compact && { paddingHorizontal: 1 }]}>
    <Text accessibilityLabel={name} numberOfLines={2} style={[styles.playerName, { color: ink }, compact && { fontSize: 12 }]}>{name}</Text>
  </View>;
}

export function SideBySideTable({ names, rows, label, player }: {
  names: PlayerNames; rows: readonly MetricRow[]; label: string;
  // Both columns describe the same player in a breakdown of their observations.
  player?: 0 | 1;
}) {
  return <MetricTable columns={sides.map(side => ({ name: names[side], side: player ?? side }))}
    rows={rows} label={label} prefix={player === undefined ? '' : label} />;
}

function MetricTable({ columns, rows, label, prefix }: {
  columns: { name: string; side: 0 | 1 }[]; rows: readonly MetricRow[]; label: string; prefix: string;
}) {
  const c = useTheme();
  const compact = columns.length > 2;
  const width = useContentWidth();
  const { fontScale } = useWindowDimensions();
  if (compact && width / fontScale < 315) {
    return <View style={[styles.frame, { borderColor: c.line }]}>
      {rows.map(({ label: metric, values }, i) => <View key={metric} style={{ padding: 10, gap: 4, backgroundColor: i % 2 ? c.bg : c.card }}>
        <T small bold>{metric}</T>
        {columns.map(({ name, side }, j) => <Text key={name} style={{ color: c.reportPlayers[side].ink }}
          accessibilityLabel={`${prefix}, ${name}, ${metric}: ${values[j] === '—' ? 'not recorded' : values[j]}`}>
          {name} · {values[j]}
        </Text>)}
      </View>)}
    </View>;
  }
  const metricStyle = [styles.metric, rows.some(row => row.icon) && { flex: 2 }];
  return <View style={[styles.frame, { borderColor: c.line }]}>
    <View style={[styles.row, { backgroundColor: c.court }]}>
      <T small bold style={[metricStyle, { color: c.courtInk }]}>{label}</T>
      {columns.map(({ name, side }, i) => <PlayerHeading key={i} side={side} name={name} compact={compact} />)}
    </View>
    {rows.map(({ label: metric, values, leader, icon }, index) => <View key={metric} style={[styles.row, styles.separator, { borderColor: c.line, backgroundColor: index % 2 ? c.bg : c.card }]}>
      {icon ? <View style={[metricStyle, { flexDirection: 'row', gap: 6, alignItems: 'center' }]}>
        {icon}<T small style={{ flex: 1 }}>{metric}</T>
      </View> : <T small style={metricStyle}>{metric}</T>}
      {columns.map(({ name, side: player }, side) => {
        const value = values[side];
        const { tint, ink, header } = c.reportPlayers[player];
        return <View key={side} style={[styles.column, styles.value, compact && { paddingHorizontal: 1 }, { backgroundColor: leader === side ? header : tint }]}>
          <Text accessibilityLabel={`${prefix ? prefix + ', ' : ''}${name}, ${metric}: ${value === '—' ? 'not recorded' : value}${leader === side ? ', leads' : ''}`}
            style={[styles.number, { color: ink }, compact && { fontSize: 12 }, leader === side && { fontWeight: '800' }]}>{value}</Text>
        </View>;
      })}
    </View>)}
  </View>;
}

function ReturnStats({ names, players }: { names: PlayerNames; players: readonly [PlayerStats, PlayerStats] }) {
  const [filter, setFilter] = useState<ReturnFilter>('all');
  const [expanded, setExpanded] = useState(false);
  const c = useTheme();
  if (!players.some(p => p.returnsObserved)) return null;
  const reports = players.map(returnReport);
  const groups = reports.map(report => report[filter]);
  const coverage = returnCoverage(reports, names, filter);
  const recorded = groups.some(g => g.total.attempts);
  return <View style={styles.section} testID="return-stats">
    <T bold>Returns</T>
    <Choices compact columns={3} options={returnFilters} value={filter} onChange={setFilter} />
    {recorded ? <>
      <MetricTable columns={sides.map(side => ({ name: names[side], side }))} label="Receiver" prefix="Returns"
        rows={returnRows(groups.map(g => g.total))} />
      <T small muted>{returnExplanation}</T>
    </> : <T small muted>No returns recorded for this serve.</T>}
    {!!coverage && <T small muted>{coverage}</T>}
    {recorded && <Button compact icon="racket" toggle selected={expanded} onPress={() => setExpanded(!expanded)}>
      {expanded ? 'Hide returns by stroke' : 'Show returns by stroke'}
    </Button>}
    {expanded && recorded && <>
      <T small muted>{strokeExplanation}</T>
      {sides.map(side => {
        const group = groups[side]!;
        if (!group.total.attempts) return null;
        const strokes = strokeColumns(group);
        return <View key={side} style={styles.section}>
          <T bold small style={{ color: c.reportPlayers[side].ink }}>{names[side]} returning</T>
          <MetricTable label="Stroke" prefix={names[side] + ' returning'}
            columns={strokes.map(({ name }) => ({ name, side }))}
            rows={returnRows(strokes.map(s => s.figures), group.total.attempts)} />
        </View>;
      })}
    </>}
  </View>;
}

function ShotTable({ names, players }: { names: PlayerNames; players: readonly [PlayerStats, PlayerStats] }) {
  const c = useTheme();
  const rows = strokeRows(players);
  const stacked = useStackedStats();
  if (stacked) {
    return <>{rows.map(({ stroke, label, values }) =>
      <View key={stroke} style={[styles.frame, { borderColor: c.line }]}>
        <T small bold style={{ padding: 8 }}>{label}</T>
        {sides.map(side => <View key={side} style={{ padding: 8, backgroundColor: c.reportPlayers[side].tint }}>
          <T small bold style={{ color: c.reportPlayers[side].ink }}>{names[side]}</T>
          {strokeMetrics.map(({ key, fullLabel }) =>
            <Text key={key} testID={`shot-${stroke}-${side}-${key}`}
              accessibilityLabel={`${names[side]}, ${label}, ${fullLabel}: ${values[side]![key]}`}
              style={{ color: c.ink, fontSize: 13, lineHeight: 19 }}>{fullLabel} · {values[side]![key]}</Text>)}
        </View>)}
      </View>)}</>;
  }
  return <View style={[styles.frame, { borderColor: c.line }]}>
    <View style={[styles.row, { backgroundColor: c.court }]}>
      <T small bold style={[styles.stroke, { color: c.courtInk }]}>Stroke</T>
      {sides.map(side => <PlayerHeading key={side} side={side} name={names[side]} />)}
    </View>
    <View style={[styles.row, { backgroundColor: c.bg }]}>
      <View style={styles.stroke} />
      {sides.map(side => <View key={side} style={[styles.column, styles.shotGroup, { backgroundColor: c.reportPlayers[side].header }]}>
        {strokeMetrics.map(({ key, label, fullLabel }) => <Text key={key} accessibilityLabel={fullLabel} style={[styles.shotCell, { color: c.reportPlayers[side].ink, fontSize: 10, fontWeight: '700' }]}>{label}</Text>)}
      </View>)}
    </View>
    {rows.map(({ stroke, label, values }, index) => {
      const isTotal = index === rows.length - 1;
      return <View key={stroke} style={[styles.row, styles.separator, { borderColor: c.line, backgroundColor: isTotal || index % 2 ? c.bg : c.card }]}>
        <T small bold={isTotal} style={styles.stroke}>{label}</T>
        {sides.map(side => <View key={side} style={[styles.column, styles.shotGroup, {
          backgroundColor: isTotal ? c.reportPlayers[side].header : c.reportPlayers[side].tint,
        }]}>
          {strokeMetrics.map(({ key, fullLabel }) => <Text key={key} accessibilityLabel={`${names[side]}, ${label}, ${fullLabel}: ${values[side]![key]}`}
            testID={`shot-${stroke}-${side}-${key}`} style={[styles.shotCell, { color: c.reportPlayers[side].ink, fontWeight: isTotal ? '700' : '500' }]}>{values[side]![key]}</Text>)}
        </View>)}
      </View>;
    })}
  </View>;
}

// Wider columns keep percentages and the full “Unknown” heading on one line.
const detailColumnWidths: Record<string, number> = { [errorTypes['complete-miss']]: 1.5, [errorTypes['lack-of-effort']]: 1.8, Share: 1.45, 'Win %': 1.25, Unknown: 1.95, Long: 1.26, Wide: 1.26, Net: 1.26 };

// Keep the stroke or serve label beside every count, even on a small phone.
function detailGroups(table: ReturnType<typeof pointDetailTables>[number], width: number) {
  const extended = table.columns.includes(errorTypes['complete-miss']) || table.columns.includes(errorTypes['lack-of-effort']);
  if (!extended || width >= 120 + 46 * table.columns.length) return [table];
  // The first three columns are the ball's direction. Split before the other types.
  return ([[0, 3], [3, table.columns.length]] as const).map(([from, to]) => ({
    ...table, columns: table.columns.slice(from, to),
    rows: table.rows.map(([label, ...values]) => [label!, ...values.slice(from, to)]),
  }));
}

export function PointDetailTables({ name, details, section }: {
  name: string; details: PointDetailStats; section?: 'serve' | 'other';
}) {
  const c = useTheme();
  const { width, fontScale } = useWindowDimensions();
  const narrow = width < 350;
  const available = useContentWidth() / fontScale;
  const stacked = useStackedStats();
  return <>{pointDetailTables(details, section).map(table => <View key={table.title} style={styles.section}>
    <T bold>{table.title}</T>
    <T small muted>{name} · {table.detail}</T>
    {(stacked ? [table] : detailGroups(table, available)).map(group =>
    <View key={group.columns[0]} style={[styles.frame, { borderColor: c.line }]}>
      {[[group.label, ...group.columns], ...group.rows].map(([label, ...values], index) => {
        if (stacked) {
          if (index === 0) return null;
          return <View key={label} style={{ padding: 10, gap: 4, backgroundColor: index % 2 ? c.bg : c.card }}>
            <T small bold>{label}</T>
            {values.map((value, i) => value !== '' && <T key={i} small>{group.columns[i]} · {value}</T>)}
          </View>;
        }
        const header = index === 0;
        const dense = table.footerRows === 2;
        const total = index > table.rows.length - table.footerRows;
        const percentages = String(label).includes('%');
        const ink = header ? c.courtInk : percentages ? c.accent : c.ink;
        const compact = percentages || (dense && header);
        // Keep the shot range intact when the label wraps on a narrow phone.
        const rowLabel = String(label).replace('–', '\u2060–\u2060');
        return <View key={label} style={[styles.row, { backgroundColor: header ? c.court : total ? c.soft : index % 2 ? c.card : c.bg }]}>
          <T small bold={header || total} style={[styles.metric, { flex: dense ? 2.1 : 2.4, color: ink }, dense && { paddingHorizontal: 4, minWidth: 63, fontSize: percentages ? 11 : 12 }]}>{rowLabel}</T>
          {values.map((value, i) => <Text key={i} accessible={value !== ''}
            accessibilityLabel={value === '' ? undefined : header ? String(value) : `${label}, ${group.columns[i]}: ${value}`}
            style={[styles.shotCell, { color: ink, fontWeight: header || total ? '700' : '500', alignSelf: 'center',
              fontSize: compact ? (narrow ? 10 : 11) : dense || header ? 12 : 13,
              paddingHorizontal: dense ? 0 : 1, letterSpacing: compact ? -0.25 : 0,
              flex: detailColumnWidths[group.columns[i]!] ?? 1 }]}>{value}</Text>)}
        </View>;
      })}
    </View>)}
    {table.footnote && <T small muted>{table.footnote}</T>}
  </View>)}</>;
}

export function MatchReportStats({ names, stats, title, pressureLink, showPressure = false }: {
  names: PlayerNames;
  stats: ReturnType<typeof summarisePoints>;
  title: string;
  showPressure?: boolean;
  pressureLink?: React.ReactNode;
}) {
  const c = useTheme();
  const { players, coverage } = stats;
  const stacked = useStackedStats();
  const ownShare = coverage.points ? Math.round(players[0].pointsWon / coverage.points * 100) : 0;
  const rows = [...countRows(players), ...formattedRates(players, '—')];
  const serves = servePointTable(names[0], players);
  const pressure = showPressure ? pressurePointRows(players) : [];

  return <Card style={{ gap: 14, padding: 12 }}>
    <SectionTitle icon="chart" title={title} />
    {coverage.points > 0 && <View style={{ gap: 8 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 6 }}>
        {sides.map(side => <View key={side} style={{ flex: 1, alignItems: side ? 'flex-end' : 'flex-start' }}>
          <Text numberOfLines={1} style={{ color: c.reportPlayers[side].ink, fontSize: 13, fontWeight: '600' }}>{names[side]}</Text>
          <Text accessibilityLabel={`${names[side]} won ${side === 0 ? ownShare : 100 - ownShare}% of recorded points`}
            style={{ color: c.reportPlayers[side].ink, fontWeight: '700', fontSize: 23, lineHeight: 28 }}>
            {side === 0 ? ownShare : 100 - ownShare}%
          </Text>
        </View>)}
      </View>
      <View style={{ flexDirection: 'row', height: 9, borderRadius: 5, overflow: 'hidden' }}>
        {sides.map(side => <View key={side} style={{ flex: players[side].pointsWon, backgroundColor: side === 0 ? '#69a144' : '#5285b7' }} />)}
      </View>
      <T small muted style={{ textAlign: 'center' }}>Share of recorded points won</T>
    </View>}
    <SideBySideTable names={names} rows={rows} label="Metric" />
    {coverage.points > 0 && <T small muted>{coverageLabel(stats)}</T>}
    {serves && <View style={styles.section}>
      <T bold>{serves.title}</T>
      <SideBySideTable names={serves.columns} rows={serves.rows} label="Serve" />
      <T small muted>{serves.detail}</T>
    </View>}
    <PointDetailTables name={names[0]} details={stats.details} section="serve" />
    <ReturnStats names={names} players={players} />
    {coverage.endings > 0 && <View style={styles.section}>
      <T bold>Shot breakdown</T>
      <ShotTable names={names} players={players} />
      {!stacked && <T small muted>W = winners · UFE = unforced errors · FE = forced errors</T>}
    </View>}
    {coverage.endings > 0 && <T small muted>Aces count as serve winners. Double faults count as unforced serve errors.</T>}
    <PointDetailTables name={names[0]} details={stats.details} section="other" />
    {pressure.length > 0 && <View style={styles.section}>
      <T bold>Pressure points</T>
      <SideBySideTable names={names} rows={pressure} label="Opportunity" />
      <T small muted>{pressurePointExplanation}</T>
      {pressureLink}
    </View>}
  </Card>;
}

const styles = StyleSheet.create({
  section: { gap: 8 },
  frame: { borderRadius: 12, borderWidth: 1, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'stretch' },
  separator: { borderTopWidth: StyleSheet.hairlineWidth },
  metric: { flex: 1.3, minWidth: 0, paddingVertical: 8, paddingHorizontal: 7, alignSelf: 'center' },
  column: { flex: 1, minWidth: 0 },
  player: { paddingHorizontal: 4, paddingVertical: 7, alignItems: 'center', justifyContent: 'center' },
  playerName: { fontSize: 13, lineHeight: 17, fontWeight: '700', textAlign: 'center' },
  value: { justifyContent: 'center', paddingVertical: 8, paddingHorizontal: 4 },
  number: { fontSize: 13, lineHeight: 19, fontWeight: '600', textAlign: 'center', fontVariant: ['tabular-nums'] },
  stroke: { flex: 0.82, minWidth: 0, paddingVertical: 6, paddingHorizontal: 6, alignSelf: 'center' },
  shotGroup: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 4 },
  shotCell: { flex: 1, minWidth: 0, paddingVertical: 7, paddingHorizontal: 1, fontSize: 13, textAlign: 'center', fontVariant: ['tabular-nums'] },
});
