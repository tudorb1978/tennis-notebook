import { useState } from 'react';
import { View } from 'react-native';
import { behaviourCaution, behaviourCriteria, type BehaviourInsight } from '../reports/behaviourAnalysis.ts';
import type { BehaviourFocus } from '../reports/behaviourPatterns.ts';
import { Icon } from './Icon.tsx';
import { Button, Card, InfoButton, Row, T, useTheme } from './kit.tsx';
import { SectionTitle } from './ScreenTitle.tsx';

export function BehaviourInsights({ insights, onOpen, scope }: {
  scope: keyof typeof behaviourCriteria;
  insights: BehaviourInsight[];
  onOpen: (focus: BehaviourFocus) => void;
}) {
  const c = useTheme();
  const [expanded, expand] = useState(false);
  const [help, showHelp] = useState(false);
  if (!insights.length) return null;
  return <Card style={{ gap: 8, padding: 12 }}>
    <Row style={{ justifyContent: 'space-between', flexWrap: 'nowrap' }}>
      <SectionTitle title="Behaviour insights" icon="bolt" />
      <InfoButton label="How behaviour insights are selected" onPress={() => showHelp(!help)} />
    </Row>
    {help && <T small muted>{behaviourCriteria[scope]} We show up to three comparisons with the largest gaps, one per behaviour.</T>}
    {(expanded ? insights : insights.slice(0, 1)).map(({ title, text, evidence, focus }) =>
      <Button key={title} compact testID={'behaviour-insight-' + focus.kind + '-' + focus.key}
        label={title + '. ' + text + ' ' + evidence + '. Review the comparison'}
        onPress={() => onOpen(focus)} style={{ backgroundColor: c.bg, padding: 10 }}>
        <Row style={{ flexWrap: 'nowrap' }}>
          <View style={{ flex: 1, gap: 4 }}>
            <T bold style={{ color: c.accent }}>{title}</T>
            <T small>{text}</T>
            <T small muted>{evidence}</T>
          </View>
          <Icon name="chevron-right" size={16} color={c.sub} />
        </Row>
      </Button>)}
    {insights.length > 1 && <Button quiet compact onPress={() => expand(!expanded)}>
      {expanded ? 'Show fewer insights' : 'Show all ' + insights.length + ' insights'}
    </Button>}
    <T small muted>{behaviourCaution}</T>
  </Card>;
}
