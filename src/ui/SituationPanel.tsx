import { useMemo, useState } from 'react';
import { Modal, ScrollView, Text, View, useWindowDimensions } from 'react-native';
import { analyseSituations, pressure, recovery, type SituationSelection } from '../reports/situations.ts';
import { percent, rateLabel } from '../reports/trends.ts';
import type { Sample } from '../reports/trendMetrics.ts';
import { Button, Card, Checkbox, Choices, Divider, Eyebrow, Row, Stack, T, useContentWidth, useLayout, useTheme } from './kit.tsx';
import { Icon } from './Icon.tsx';

type Analysis = ReturnType<typeof analyseSituations>;
type Change = (value: Partial<SituationSelection>) => void;
const modes = [{ value: 'recovery', label: 'Recovery' }, { value: 'pressure', label: 'Pressure' }] as const;

function referenceLabel({ view, trigger, context }: SituationSelection) {
  if (view === 'recovery') return recovery[trigger].compare;
  if (context === 'stakes') return 'Non-pressure points';
  if (context === 'breakChance') return 'Other return points';
  if (context === 'servingForSet' || context === 'servingForMatch' || context === 'breakFaced') return 'Other service points';
  return 'Other points';
}

function Comparison({ label, subject, selected, reference, other, main = false }: {
  label: string; subject: string; selected: Sample; reference: string; other: Sample; main?: boolean;
}) {
  const c = useTheme();
  const a = percent(selected);
  const b = percent(other);
  const delta = a === null || b === null ? null : Math.round((a - b) * 10) / 10;
  return <View style={{ gap: 7 }}>
    <T bold small={!main} style={{ color: main ? c.courtInk : c.ink }}>{label}</T>
    {([selected, other] as const).map((sample, i) => {
      const color = main ? i ? c.courtSub : c.highlight : i ? c.sub : c.accent;
      return <View key={i} style={{ gap: 4 }}>
        <Row style={{ justifyContent: 'space-between', flexWrap: 'nowrap' }}>
          <T small style={{ flex: 1, color }}>{i ? reference : subject}{sample.total ? ` · ${sample.count}/${sample.total}` : ''}</T>
          <Text style={{ color, fontSize: main && !i ? 24 : 15, fontWeight: '700', fontVariant: ['tabular-nums'] }}>{rateLabel(percent(sample))}</Text>
        </Row>
        <View style={{ height: main ? 7 : 4, borderRadius: 4, backgroundColor: main ? c.courtLine : c.soft }}>
          <View style={{ flex: 1, borderRadius: 4, backgroundColor: color, width: `${percent(sample) ?? 0}%` }} />
        </View>
      </View>;
    })}
    {main && <T small bold style={{ color: c.courtInk }}>
      {delta === null ? 'No comparison available' : delta === 0 ? 'Same rate to one decimal place'
        : `${Math.abs(delta)} percentage point${Math.abs(delta) === 1 ? '' : 's'} ${delta > 0 ? 'higher' : 'lower'}`}
    </T>}
  </View>;
}

function SituationMenu({ selection, change, close, indices }: {
  selection: SituationSelection; change: Change; close: () => void; indices: readonly Uint32Array[];
}) {
  const layout = useLayout();
  const c = useTheme();
  const after = selection.view === 'recovery';
  const key = after ? selection.trigger : selection.context;
  const rows = useMemo(() => {
    const options = after ? (Object.keys(recovery) as (keyof typeof recovery)[]).map(trigger => ({
      title: recovery[trigger].title, trigger, context: selection.context,
    })) : (Object.keys(pressure) as (keyof typeof pressure)[]).map(context => ({
      title: pressure[context].title, context, trigger: selection.trigger,
    }));
    return options.map(({ title, trigger, context }) => {
      const sameGame = trigger !== 'broken' && selection.sameGame;
      const next = { trigger, context, sameGame };
      const { chosen } = analyseSituations(indices, { ...selection, ...next });
      return { title, next, id: after ? trigger : context, sample: after ? chosen.next : chosen.won };
    });
  }, [selection, indices, after]);
  return <Modal visible transparent animationType="fade" onRequestClose={close}>
    <View style={layout.modal}>
      <View style={layout.sheet}>
        <Row style={{ paddingHorizontal: 14, paddingVertical: 6, backgroundColor: c.card }}>
          <T bold style={{ flex: 1 }}>{after ? 'Recovery after…' : 'Pressure situations'}</T>
          <Button compact quiet icon="close" onPress={close}>Close</Button>
        </Row>
        <ScrollView contentContainerStyle={[layout.dialogContent, { gap: 7 }]}>
          <T small muted>{after ? 'Next point won' : 'Points won'} · A dash means no sample.</T>
          {rows.map(({ title, next, id, sample }) => <Button key={id} label={title} testID={`situation-${id}`}
            onPress={() => { change(next); close(); }} style={id === key ? { backgroundColor: c.soft, borderColor: c.accent } : {}}>
            <Row style={{ flexWrap: 'nowrap' }}>
              <T small bold style={{ flex: 1 }}>{title}</T>
              <View style={{ alignItems: 'flex-end' }}>
                <T bold style={{ color: c.accent }}>{rateLabel(percent(sample))}</T>
                {!!sample.total && <T small muted>{sample.count}/{sample.total}</T>}
              </View>
            </Row>
          </Button>)}
        </ScrollView>
      </View>
    </View>
  </Modal>;
}

export function SituationPanel({ indices, selection, onChange, single, children }: {
  indices: readonly Uint32Array[]; selection: SituationSelection; onChange: (value: SituationSelection) => void;
  single: boolean; children: (analysis: Analysis) => React.ReactNode;
}) {
  const c = useTheme();
  const { fontScale } = useWindowDimensions();
  const wide = useContentWidth() >= 830 && fontScale < 1.3;
  const [menu, setMenu] = useState(false);
  const change: Change = value => onChange({ ...selection, page: 0, ...value });
  const analysis = useMemo(() => analyseSituations(indices, selection, single), [indices, selection, single]);
  const { chosen, other } = analysis;
  const { trigger, view, context, sameGame } = selection;
  const after = view === 'recovery';
  const title = after ? recovery[trigger].title : pressure[context].title;
  const reference = referenceLabel(selection);
  const subject = after ? recovery[trigger].label : title;
  const closing = context === 'servingForSet' || context === 'servingForMatch';
  const unit = after ? 'occurrence' : 'point';
  const metric = after ? 'next' : 'won';
  const stats = after ? [['three', 'Points won over the next three']] as const : [
    ['held', 'Service games won'], ['serving', 'Service points won'], ['returning', 'Return points won'], ['firstIn', 'First serves in'],
    ['doubleFaults', 'Double faults'], ['errors', 'Unforced errors'],
  ] as const;
  return <Stack>
    <Choices value={view} options={modes} columns={2} onChange={view => change({ view })} />
    <View style={{ flexDirection: wide ? 'row' : 'column', gap: 12 }}>
      <View style={[wide && { flex: 1 }, { gap: 12 }]}>
        <Card style={{ padding: 12, gap: 6 }}>
          <Button label="Choose situation" onPress={() => setMenu(true)} style={{ backgroundColor: c.bg }}>
            <Row style={{ flexWrap: 'nowrap' }}>
              <View style={{ flex: 1 }}>
                <Eyebrow>{after ? 'After' : 'Situation'}</Eyebrow>
                <T bold style={{ fontSize: 19, lineHeight: 25 }}>{title}</T>
              </View>
              <Icon name="chevron-right" color={c.accent} size={18} />
            </Row>
          </Button>
          {after && trigger !== 'broken' && <Checkbox label="Same game only" compact testID="same-game" disabled={false}
            checked={sameGame} onPress={() => change({ sameGame: !sameGame })}><T small bold>Same game only</T></Checkbox>}
          <T small muted>{chosen.occurrences} {unit}{chosen.occurrences === 1 ? '' : 's'}{!single && ` across ${analysis.matches.length} of ${indices.length} ${indices.length === 1 ? 'match' : 'matches'}`}</T>
        </Card>
        {chosen.occurrences ? <>
          <Card style={{ backgroundColor: c.court, borderColor: c.court }}>
            <Comparison main subject={subject} label={after ? 'Next point won' : 'Points won'} selected={chosen[metric]} reference={reference} other={other[metric]} />
            {chosen[metric].total < 10 && <T small style={{ color: c.courtSub }}>{chosen[metric].total ? 'Small sample · fewer than 10 points.' : 'No following point in this selection.'}</T>}
          </Card>
          <Card>
            {stats.map(([key, label]) => {
              if (!after) {
                if (key === 'held' && !closing) return null;
                if ((closing || context === 'breakFaced') && (key === 'serving' || key === 'returning')) return null;
                if (context === 'breakChance' && key !== 'errors') return null;
              }
              return <Comparison key={key} label={label} subject={subject} selected={chosen[key]}
                reference={key === 'held' ? 'Other service games' : reference} other={other[key]} />;
            })}
            <Divider />
            <T small muted>{after
              ? `Complete sequences of three points · ${chosen.three.total / 3}. Sequences can overlap. ${sameGame ? 'Regular games only, with the same server.' : 'Sequences can cross games and sets.'} They stop at a score adjustment or the end of the match.`
              : 'First serves use observed attempts. Double faults use observed service outcomes. Unforced errors include double faults and use known endings.'}</T>
            {!after && closing && <T small muted>Service games use the server on the last point of each completed game.</T>}
            {after && trigger === 'unforced' && <T small muted>Double faults have their own category and are excluded from this trigger.</T>}
            {after && (trigger === 'frustration' || trigger === 'disputed') && <T small muted>Only tagged points are identified. A missing tag tells us nothing about what the player felt.</T>}
            {!after && context === 'stakes' && <T small muted>Break, set or match points for either player. A point with multiple stakes counts once.</T>}
            <T small muted>A dash means no sample.</T>
          </Card>
        </> : <Card><T bold>No matching points</T><T small muted>Try another situation or broaden the selection. Missing observations can limit the results.</T></Card>}
      </View>
      {!!chosen.occurrences && <View style={wide ? { flex: 1 } : {}}>{children(analysis)}</View>}
    </View>
    {menu && <SituationMenu selection={selection} change={change} close={() => setMenu(false)} indices={indices} />}
  </Stack>;
}
