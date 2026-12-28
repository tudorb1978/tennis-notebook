import { Image } from 'react-native';

const icons = {
  'talk-plus': require('../../assets/icons/talk-plus.png'),
  'talk-minus': require('../../assets/icons/talk-minus.png'),
  'reset': require('../../assets/icons/reset.png'),
  'low-energy': require('../../assets/icons/low-energy.png'),
  'frustration': require('../../assets/icons/frustration.png'),
  'drop': require('../../assets/icons/drop.png'),
  'breath': require('../../assets/icons/breath.png'),
  'rush': require('../../assets/icons/rush.png'),
  ball: require('../../assets/icons/ball.png'),
  check: require('../../assets/icons/check.png'),
  clock: require('../../assets/icons/clock.png'),
  swap: require('../../assets/icons/swap.png'),
  pause: require('../../assets/icons/pause.png'),
  flag: require('../../assets/icons/flag.png'),
  bolt: require('../../assets/icons/bolt.png'),
  miss: require('../../assets/icons/miss.png'),
  shield: require('../../assets/icons/shield.png'),
  more: require('../../assets/icons/more.png'),
  arrow: require('../../assets/icons/arrow.png'),
  award: require('../../assets/icons/award.png'),
  search: require('../../assets/icons/search.png'),
  calendar: require('../../assets/icons/calendar.png'),
  chart: require('../../assets/icons/chart.png'),
  'chevron-left': require('../../assets/icons/chevron-left.png'),
  'chevron-right': require('../../assets/icons/chevron-right.png'),
  close: require('../../assets/icons/close.png'),
  court: require('../../assets/icons/court.png'),
  download: require('../../assets/icons/download.png'),
  edit: require('../../assets/icons/edit.png'),
  history: require('../../assets/icons/history.png'),
  note: require('../../assets/icons/note.png'),
  players: require('../../assets/icons/players.png'),
  plus: require('../../assets/icons/plus.png'),
  racket: require('../../assets/icons/racket.png'),
  record: require('../../assets/icons/record.png'),
  report: require('../../assets/icons/report.png'),
  settings: require('../../assets/icons/settings.png'),
  sliders: require('../../assets/icons/sliders.png'),
  trash: require('../../assets/icons/trash.png'),
  undo: require('../../assets/icons/undo.png'),
  upload: require('../../assets/icons/upload.png'),
};

export type IconName = keyof typeof icons;

export function Icon({ name, color, size = 18 }: { name: IconName; color: string; size?: number }) {
  return <Image source={icons[name]} accessible={false} accessibilityElementsHidden importantForAccessibility="no"
    style={{ width: size, height: size, tintColor: color, flexShrink: 0 }} />;
}
