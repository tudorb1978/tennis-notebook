import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { DimensionValue } from 'react-native';
import { countRows, rateRows, strokeMetrics, strokeRows, strokeValues } from '../reports/metrics.ts';
import type { PlayerStats } from '../domain/points.ts';
import { pressurePointExplanation, pressurePointRows } from '../reports/report.ts';
import { Icon } from './Icon.tsx';
import { Card, T, useTheme } from './kit.tsx';

function ReportCardHeading({ title, icon }: { title: string; icon: 'chart' | 'court' | 'record' }) {
  const c = useTheme();
  return <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
    <View style={{ width: 34, height: 34, borderRadius: 10, backgroundColor: c.soft, alignItems: 'center', justifyContent: 'center' }}>
      <Icon name={icon} color={c.accent} size={18} />
    </View>
    <T bold style={{ fontSize: 18, lineHeight: 24, flex: 1, minWidth: 0 }}>{title}</T>
  </View>;
}

export function StatsTable({ name, stats }: { name: string; stats: PlayerStats }) {
  const c = useTheme();
  const row = (label: string, values: readonly (string | number)[], kind: 'header' | 'stat' | 'total', stripe = false) => {
    const highlighted = kind !== 'stat';
    const color = kind === 'header' ? c.courtInk : c.ink;
    return <View key={label} style={{
      flexDirection: 'row', alignItems: 'center', minHeight: kind === 'header' ? 44 : 37,
      paddingHorizontal: 8, paddingVertical: 6,
      borderTopWidth: kind === 'total' ? StyleSheet.hairlineWidth : 0,
      borderColor: c.line, backgroundColor: kind === 'header' ? c.court : kind === 'total' ? c.soft : stripe ? c.bg : c.card,
    }}>
      <Text style={{ flex: 1.2, minWidth: 0, color, fontSize: 13, fontWeight: highlighted ? '700' : '500' }}>{label}</Text>
      {values.map((value, i) => <Text key={i} style={{
        flex: 1, minWidth: 0, paddingHorizontal: 2, textAlign: 'center', color,
        fontSize: kind === 'header' ? 11 : 14, fontWeight: highlighted ? '700' : '500', fontVariant: ['tabular-nums'],
      }}>{value}</Text>)}
    </View>;
  };

  return <Card style={{ gap: 14 }}>
    <View style={{ gap: 8 }}>
      <ReportCardHeading title={name} icon="court" />
      <T small muted>{countRows([stats]).map(({ label, values }) => `${label}: ${values[0]}`).join(' · ')}</T>
    </View>
    <View style={[tableFrame, { borderColor: c.line }]}>
      {row('Stroke', strokeMetrics.map(metric => metric.fullLabel), 'header')}
      {strokeRows([stats]).map(({ stroke, label, values }, i) =>
        row(label, strokeValues(values[0]!), stroke === 'total' ? 'total' : 'stat', i % 2 === 1))}
    </View>
    <View style={{ gap: 10, padding: 12, borderRadius: 12, backgroundColor: c.bg }}>
      <T small bold>Serve and return</T>
      {rateRows([stats]).map(({ label, values: [rate] }) => {
        return <View key={label} style={{ gap: 5 }}>
          <View style={{ flexDirection: 'row', alignItems: 'baseline', flexWrap: 'wrap', justifyContent: 'space-between', columnGap: 8 }}>
            <T small>{label}</T>
            <T small bold={!!rate} muted={!rate} style={{ fontVariant: ['tabular-nums'] }}>{rate ? `${rate.count}/${rate.total} · ${rate.percent}%` : 'Not recorded'}</T>
          </View>
          {rate && <View style={{ height: 5, borderRadius: 3, backgroundColor: c.line, overflow: 'hidden' }} accessibilityElementsHidden>
            <View style={{ width: `${rate.percent}%` as DimensionValue, height: '100%', borderRadius: 3, backgroundColor: c.accent }} />
          </View>}
        </View>;
      })}
    </View>
  </Card>;
}

export function PressurePoints({ names, stats }: { names: readonly string[]; stats: readonly PlayerStats[] }) {
  const c = useTheme();
  const rows = pressurePointRows(stats);
  const labelStyle = { flex: 1.35, minWidth: 0 };
  return <Card style={{ gap: 10 }}>
    <ReportCardHeading title="Pressure points" icon="record" />
    {rows.length ? <>
      <T small muted>{pressurePointExplanation}</T>
      <View style={[tableFrame, { borderColor: c.line }]}>
        <View style={{ ...comparisonRow, minHeight: 38, padding: 8, backgroundColor: c.court }}>
          <T small bold style={{ ...labelStyle, color: c.courtInk }}>Opportunity</T>
          {names.map((name, i) => <T key={i} small bold style={{ ...comparisonSide, color: c.courtInk }}>{name}</T>)}
        </View>
        {rows.map((row, i) => <View key={row.label} style={{
          ...comparisonRow, minHeight: 38, paddingHorizontal: 8, paddingVertical: 7,
          backgroundColor: Math.floor(i / 2) % 2 === 1 ? c.bg : c.card,
        }}>
          <T small bold={i % 2 === 0} style={labelStyle}>{row.label}</T>
          {row.values.map((value, index) => <T key={index} small style={comparisonSide}>{value}</T>)}
        </View>)}
      </View>
    </> : <T small muted>No pressure points recorded.</T>}
  </Card>;
}

const comparisonRow = { flexDirection: 'row' as const, alignItems: 'center' as const, gap: 6 };
const comparisonName = { flex: 1, minWidth: 0 };
const comparisonSide = { ...comparisonName, textAlign: 'center' as const, fontVariant: ['tabular-nums'] };
const tableFrame = { borderRadius: 12, borderWidth: StyleSheet.hairlineWidth, overflow: 'hidden' as const };
