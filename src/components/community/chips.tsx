import { ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { colors, radius, spacing } from '@/constants/design-tokens';
import { Action } from './action';

export function Chips({ values, value, onChange, dark = false, wrap = false }: { values: string[]; value: string; onChange: (value: string) => void; dark?: boolean; wrap?: boolean }) {
  const { width } = useWindowDimensions();
  const twoColumns = wrap && width < 350 && values.length === 4;
  const options = values.map(option => <View key={option} style={[c.chip, wrap && c.filledChip, twoColumns && c.halfRow, dark && c.darkChip]}>
    <Action dark={dark} compact={wrap} label={option} selected={value === option} onPress={() => onChange(option)} />
  </View>);
  if (wrap) return <View style={[c.row, c.wrapped]}>{options}</View>;

  return <ScrollView horizontal nestedScrollEnabled showsHorizontalScrollIndicator={false} style={c.viewport} contentContainerStyle={c.row} keyboardShouldPersistTaps="handled" accessibilityLabel="ตัวเลือกตัวกรอง เลื่อนซ้ายหรือขวาเพื่อดูเพิ่มเติม">
    {options}
  </ScrollView>;
}
const c = StyleSheet.create({
  viewport: { width: '100%', minWidth: 0, flexGrow: 0, flexShrink: 0 },
  row: { flexDirection: 'row', flexWrap: 'nowrap', gap: spacing.sm, paddingVertical: spacing.xs, alignItems: 'center' },
  wrapped: { flexWrap: 'wrap', gap: spacing.xs },
  chip: { overflow: 'hidden', flexShrink: 0, backgroundColor: colors.surface, borderRadius: radius.full },
  filledChip: { flexGrow: 1 },
  halfRow: { flexBasis: '45%' },
  darkChip: { backgroundColor: colors.field },
});
