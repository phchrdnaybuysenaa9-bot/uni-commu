import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { Action } from '@/components/community/action';
import { colors, fontSize, lineHeight, spacing } from '@/constants/design-tokens';

export function SessionRestoreScreen({ failed, onRetry }: { failed: boolean; onRetry: () => void }) {
  return (
    <View style={styles.screen}>
      {!failed && <ActivityIndicator color={colors.accentInk} />}
      <Text accessibilityLiveRegion="polite" role="status" style={styles.message}>
        {failed ? 'ตรวจสอบการเข้าสู่ระบบไม่ได้' : 'กำลังตรวจสอบการเข้าสู่ระบบ…'}
      </Text>
      {failed && <Action label="ลองอีกครั้ง" onPress={onRetry} primary />}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center', gap: spacing.lg, padding: spacing.xxl },
  message: { fontSize: fontSize.body, lineHeight: lineHeight.body, color: colors.ink, textAlign: 'center' },
});
