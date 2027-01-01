import { LiveBehaviour } from './LiveBehaviour.tsx';
import { ObservationSettings, PeriodEditor } from './PlayerObservations.tsx';
import React, { useRef } from 'react';
import { KeyboardAvoidingView, Modal, Platform, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Button, Content, Row, useLayout, useTheme } from './kit.tsx';
import { PointAnnotationEditor } from './ObservationForm.tsx';
import { OutcomeGuide } from './OutcomeGuide.tsx';
import { MoreShotOptions } from './LastShotCard.tsx';
import { revealFocusedInput, useKeyboardReveal } from './keyboard.ts';
import type { NotebookController } from '../application/useNotebook.ts';

import { MatchDialogs } from './MatchDialogs.tsx';
import { ReportDialogs } from './ReportDialogs.tsx';
import { LibraryDialogs } from './LibraryDialogs.tsx';

export function NotebookDialogs({ state, errorBlock }: { state: NotebookController; errorBlock: React.ReactNode }) {
  const layout = useLayout();
  const c = useTheme();
  const {
    record, busy, panel, guideOpen, setGuideOpen, strokeMenuOpen, closePanel, selectedEntry,
    savePointAnnotations, endingDraft, allowServeStroke, stroke
  } = state;
  const modalScroll = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const behaviour = panel?.kind === 'observations' && !guideOpen;
  const annotation = panel?.kind === 'point-notes' || panel?.kind === 'point-extras' ? panel.kind : null;
  useKeyboardReveal(modalScroll, (panel !== null || guideOpen || strokeMenuOpen) && !annotation && !behaviour);
  const closeLabel = strokeMenuOpen ? 'Close' : panel?.kind === 'backup-parts' || panel?.kind === 'point-details' ? 'Back'
    : panel?.kind === 'settings' || panel?.kind === 'pdf-ready' ? 'Done' : 'Cancel';
  const close = () => {
    if (guideOpen) setGuideOpen(false);
    else if (!busy) closePanel();
  };
  const reveal = () => { if (!guideOpen) revealFocusedInput(modalScroll); };
  const period = panel?.kind === 'period' && state.projection?.periods.find(p => p.id === panel.periodId);
  const formKey = selectedEntry ? `${panel?.kind}-${selectedEntry.id}` : panel?.kind ?? (strokeMenuOpen ? 'more-strokes' : 'closed');

  return <Modal visible={panel !== null || guideOpen || strokeMenuOpen} transparent animationType="none" onRequestClose={close}>
    <SafeAreaView style={layout.modal}>
      <KeyboardAvoidingView behavior={Platform.OS === 'web' ? undefined : 'padding'}
        style={{ flex: 1, minHeight: 0, width: '100%', justifyContent: behaviour ? 'flex-end' : 'center' }}>
        <View testID="app-dialog" style={[layout.sheet, behaviour && { height: '100%', maxHeight: 800 }]}>
          {behaviour ? <LiveBehaviour state={state} initial={panel.section} errorBlock={errorBlock} /> : <>
            {guideOpen ? <ScrollView style={{ flexShrink: 1, minHeight: 0 }} contentContainerStyle={layout.dialogContent}>
              <Content><OutcomeGuide onClose={close} /></Content>
            </ScrollView> : <Row style={{ paddingHorizontal: 12, justifyContent: 'flex-end', borderBottomWidth: 1,
              borderColor: c.line, backgroundColor: c.card }}>
              <Button quiet compact icon={closeLabel === 'Back' ? 'chevron-left' : 'close'} disabled={busy} onPress={closePanel}>{closeLabel}</Button>
            </Row>}
            {annotation && selectedEntry && record && !guideOpen ? <PointAnnotationEditor
              key={formKey} kind={annotation} input={selectedEntry.input} names={[record.players[0].name, record.players[1].name]}
              busy={busy} errorBlock={errorBlock} onSave={savePointAnnotations}
            /> : <ScrollView ref={modalScroll} key={formKey} keyboardShouldPersistTaps="handled"
              style={{ flexShrink: 1, minHeight: 0, ...(guideOpen ? { display: 'none' } : {}) }}
              contentContainerStyle={layout.dialogContent} onKeyboardDidShow={reveal} onLayout={reveal}>
              <Content>
                {errorBlock}
                {strokeMenuOpen && endingDraft && record && <MoreShotOptions
                  name={record.players[endingDraft.actor].name} side={endingDraft.actor} ending={endingDraft.ending}
                  busy={busy} allowServe={allowServeStroke} onStroke={value => void stroke(value)}
                />}
                {period && record && state.projection && <PeriodEditor period={period} name={record.players[period.side].name}
                  count={state.projection.points.length} busy={busy} onSave={state.editPeriod} />}
                {panel?.kind === 'favourites' && <ObservationSettings state={state} />}
                <LibraryDialogs state={state} />
                <MatchDialogs state={state} />
                <ReportDialogs state={state} />
              </Content>
            </ScrollView>}
          </>}
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  </Modal>;
}
