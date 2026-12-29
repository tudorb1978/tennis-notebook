import { playerBehaviourAnalysis } from '../reports/behaviourAnalysis.ts';
import { trendPeriods } from '../reports/trends.ts';
import { behaviourPatterns, initialBehaviour } from '../reports/behaviourPatterns.ts';
import { PlayerBehaviour } from './PlayerBehaviour.tsx';
import { PlayerInsights } from './PlayerInsights.tsx';
import { ReportInsights } from './ReportInsights.tsx';
import { initialInsights, reportInsights } from '../reports/playerInsights.ts';
import { PlayerSituations } from './Situations.tsx';
import { initialSituation } from '../reports/situations.ts';
import type { TrendSelection } from '../reports/trends.ts';
import { dates, PlayerTrends } from './PlayerTrends.tsx';
import { MatchReportStats } from './MatchReportStats.tsx';
import { useMemo, useState } from 'react';
import { View, useWindowDimensions } from 'react-native';
import { isMatchDate, localDate, monthsBefore } from '../domain/matchDates.ts';
import { performanceCountLabels, performanceNotice, playerPerformance } from '../reports/playerPerformance.ts';
import type { PerformanceFilters, PlayerPerformanceReport } from '../reports/playerPerformance.ts';
import type { MatchGroup } from '../storage/matchGroups.ts';
import type { MatchRecord, PlayerProfile } from '../storage/model.ts';
import { SectionTitle } from './ScreenTitle.tsx';
import { Icon } from './Icon.tsx';
import { Button, Card, Choices, Field, Heading, Notice, Row, Stack, T, useContentWidth, useTheme } from './kit.tsx';

const periods = [
  { value: 'all', label: 'All dates' }, { value: '1', label: 'Last month' },
  { value: '3', label: 'Last 3 months' }, { value: '6', label: 'Last 6 months' },
  { value: '12', label: 'Last 12 months' }, { value: 'custom', label: 'Custom period' },
] as const;
type Period = PerformanceFilters['period'];

export function PlayerPerformance({ players, matches, playerId, event, hasEvents, busy, onPlayer, onChooseEvent, onExport, onResult, returnFilters }: {
  players: readonly PlayerProfile[];
  matches: readonly MatchRecord[];
  playerId: string;
  event: MatchGroup | null;
  hasEvents: boolean;
  busy: boolean;
  onPlayer: (id: string) => void;
  onChooseEvent: () => void;
  onExport: (report: PlayerPerformanceReport) => void;
  onResult: (id: string, filters: PerformanceFilters) => void;
  returnFilters: PerformanceFilters | null;
}) {
  const c = useTheme();
  const width = useContentWidth();
  const { fontScale } = useWindowDimensions();
  const columns = width >= 900 && fontScale <= 1.3;
  const [trend, setTrend] = useState<TrendSelection>(returnFilters?.trend ?? { window: '10m', metricId: 'points', period: 'recent' });
  const [insights, setInsights] = useState(returnFilters?.insights ?? initialInsights);
  const [behaviour, setBehaviour] = useState(returnFilters?.behaviour ?? initialBehaviour);
  const [situation, setSituation] = useState(returnFilters?.situation ?? initialSituation);
  const [section, setSection] = useState(returnFilters?.behaviour ? 'behaviour' : returnFilters?.insights ? 'insights' : returnFilters?.trend ? 'trends' : returnFilters?.situation ? 'situations' : 'summary');
  const [filtersOpen, setFiltersOpen] = useState(returnFilters?.filtersOpen ?? !event);
  const [showMatches, setShowMatches] = useState(!!returnFilters && !returnFilters.trend && !returnFilters.insights && !returnFilters.eventFinding);
  const [period, setPeriod] = useState<Period>(returnFilters?.period ?? 'all');
  const today = localDate();
  const [customFrom, setCustomFrom] = useState(() => returnFilters?.customFrom ?? monthsBefore(today, 1));
  const [customTo, setCustomTo] = useState(returnFilters?.customTo ?? today);
  const from = period === 'all' ? '' : period === 'custom' ? customFrom.trim() : monthsBefore(today, Number(period));
  const to = period === 'all' ? '' : period === 'custom' ? customTo.trim() : today;
  const valid = period !== 'custom' || (isMatchDate(from) && isMatchDate(to) && from <= to);
  const name = players.find(player => player.id === playerId)?.name ?? 'Player';
  const dateRange = period === 'all' ? event?.dateLabel ?? 'All dates' : `${from} to ${to}`;
  const scope = `${event?.name ?? 'All events'} · ${dateRange}`;
  const summary = useMemo(() => {
    if ((!event && section !== 'summary') || !valid || !playerId) return null;
    // The event group already has the exact event identity and is ordered newest first.
    const included = (event?.matches ?? matches).filter(match => match.players[0].id === playerId &&
      (!from || match.date >= from) && (!to || match.date <= to));
    if (event) included.reverse();
    return {
      included,
      report: playerPerformance(included, name, scope, event?.name),
      findings: event ? reportInsights({ kind: 'event', matches: included }) : [],
    };
  }, [matches, playerId, event, section, from, to, valid, name, scope]);
  // The Behaviour tab uses completed matches in its own window. Keep the
  // exact entries so a date cutoff cannot add matches played on the same day.
  const windows = useMemo(() => {
    if (event || section !== 'behaviour') return null;
    const periods = trendPeriods(matches, playerId, behaviour.window);
    return periods && {
      recent: { ...behaviourPatterns(periods.recent), entries: periods.recent.entries },
      previous: { ...behaviourPatterns(periods.previous), entries: periods.previous.entries },
    };
  }, [matches, playerId, event, section, behaviour.window]);
  const selected = windows?.[behaviour.period];
  const report = summary?.report;
  const exportReport = () => {
    if (selected) {
      const label = behaviour.window === 'all' ? 'All' : behaviour.period === 'recent' ? 'Recent' : 'Previous';
      const stats = playerPerformance(selected.entries.map(e => e.match), name, label + ' completed matches · ' + dates(selected));
      onExport({ ...stats, behaviour: playerBehaviourAnalysis(selected) });
    } else if (summary) {
      const completed = trendPeriods(summary.included, playerId, 'all')?.recent;
      onExport(completed ? { ...summary.report, behaviour: playerBehaviourAnalysis(behaviourPatterns(completed)) } : summary.report);
    }
  };
  const notice = report && performanceNotice(report);
  const expanded = columns || filtersOpen;

  const participants = new Set(event?.matches.map(match => match.players[0].id));
  const eventPlayers = players.filter(player => participants.has(player.id));
  if (event && !playerId) {
    return <Stack>
      <Heading>Event stats</Heading>
      <Card>
        <SectionTitle icon="players" title={event.name} />
        <T muted>Choose a player to see their full event report.</T>
        {eventPlayers.map(player =>
          <Button key={player.id} disabled={busy} onPress={() => onPlayer(player.id)}>{player.name}</Button>)}
      </Card>
    </Stack>;
  }

  const selectPlayer = (id: string) => {
    setInsights({ window: insights.window, topic: insights.topic ?? 'all' });
    setSituation({ ...situation, page: 0 });
    setBehaviour({ ...initialBehaviour, window: behaviour.window });
    setTrend({ window: trend.window, metricId: trend.metricId, period: 'recent' });
    onPlayer(id);
  };
  const eventLabel = event ? `Event · ${event.name}` : 'Event · All events';

  return <Stack>
    <Row style={{ justifyContent: 'space-between' }}>
      <Heading>{event ? 'Event stats' : 'Player performance'}</Heading>
      {!!(report?.matchCount || selected?.observed) && <Button primary compact icon="download"
        testID={selected ? 'behaviour-pdf-export' : 'performance-pdf-export'} disabled={busy}
        label="PDF report" onPress={exportReport} style={{ paddingHorizontal: 8 }}>
        {width / fontScale < 350 ? 'PDF' : 'PDF report'}
      </Button>}
    </Row>
    {!event && <Row style={{ backgroundColor: c.soft, borderRadius: 16, padding: 4, gap: 4 }}>
      {(['Summary', 'Trends', 'Situations', 'Behaviour', 'Insights'] as const).map((title, i) =>
        <Button key={title} compact selected={section === title.toLowerCase()}
          {...(width / fontScale >= 610 ? { icon: (['report', 'chart', 'record', 'players', 'bolt'] as const)[i]! } : {})}
          style={{ flexGrow: 1, flexBasis: width / fontScale < 265 ? '45%' : width / fontScale < 440 ? '30%' : 0, minWidth: 0, paddingHorizontal: 3 }} onPress={() => setSection(title.toLowerCase())}>{title}</Button>)}
    </Row>}
    {!event && section === 'behaviour' ? <PlayerBehaviour players={players} data={windows} playerId={playerId} busy={busy}
      onPlayer={selectPlayer} selection={behaviour} onChange={setBehaviour}
      onOpen={id => onResult(id, { period, customFrom, customTo, filtersOpen, behaviour })} /> :
    !event && section === 'insights' ? <PlayerInsights players={players} matches={matches} playerId={playerId} busy={busy}
      onPlayer={selectPlayer} selection={insights} onChange={setInsights}
      onOpen={id => onResult(id, { period, customFrom, customTo, filtersOpen, insights })} /> :
    !event && section === 'situations' ? <PlayerSituations players={players} matches={matches} playerId={playerId} busy={busy}
      onPlayer={selectPlayer} selection={situation} onChange={setSituation}
      onOpen={id => onResult(id, { period, customFrom, customTo, filtersOpen, situation })} /> :
    !event && section === 'trends' ? <PlayerTrends players={players} matches={matches} playerId={playerId} busy={busy}
      onPlayer={selectPlayer} selection={trend} setSelection={setTrend}
      onOpen={(id, trend) => onResult(id, { period, customFrom, customTo, filtersOpen, trend })} /> :
    <View testID="player-report-columns" style={{ flexDirection: columns ? 'row' : 'column', alignItems: 'flex-start', gap: 16 }}>
      <View testID="player-report-filters" style={{ width: columns ? 300 : '100%', minWidth: 0 }}>
        <Card style={{ padding: 12 }}>
          {columns ? <SectionTitle icon="sliders" title="Report filters" /> :
            <Button quiet compact label={expanded ? 'Hide report filters' : 'Show report filters'}
              disabled={busy} onPress={() => setFiltersOpen(!filtersOpen)} style={{ paddingVertical: 0, minHeight: 44 }}>
              <Row style={{ flexWrap: 'nowrap' }}>
                <SectionTitle icon="sliders" title="Report filters" />
                <T small muted style={{ flex: 1, textAlign: 'right' }}>{expanded ? 'Hide' : name}</T>
                <View style={{ transform: [{ rotate: expanded ? '-90deg' : '90deg' }] }}>
                  <Icon name="chevron-right" color={c.sub} size={16} />
                </View>
              </Row>
            </Button>}
          {!expanded && eventPlayers.length > 1 && <Choices columns={2} value={playerId}
            options={eventPlayers.map(player => ({ value: player.id, label: player.name }))} onChange={selectPlayer} disabled={busy} />}
          {expanded && <>
            <Choices columns={2} label="Player" value={playerId} options={players.map(player => ({ value: player.id, label: player.name }))} onChange={selectPlayer} disabled={busy} />
            {hasEvents && <Button label={eventLabel} disabled={busy} onPress={onChooseEvent} style={{ backgroundColor: c.bg }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                <Icon name="calendar" size={17} color={c.accent} />
                <T small bold style={{ flex: 1, minWidth: 0 }}>{eventLabel}</T>
                <Icon name="chevron-right" size={16} color={c.sub} />
              </View>
            </Button>}
            <Choices<Period> columns={2} label="Period" value={period} options={periods} onChange={setPeriod} disabled={busy} />
            {period === 'custom' && <View style={{ gap: 10, borderTopWidth: 1, borderColor: c.line, paddingTop: 10 }}>
              <Field label="From (YYYY-MM-DD)" value={customFrom} onChange={setCustomFrom} maxLength={10} />
              <Field label="To (YYYY-MM-DD)" value={customTo} onChange={setCustomTo} maxLength={10} />
            </View>}
          </>}
        </Card>
      </View>
      <View testID="player-report-results" style={{ width: columns ? undefined : '100%', flex: columns ? 1 : undefined, minWidth: 0, gap: 14 }}>
        {!report ? <Notice>Enter valid dates with the start date on or before the end date.</Notice>
          : report.matchCount === 0 ? <Notice>No matches for this player in the selected event and period.</Notice>
          : <>
            <Card style={{ backgroundColor: c.court, borderColor: c.court, gap: 5 }}>
              <T small bold style={{ color: c.highlight }}>{report.name}</T>
              <T bold style={{ color: c.courtInk, fontSize: 20, lineHeight: 25 }}>{event?.name ?? 'All events'}</T>
              <T small style={{ color: c.courtSub }}>{dateRange}</T>
              <View style={{ borderTopWidth: 1, borderTopColor: c.courtLine, marginVertical: 6 }} />
              {performanceCountLabels(report).map((label, index) => <T key={label} small={index !== 0} bold={index === 0}
                style={{ color: index === 0 ? c.courtInk : c.courtSub, fontVariant: ['tabular-nums'] }}>{label}</T>)}
            </Card>
            {event && <ReportInsights scope="event" busy={busy} cards={summary.findings}
              initial={returnFilters?.eventFinding}
              onMatch={(id, eventFinding) => onResult(id, { period, customFrom, customTo, filtersOpen, eventFinding })} />}
            {report.results.length > 0 && <Card style={{ gap: 8, padding: 12 }}>
              <Button quiet compact disabled={busy} onPress={() => setShowMatches(!showMatches)}
                style={{ minHeight: 44, paddingVertical: 0 }} label={showMatches ? 'Hide match results' : 'Show match results'}>
                <Row style={{ justifyContent: 'space-between' }}>
                  <SectionTitle title="Match results" icon="court" />
                  <View style={{ transform: [{ rotate: showMatches ? '-90deg' : '90deg' }] }}>
                    <Icon name="chevron-right" color={c.sub} size={16} />
                  </View>
                </Row>
              </Button>
              {showMatches && report.results.map(result => <Button key={result.id} compact disabled={busy}
                testID={`event-result-${result.id}`} label={`Open match report against ${result.opponent}, ${result.date}, ${result.outcome}, ${result.score}`}
                onPress={() => onResult(result.id, { period, customFrom, customTo, filtersOpen })}
                style={{ padding: 11, backgroundColor: c.bg }}>
                <Row style={{ flexWrap: 'nowrap' }}>
                  <View style={{ flex: 1, gap: 4 }}>
                    <Row style={{ justifyContent: 'space-between', flexWrap: 'nowrap' }}>
                      <T bold style={{ flex: 1 }}>vs {result.opponent}</T>
                      <T small bold muted>{result.outcome}</T>
                    </Row>
                    <T bold style={{ fontVariant: ['tabular-nums'] }}>{result.score}</T>
                    <T small muted>{[result.date, result.round, result.points + (result.points === 1 ? ' point' : ' points')].filter(Boolean).join(' · ')}</T>
                  </View>
                  <Icon name="chevron-right" color={c.accent} size={17} />
                </Row>
              </Button>)}
            </Card>}
            {notice ? <Notice>{notice}</Notice> : null}
            <MatchReportStats title={event ? 'Event totals' : 'Player totals'} names={report.names} stats={report.stats} showPressure />
            {report.noteSummary.map(section => <Card key={section.title} style={{ gap: 7 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <Icon name="note" size={18} color={c.accent} />
                <T bold style={{ flex: 1, minWidth: 0 }}>{section.title}</T>
              </View>
              {section.lines.map(line => <T key={line} small>{line}</T>)}
            </Card>)}
          </>}
      </View>
    </View>}
  </Stack>;
}
