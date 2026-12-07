import { Icon, type IconName } from './icon';
import { opacity, spacing } from '@/constants/design-tokens';
import { Pressable, Text } from 'react-native';
import { palette, s } from './styles';

export function Action({ label, onPress, selected = false, primary = false, disabled = false, dark = false, compact = false, icon }: { label: string; onPress: () => void; selected?: boolean; primary?: boolean; disabled?: boolean; dark?: boolean; compact?: boolean; icon?: IconName }) {
  const color = primary ? palette.onAccent : selected ? palette.accentInk : dark ? palette.ink : palette.muted;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected, disabled }}
      onPress={onPress}
      disabled={disabled}
      style={({ pressed }) => [
        s.action,
        compact && { paddingHorizontal: spacing.xs },
        selected && s.selected,
        primary && s.primary,
        (pressed || disabled) && { opacity: opacity.disabled },
      ]}
    >
      {icon && <Icon name={icon} color={color} />}
      <Text style={[s.actionText, { color }]}>{label}</Text>
    </Pressable>
  );
}
