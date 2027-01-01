import React from 'react';
import { FlatList, ScrollView, TextInput, Text, View, useWindowDimensions } from 'react-native';
import { matchSummary } from '../storage/validateHistory.ts';
import type { MatchScore } from '../domain/scoring.ts';
import { resultLabel, resultParts } from '../reports/report.ts';
import type { MatchGroup } from '../storage/matchGroups.ts';
import type { StartedMatchRecord, UnstartedMatchRecord, PlayerProfile } from '../storage/model.ts';
import { ScreenTitle, SectionTitle } from './ScreenTitle.tsx';
import type { PreMatchSetting } from '../application/navigation.ts';
import { PreMatchSettings } from './forms.tsx';
import { Icon } from './Icon.tsx';
import { Button, Card, Row, Stack, T, useContentWidth, useTheme } from './kit.tsx';

const statusLabels: Record<MatchScore['status'], string> = {
  'in-progress': 'In progress',
  suspended: 'Paused',
  completed: 'Completed',
  retired: 'Retirement',
  abandoned: 'Abandoned',
};

const welcomeFeatures = [
  { icon: 'record', title: 'Record live', detail: 'Keep score and note how each point ends.' },
  { icon: 'chart', title: 'See patterns', detail: 'Review serves, shots and pressure points.' },
  { icon: 'report', title: 'Share a report', detail: 'Send a match PDF to your coach.' },
] as const;

// Keep the event order intact. A newly saved match takes priority until
// opened, even when its scheduled date puts it far down the list.
function libraryShortcut(groups: readonly Pick<MatchGroup, 'matches'>[], createdId: string | null, showRecent: boolean) {
  let recent: StartedMatchRecord | undefined;
  for (const { matches } of groups) {
    for (const match of matches) {
      if (match.firstServer === null) {
        if (match.id === createdId) return match;
        continue;
      }
      if (!showRecent || (recent && match.updatedAt <= recent.updatedAt)) continue;
      const status = matchSummary(match).score.status;
      if (status === 'in-progress' || status === 'suspended') recent = match;
    }
  }
  return recent;
}

export function MatchLibrary({ groups, players, filter, search, setSearch, busy, available, incomplete, onFilter, onNewMatch, onAddToEvent, onPerformance, onOpenMatch, createdMatchId, onStart, onDetails, onNotes, onEditSettings, before, after }: {
  before: React.ReactNode;
  after: React.ReactNode;
  groups: readonly MatchGroup[];
  players: readonly PlayerProfile[];
  filter: string;
  search: string | null;
  setSearch: (value: string | null) => void;
  busy: boolean;
  available: boolean;
  incomplete: boolean;
  onFilter: (playerId: string) => void;
  onNewMatch: () => void;
  onAddToEvent: () => void;
  onPerformance: (group: MatchGroup | null, visiblePlayer?: string) => void;
  createdMatchId: string | null;
  onStart: (match: UnstartedMatchRecord) => void;
  onDetails: (match: UnstartedMatchRecord) => void;
  onEditSettings: (match: UnstartedMatchRecord, setting: PreMatchSetting) => void;
  onNotes: (match: UnstartedMatchRecord) => void;
  onOpenMatch: (id: string) => void;
}) {
  const c = useTheme();
  const width = useContentWidth();
  const { fontScale } = useWindowDimensions();
  const wide = width >= 540 && fontScale <= 1.2;
  const grid = width >= 800 && fontScale <= 1.3;
  const empty = !incomplete && groups.length === 0;
  const term = search?.trim().toLowerCase();
  const total = groups.reduce((count, group) => count + group.matches.length, 0);
  const visibleGroups = groups.map(group => ({
    group, matches: group.matches.filter(match => (filter === 'all' || match.players[0].id === filter)
      && (!term || [group.name, match.date, match.venue, ...match.players.map(p => p.name)].some(text => text.toLowerCase().includes(term)))),
  })).filter(group => group.matches.length > 0);
  const eventCount = groups.filter(group => group.named).length;
  const totals = [total === 1 ? '1 match' : total + ' matches', eventCount ? eventCount === 1 ? '1 event' : eventCount + ' events' : ''].filter(Boolean).join('  ·  ');
  const selectedPlayer = players.find(player => player.id === filter);
  const emptyMessage = incomplete ? 'No readable matches for this selection'
    : selectedPlayer ? `No matches recorded yet for ${selectedPlayer.name}` : 'No matches recorded yet';

  // Bound the first render even when an entire season belongs to one event.
  const rows = visibleGroups.flatMap(({ group, matches }) => {
    // Infer the player from all visible matches before splitting into grid rows.
    // The report itself must still cover the whole event.
    const player = matches[0]!.players[0].id;
    const visiblePlayer = player && matches.every(match => match.players[0].id === player) ? player : undefined;
    const items = [];
    const columns = grid ? 2 : 1;
    for (let i = 0; i < matches.length; i += columns) {
      items.push({ group, visiblePlayer, matches: matches.slice(i, i + columns), first: i === 0 });
    }
    return items;
  });
  const shortcut = search === null ? libraryShortcut(visibleGroups, createdMatchId, rows.length > 1) : undefined;
  const ready = shortcut?.firstServer === null ? shortcut : undefined;
  const current = shortcut?.firstServer !== null ? shortcut : undefined;
  const currentScore = current && matchSummary(current).score;
  const header = <Stack>
    {before}
    {ready ? <Card style={{ backgroundColor: c.court, borderColor: c.court, gap: 9 }}>
      <Row style={{ gap: 6 }}>
        <Icon name="check" size={17} color={c.lime} />
        <T small bold style={{ color: c.lime }}>Match saved</T>
        <T small style={{ color: c.courtSub, flex: 1, textAlign: 'right' }}>{ready.date}</T>
      </Row>
      <T bold style={{ color: c.courtInk, fontSize: 21, lineHeight: 26 }}>{ready.players[0].name} vs {ready.players[1].name}</T>
      {ready.group ? <T small style={{ color: c.courtSub }}>{ready.group}</T> : null}
      <PreMatchSettings dark record={ready} busy={busy} onEdit={onEditSettings} />
      <Button compact icon="record" label="Start saved match" disabled={busy} onPress={() => onStart(ready)}
        style={{ backgroundColor: c.lime, borderColor: c.lime }}>Start match</Button>
      <Row style={{ flexWrap: 'nowrap' }}>
        <Button compact icon="note" disabled={busy} onPress={() => onNotes(ready)}
          style={{ flex: 1 }}>{ready.matchNotes?.trim() ? 'Edit match notes' : 'Add match notes'}</Button>
        <Button compact icon="sliders" label="Edit saved match details" disabled={busy} onPress={() => onDetails(ready)}
          style={{ flex: 1 }}>Details</Button>
      </Row>
    </Card> : <ScreenTitle label={empty ? 'Courtside companion' : 'Match library'} title="Your tennis notebook" welcome={empty}
      detail={empty ? 'Keep score, track shots and share a report after play.' : totals} />}
    {!ready && current && currentScore && <Button testID="recent-match" disabled={busy} onPress={() => onOpenMatch(current.id)}
      label={`Open recent match, ${current.players[0].name} vs ${current.players[1].name}`}
      style={{ paddingVertical: 9, backgroundColor: c.soft }}>
      <Row style={{ flexWrap: 'nowrap' }}>
        <Icon name={currentScore.status === 'suspended' ? 'pause' : 'record'} color={c.accent} />
        <View style={{ flex: 1 }}>
          <T small bold style={{ color: c.accent }}>{currentScore.status === 'suspended' ? 'Paused' : 'In progress'} · {current.date}</T>
          <T bold>{current.players[0].name} vs {current.players[1].name}</T>
        </View>
        <T bold style={{ maxWidth: '36%' }}>{resultLabel(currentScore)}</T>
        <Icon name="chevron-right" size={16} color={c.accent} />
      </Row>
    </Button>}
    {empty ? <Button primary icon="plus" testID="new-match" disabled={busy || !available} onPress={onNewMatch}
      style={{ minHeight: 58, borderRadius: 16 }}>
      Start recording your first match
    </Button> : <View style={{ flexDirection: 'row', alignItems: 'stretch', gap: 9 }}>
      <Button primary icon="plus" style={{ flex: 1, minWidth: 0, paddingHorizontal: 6, minHeight: 54 }} testID="new-match"
        label="New match & event" disabled={busy || !available} onPress={onNewMatch}>New match</Button>
      {eventCount > 0 && <Button icon="calendar" style={{ flex: 1, minWidth: 0, paddingHorizontal: 6 }} label="Add match to event"
        disabled={busy} onPress={onAddToEvent}>Add to event</Button>}
    </View>}
    <Card style={{ padding: 12, paddingTop: 8, gap: 7 }}>
      <Row style={{ justifyContent: 'space-between', gap: 3 }}>
        <SectionTitle title="Match history" icon="history" />
        {players.length > 0 && <Button quiet compact icon="chart" label="Player performance" disabled={busy} onPress={() => onPerformance(null)}>Performance</Button>}
      </Row>
      {players.length > 0 && <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 5 }}>
        <Row style={{ flex: 1, gap: 5 }}>
          {[{ id: 'all', name: 'All players' }, ...players].map(player =>
            <Button key={player.id} compact toggle selected={filter === player.id} label={player.name}
              style={{ flexGrow: 1, maxWidth: '100%', paddingHorizontal: 5, borderRadius: 14 }}
              onPress={() => onFilter(player.id)}>{player.id === 'all' ? 'All' : player.name}</Button>)}
        </Row>
        {!empty && <Button label={search === null ? 'Search matches' : 'Close search'} testID="library-search" compact
          style={{ alignItems: 'center', backgroundColor: c.soft, borderColor: c.soft }}
          onPress={() => setSearch(search === null ? '' : null)}>
          <Icon name={search === null ? 'search' : 'close'} color={c.accent} size={21} />
        </Button>}
      </View>}
      {search !== null && <TextInput autoFocus={!search} value={search} onChangeText={setSearch} accessibilityLabel="Search matches"
        placeholder="Player, event, venue or date" placeholderTextColor={c.sub} autoCorrect={false} returnKeyType="search"
        style={{ fontSize: 16, color: c.ink, minHeight: 48, borderWidth: 1, borderRadius: 12, borderColor: c.accent, paddingHorizontal: 12 }} />}
      {!rows.length && (term ? <T small muted>No matches found. Try another search.</T> :
        <Button label={`${emptyMessage}. Start a new match`} disabled={busy || !available}
          onPress={onNewMatch} style={{ backgroundColor: c.bg, paddingHorizontal: 12, minHeight: 65, borderStyle: 'dashed', borderColor: '#a1b8ab' }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <View style={{ width: 33, height: 33, borderRadius: 17, backgroundColor: c.lime, alignItems: 'center', justifyContent: 'center' }}>
              <Icon name="plus" color={c.accent} size={19} />
            </View>
            <T small bold style={{ flex: 1 }}>{emptyMessage}</T>
            <Icon name="arrow" color={c.accent} />
          </View>
        </Button>)}
    </Card>
    {empty && <Card style={{ gap: 14, padding: 17 }}>
      <T bold>From first point to final report</T>
      <View style={{ flexDirection: wide ? 'row' : 'column', gap: wide ? 14 : 12 }}>
        {welcomeFeatures.map(({ icon, title, detail }) => <View key={title} style={{
          flex: wide ? 1 : undefined, minWidth: 0, flexDirection: wide ? 'column' : 'row', alignItems: 'flex-start', gap: 9,
        }}>
          <View style={{ width: 36, height: 36, borderRadius: 11, alignItems: 'center', justifyContent: 'center', backgroundColor: c.soft }}>
            <Icon name={icon} color={c.accent} size={18} />
          </View>
          <View style={{ flex: wide ? undefined : 1, minWidth: 0, gap: 2 }}>
            <T small bold>{title}</T>
            <T small muted>{detail}</T>
          </View>
        </View>)}
      </View>
    </Card>}
  </Stack>;

  function renderRow({ group, visiblePlayer, matches, first }: typeof rows[number]) {
    return <View key={matches[0]!.id} style={{ gap: 7, marginTop: first ? 16 : 7 }}>
      {first && <Row style={{ justifyContent: 'space-between', flexWrap: 'nowrap', paddingHorizontal: 3 }}>
        <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
            <Icon name="calendar" size={14} color={c.sub} />
            <T small muted style={{ flexShrink: 1, fontSize: 12 }}>{group.dateLabel}</T>
          </View>
          <T bold style={{ fontSize: 17, lineHeight: 21, letterSpacing: -0.3 }}>{group.name}</T>
        </View>
        {group.named && <Button compact icon="chart" label="Event performance" style={{ paddingHorizontal: 9 }}
          disabled={busy} onPress={() => onPerformance(group, visiblePlayer)}>Event stats</Button>}
      </Row>}
      <View testID={first ? `match-grid-${group.key}` : undefined} style={{ flexDirection: 'row', alignItems: 'stretch', gap: 10 }}>
        {matches.map(match => {
          const summary = match.firstServer === null ? null : matchSummary(match);
          const live = summary?.score.status === 'in-progress';
          const won = summary?.score.winner === 0;
          const finished = summary?.score.status === 'completed';
          const title = `${match.players[0].name} vs ${match.players[1].name}`;
          const result = summary ? resultLabel(summary.score) : null;
          const pointCount = summary?.pointCount;
          const status = summary ? statusLabels[summary.score.status] : 'Not started';
          return <Button key={match.id} testID={`match-card-${match.id}`} label={result ? `${title}, ${status}, ${result}` : `${title}, ${status}`} disabled={busy} onPress={() => onOpenMatch(match.id)}
            style={{ width: grid ? (width - 10) / 2 : '100%', borderRadius: 16, paddingHorizontal: 13, paddingVertical: 12, gap: 7 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <T bold style={{ flex: 1, fontSize: 16, lineHeight: 21, letterSpacing: -0.25 }}>{title}</T>
              <View style={{ backgroundColor: finished ? (won ? c.lime : c.reportPlayers[1].header) : live ? c.soft : '#f4f0e5',
                borderRadius: 7, paddingHorizontal: 8, paddingVertical: 4 }}>
                <T small bold style={{ fontSize: 12, lineHeight: 16, color: finished ? (won ? c.limeInk : c.reportPlayers[1].ink) : live ? c.accent : '#735422' }}>
                  {finished ? won ? 'Won' : 'Lost' : status}
                </T>
              </View>
              <Icon name="chevron-right" size={16} color={c.sub} />
            </View>
            {summary && <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: 13 }}>
              {resultParts(summary.score).map(({ score, setTieBreak }, index) =>
                <Text key={index} style={{ color: c.ink, fontSize: 22, fontWeight: '700', lineHeight: 26, letterSpacing: -0.5, fontVariant: ['tabular-nums'] }}>
                  {score}{setTieBreak && <Text style={{ fontSize: 13 }}>{setTieBreak}</Text>}
                </Text>)}
            </View>}
            <T small muted style={{ fontSize: 12, lineHeight: 16 }}>
              {[match.date, match.round, pointCount === undefined ? '' : pointCount + (pointCount === 1 ? ' recorded point' : ' recorded points')].filter(Boolean).join('  ·  ')}
            </T>
          </Button>;
        })}
      </View>
    </View>;
  }

  const padding = { paddingTop: 10, paddingBottom: 28 };
  const footer = after ? <View style={{ marginTop: 16 }}>{after}</View> : undefined;
  // Keep the same scroll container while filtering so the search field retains focus.
  if (total <= 12) {
    return <ScrollView keyboardShouldPersistTaps="handled" testID="library-list" contentContainerStyle={padding}>
      {header}
      {rows.map(renderRow)}
      {footer}
    </ScrollView>;
  }

  return <FlatList
    keyboardShouldPersistTaps="handled" testID="library-list"
    data={rows}
    initialNumToRender={8}
    maxToRenderPerBatch={8}
    windowSize={7}
    keyExtractor={row => row.matches[0]!.id}
    contentContainerStyle={padding}
    ListHeaderComponent={header}
    ListFooterComponent={footer}
    renderItem={({ item }) => renderRow(item)}
  />;
}
