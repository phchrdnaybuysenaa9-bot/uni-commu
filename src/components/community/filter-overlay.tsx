import { Chips } from './chips';
import { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { colors, spacing, radius, size, fontSize } from '@/constants/design-tokens';
import { Action } from './action';
import { useResponsiveLayout } from '@/hooks/use-responsive-layout';
export type FilterValues = { program: string; category: string; date: string };
export const defaultFilters: FilterValues = { program: 'ทุกสาขา', category: 'ทั้งหมด', date: 'ทุกช่วงเวลา' };
/** Mount on open: draft edits are discarded on cancel/back/outside tap. */
export function FilterOverlay({ value, onApply, onClose,programNames }: { value: FilterValues; onApply: (value: FilterValues) => void; onClose: () => void;programNames:string[] }) {
  const [draft, setDraft] = useState(value);
  const groups: {key:keyof FilterValues;label:string;hint?:string;options:string[]}[]=[
    {key:'category',label:'หมวดหมู่',options:['ทั้งหมด','เรื่องเรียน','กิจกรรม','ชีวิตในมหาวิทยาลัย']},
    {key:'date',label:'วันที่',hint:'ตามเวลาประเทศไทย',options:['ทุกช่วงเวลา','วันนี้','7 วันล่าสุด']},
  ];
  const { isTabletLayout } = useResponsiveLayout();
  return <Modal transparent visible animationType="none" onRequestClose={onClose}>
    <SafeAreaView style={[f.overlay, isTabletLayout && f.tabletOverlay]}>
      <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityRole="button" accessibilityLabel="ปิดตัวกรองโดยไม่บันทึก" />
      <View style={f.sheet} accessibilityViewIsModal>
        <View style={f.header}><Text accessibilityRole="header" style={f.title}>ตัวกรองประกาศ</Text><Action dark label="ปิด" onPress={onClose} /></View>
        <ScrollView style={f.scroll} contentContainerStyle={f.content} keyboardShouldPersistTaps="handled">
          <View style={f.group}>
            <Text style={f.label}>สาขาวิชา</Text>
            <View accessibilityRole="radiogroup" accessibilityLabel="สาขาวิชา">
              {['ทุกสาขา', ...programNames].map(program => {
                const selected = draft.program === program;
                return <Pressable key={program} accessibilityRole="radio" accessibilityState={{ checked: selected }}
                  onPress={() => setDraft(old => ({ ...old, program }))}
                  style={[f.program, selected && f.selectedProgram]}>
                  <View style={[f.radio, selected && f.radioSelected]}>{selected && <View style={f.dot}/>}</View>
                  <Text style={f.programName}>{program}</Text>
                </Pressable>;
              })}
            </View>
          </View>
          {groups.map(group => <View key={group.key} style={f.group}><Text style={f.label}>{group.label}</Text>{group.hint && <Text style={f.hint}>{group.hint}</Text>}<Chips dark values={group.options} value={draft[group.key]} onChange={option => setDraft(old => ({ ...old, [group.key]: option }))} /></View>)}
        </ScrollView>
        <View style={f.footer}><Action dark label="ล้างตัวเลือก" onPress={() => setDraft({ ...defaultFilters })} /><Action primary label="ใช้ตัวกรอง" onPress={() => onApply(draft)} /></View>
      </View>
    </SafeAreaView>
  </Modal>;
}
const f = StyleSheet.create({
  program: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: size.touchTarget, paddingHorizontal: spacing.md, paddingVertical: spacing.sm, borderRadius: radius.control },
  programName: { flex: 1, color: colors.ink, fontSize: fontSize.label },
  selectedProgram: { backgroundColor: colors.selected },
  radio: { width: size.icon, height: size.icon, borderRadius: radius.full, borderWidth: size.border, borderColor: colors.muted, alignItems: 'center', justifyContent: 'center' },
  radioSelected: { borderColor: colors.accentInk },
  dot: { width: spacing.sm, height: spacing.sm, borderRadius: radius.full, backgroundColor: colors.accentInk },
  overlay: { flex: 1, backgroundColor: colors.photoOverlay, justifyContent: 'flex-end', alignItems: 'center', padding: spacing.lg },
  tabletOverlay: { justifyContent: 'center', padding: spacing.xxxl },
  sheet: { width: '100%', maxWidth: size.contentWidth, maxHeight: '90%', backgroundColor: colors.surface, borderRadius: radius.card, overflow: 'hidden', flexShrink: 1 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: spacing.xl, paddingVertical: spacing.md, borderBottomWidth: size.border, borderColor: colors.border, gap: spacing.sm },
  title: { fontSize: fontSize.section, fontWeight: '700', color: colors.ink, flex: 1 },
  scroll: { flexShrink: 1 },
  content: { padding: spacing.xl, gap: spacing.xxl },
  group: { gap: spacing.sm },
  label: { fontSize: fontSize.body, fontWeight: '600', color: colors.ink },
  hint: { fontSize: fontSize.caption, lineHeight: 20, color: colors.muted },
  footer: { paddingHorizontal: spacing.xl, paddingVertical: spacing.lg, flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', gap: spacing.sm, borderTopWidth: size.border, borderColor: colors.border },
});
