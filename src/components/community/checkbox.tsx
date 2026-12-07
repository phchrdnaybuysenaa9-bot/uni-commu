import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { colors, spacing, size, fontSize, lineHeight, opacity, radius } from '@/constants/design-tokens';
export function Checkbox({ label, checked, onChange, dark = false }: { label: string; checked: boolean; onChange: (checked: boolean) => void; dark?: boolean }) {
  return <Pressable accessibilityRole="checkbox" accessibilityLabel={label} accessibilityState={{ checked }} aria-checked={checked} onPress={() => onChange(!checked)} style={({ pressed }) => [c.row, pressed && { opacity: opacity.disabled }]}>
    <View style={[c.box, dark && c.darkBox, checked && c.checked]}>{checked && <Image source={require('@/assets/icons/community/checkbox-check.png')} accessible={false} resizeMode="contain" style={c.tick} />}</View>
    <Text style={[c.label, dark && c.darkLabel]}>{label}</Text>
  </Pressable>;
}
const c = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm, minHeight: size.touchTarget, paddingVertical: spacing.sm },
  box: { marginTop: (lineHeight.caption - size.checkbox) / 2, width: size.checkbox, height: size.checkbox, borderWidth: size.border, borderColor: colors.accentInk, borderRadius: radius.checkbox, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
  checked: { backgroundColor: colors.accentInk, borderColor: colors.accentInk },
  darkBox: { backgroundColor: colors.field, borderColor: colors.muted },
  darkLabel: { color: colors.ink },
  tick: { width: size.checkbox - spacing.xs, height: size.checkbox - spacing.xs, tintColor: colors.onAccent },
  label: { flex: 1, fontSize: fontSize.label, lineHeight: lineHeight.label, color: colors.muted },
});
