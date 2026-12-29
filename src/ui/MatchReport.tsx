import type { BehaviourFocus } from '../reports/behaviourPatterns.ts';
import { BehaviourReport } from './BehaviourReport.tsx';
import { matchComparison } from '../reports/matchComparison.ts';
import { ReportInsights } from './ReportInsights.tsx';
import { reportInsights } from '../reports/playerInsights.ts';
import { MomentumChart } from './MomentumChart.tsx';
import { MatchSituations } from './Situations.tsx';
import type { SituationSelection } from '../reports/situations.ts';
import React, { useMemo, useState } from 'react';
import { Text, View, useWindowDimensions } from 'react-native';
import type { MatchProjection } from '../domain/history.ts';
import { buildPointByPoint, indexStage, type PointFilter } from '../reports/pointByPoint.ts';
import { pointNoteSummary } from '../reports/pointNotes.ts';
import { adjustmentSummary, timingLabels } from '../reports/report.ts';
import type { MatchRecord } from '../storage/model.ts';
import { Icon } from './Icon.tsx';
import { Button, Card, Divider, Eyebrow, Heading, Notice, Row, Stack, T, useContentWidth, useTheme } from './kit.tsx';
import { MatchReportPoints } from './MatchReportPoints.tsx';
import { MatchReportStats } from './MatchReportStats.tsx';

const sections = [
  { value: 'overview', label: 'Overview', icon: 'chart' },
  { value: 'sets', label: 'Set stats', icon: 'court' },
  { value: 'points', label: 'Points', icon: 'history' },
  { value: 'situations', label: 'Situations', icon: 'record' },
  { value: 'behaviour', label: 'Behaviour', icon: 'players' },
] as const;
type Section = typeof sections[number]['value'];

export function MatchReport({ record, projection, scoreboard, initialBehaviour, initialSituation, busy, onExportPDF, onExportCSV, onEditNotes, renderPointActions, scrollToTop }: {
  record: MatchRecord;
  initialBehaviour: BehaviourFocus | null;
  initialSituation: SituationSelection | undefined;
  projection: MatchProjection;
  scoreboard: React.ReactNode;
  busy: boolean;
  onExportPDF: (hasInsights: boolean) => void;
  onExportCSV: () => void;
  onEditNotes: () => void;
  renderPointActions: (entry: MatchProjection['pointEntries'][number]) => React.ReactNode;
  scrollToTop: () => void;
}) {
  const c = useTheme();
  const width = useContentWidth();
  const { fontScale } = useWindowDimensions();
  const columns = width >= 900 && fontScale <= 1.3;
  const [focus, setFocus] = useState(initialBehaviour);
  const [section, setSection] = useState<Section>(initialBehaviour ? 'behaviour' : initialSituation ? 'situations' : 'overview');
  const [filter, setFilter] = useState<PointFilter>('all');
  const [situation, setSituation] = useState(initialSituation);
  const [selected, selectStage] = useState(0);
  const multiSet = record.format.stages.length > 1;
  const [yourPlayer, opponent] = record.players;
  const yourName = yourPlayer.name;
  const opponentName = opponent.name;
  const names = useMemo(() => [yourName, opponentName] as const, [yourName, opponentName]);
  const stages = useMemo(() => buildPointByPoint(projection, names).map(indexStage), [projection, names]);
  const comparison = useMemo(() => matchComparison(projection, names), [projection, names]);
  const insights = useMemo(() => reportInsights({ kind: 'match', match: record, stages }), [record, stages]);
  const noteSummary = useMemo(() => pointNoteSummary(projection.points, names, false), [projection.points, names]);
  const hasBehaviour = useMemo(() => projection.periods.some(p => (p.end ?? projection.points.length) > p.start)
    || projection.points.some(p => p.observations?.incidents?.some(side => side.length)), [projection]);
  const tabs = sections.filter(item => (multiSet || item.value !== 'sets') && (hasBehaviour || item.value !== 'behaviour'));
  const tabWidth = width / fontScale;
  const basis = tabWidth >= tabs.length * 87 ? 0 : tabs.length === 5 && tabWidth >= 265 ? '30%' : '45%';
  const count = (choice: PointFilter) => stages.reduce((sum, stage) =>
    sum + stage.filtered[choice].length, 0);
  const notableCount = count('notable');
  const pressureCount = count('pressure');
  const matchNotes = record.matchNotes?.trim();
  const times = timingLabels(projection.timing);
  const details = [record.group, record.round, record.venue, record.surface, record.courtSetting, record.conditions].filter(Boolean).join(' · ');
  const switchSection = (next: Section, shortcut?: PointFilter) => {
    if (next === section) return;
    // The overview counts the whole match. Jump to the first matching set.
    if (shortcut) {
      setFilter(shortcut);
      selectStage(Math.max(0, stages.findIndex(stage => stage.filtered[shortcut].length > 0)));
    }
    setFocus(null);
    setSection(next);
    scrollToTop();
  };

  return <Stack>
    <Row style={{ justifyContent: 'space-between', flexWrap: width / fontScale < 300 ? 'wrap' : 'nowrap', alignItems: 'center' }}>
      <View style={{ flex: 1, minWidth: Math.min(width, 150 * fontScale), gap: 2 }}>
        <Heading>Match report</Heading>
      </View>
      <Button primary compact icon="download" style={{ paddingHorizontal: 10 }} testID="match-pdf-export" disabled={busy} onPress={() => onExportPDF(!!comparison || insights.length > 0)}>PDF report</Button>
    </Row>
    <View accessibilityRole="toolbar" accessibilityLabel="Match report sections" style={{
      flexDirection: 'row', flexWrap: 'wrap', gap: 4, padding: 4, borderRadius: 16, backgroundColor: '#e3ebe6',
    }}>
      {tabs
        .map(({ value, label, icon }) => <Button key={value} toggle compact {...(tabWidth >= tabs.length * 122 ? { icon } : {})} selected={section === value}
          testID={`match-report-${value}`} style={{ flexGrow: 1, flexBasis: basis, minWidth: 0, borderRadius: 12, borderColor: 'transparent', backgroundColor: section === value ? c.accent : 'transparent' }}
          onPress={() => switchSection(value)}>{label}</Button>)}
    </View>
    {section === 'overview' && scoreboard}
    {projection.adjustments.length > 0 && <Notice>{adjustmentSummary(projection)}</Notice>}
    {section === 'overview' && <ReportInsights scope="match" comparison={comparison} busy={busy} cards={insights}
      onSet={index => { selectStage(index); switchSection('sets'); }}
      onSituation={choice => { setSituation(choice); switchSection('situations'); }} />}
    {section === 'overview' && <MomentumChart names={names} stages={stages} />}
    {section === 'behaviour' ? <BehaviourReport initial={focus} projection={projection} names={names} stages={stages} /> :
    section === 'situations' ? <MatchSituations stages={stages} projection={projection} names={names} initial={situation} /> :
    section !== 'overview' ? <MatchReportPoints stages={stages} names={names} view={section}
      selected={selected} selectStage={selectStage} filter={filter} setFilter={setFilter}
      renderActions={number => {
        const entry = projection.pointEntries[number - 1];
        return entry ? renderPointActions(entry) : null;
      }}
      renderStats={(stats, title) => <MatchReportStats names={names} stats={stats} title={`${title} stats`} showPressure />}
    /> : <View testID="match-report-columns" style={{ flexDirection: columns ? 'row' : 'column', alignItems: 'flex-start', gap: 16 }}>
      <View testID="match-report-primary" style={{ width: columns ? undefined : '100%', flex: columns ? 1.3 : undefined, minWidth: 0 }}>
        <MatchReportStats title="Match stats" names={names} stats={projection.stats} showPressure
          pressureLink={pressureCount > 0 && <Button compact icon="record" onPress={() => switchSection('points', 'pressure')}>
            {`View pressure points (${pressureCount})`}
          </Button>} />
      </View>
      <View testID="match-report-secondary" style={{ width: columns ? undefined : '100%', flex: columns ? 1 : undefined, minWidth: 0, gap: 14 }}>
        <Card style={{ gap: 9 }}>
          <Row style={{ justifyContent: 'space-between' }}>
            <Row><Icon name="note" color={c.accent} /><T bold>Match notes</T></Row>
            <Button compact icon={matchNotes ? 'edit' : 'plus'} style={{ paddingHorizontal: 8 }} disabled={busy} onPress={onEditNotes}>
              {matchNotes ? 'Edit match notes' : 'Add match notes'}
            </Button>
          </Row>
          {matchNotes ? <T>{matchNotes}</T> : <T small muted>Add observations about the match as a whole.</T>}
        </Card>
        <Card style={{ gap: 12 }}>
          <Row>
            <View style={{ padding: 7, backgroundColor: c.soft, borderRadius: 8 }}>
              <Icon name="record" color={c.accent} size={16} />
            </View>
            <T bold>Point notes summary</T>
          </Row>
          {noteSummary.length ? noteSummary.map(({ title, lines }, i) => <React.Fragment key={title}>
            {i > 0 && <Divider />}
            <View style={{ gap: 4 }}>
              <T small bold>{title}</T>
              {lines.map(line => <T key={line} small muted>{line}</T>)}
            </View>
          </React.Fragment>) : <T small muted>Call summaries appear here. Rally lengths and unforced error types appear in the statistics.</T>}
          {notableCount > 0 && <Button compact icon="chevron-right" onPress={() => switchSection('points', 'notable')}>
            {`View notable points (${notableCount})`}
          </Button>}
        </Card>
        {hasBehaviour && <Button compact icon="players" onPress={() => switchSection('behaviour')}>View behaviour &amp; mindset</Button>}
        <Card style={{ gap: 9 }}>
          <Row><Icon name="calendar" color={c.accent} /><T bold>Match details</T></Row>
          <T small bold>{record.date} · {record.format.name}</T>
          {details ? <T small muted>{details}</T> : null}
          {times.length > 0 && <>
            <Divider />
            <Eyebrow>Match timing</Eyebrow>
            <Row style={{ columnGap: 14, rowGap: 2 }}>
              {times.map(time => <Text key={time} style={{ color: c.sub, fontSize: 13, lineHeight: 19, fontVariant: ['tabular-nums'] }}>{time}</Text>)}
            </Row>
          </>}
          <Button compact icon="download" style={{ alignSelf: 'flex-start', paddingHorizontal: 10 }} disabled={busy} onPress={onExportCSV}>Export points CSV</Button>
        </Card>
      </View>
    </View>}
  </Stack>;
}
