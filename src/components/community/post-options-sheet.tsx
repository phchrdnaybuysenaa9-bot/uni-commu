import { useRef, useState } from 'react';
import {
  Modal,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useReducedMotion } from 'react-native-reanimated';
import * as Clipboard from 'expo-clipboard';
import {
  colors,
  fontSize,
  lineHeight,
  radius,
  size,
  spacing,
} from '@/constants/design-tokens';
import { useAuth } from '@/features/auth/auth-context';
import { useDemo } from '@/features/community/demo-context';
import type { ContentItem } from '@/features/community/mock-data';
import { postShareUrl } from '@/features/community/post-share';
import { reportReasons, type ReportReason } from '@/features/community/report-reasons';
import { useWebKeyboardInset } from '@/hooks/use-web-keyboard-inset';
import { Icon } from './icon';

function MenuRow({
  label,
  onPress,
  busy,
  danger = false,
}: {
  label: string;
  onPress: () => void;
  busy: boolean;
  danger?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      disabled={busy}
      accessibilityState={{ disabled: busy }}
      onPress={onPress}
      style={({ pressed }) => [p.row, pressed && p.pressed, busy && p.disabled]}
    >
      <Text style={[p.label, danger && p.danger]}>{label}</Text>
    </Pressable>
  );
}

export function PostOptionsSheet({
  item,
  onClose,
  onDone,
}: {
  item: ContentItem;
  onClose: () => void;
  onDone: (message: string) => void;
}) {
  const { session } = useAuth();
  const community = useDemo();
  const insets = useSafeAreaInsets();
  const reduced = useReducedMotion();
  const keyboardInset = useWebKeyboardInset();
  const owner = item.authorId === session?.user.id;
  const [mode, setMode] = useState<'menu' | 'delete' | 'report'>('menu');
  const [busy, setBusy] = useState(false);
  const working = useRef(false);
  const [error, setError] = useState('');
  const [manualLink, setManualLink] = useState('');
  const [reason, setReason] = useState<ReportReason | null>(null);
  const [detail, setDetail] = useState('');
  function close() {
    if (!working.current) onClose();
  }
  async function perform(action: () => Promise<void>, message: string) {
    if (working.current) return;
    working.current = true;
    setBusy(true);
    setError('');
    try {
      await action();
      onDone(message);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'ทำรายการไม่ได้ กรุณาลองอีกครั้ง');
    } finally {
      working.current = false;
      setBusy(false);
    }
  }
  async function copy() {
    if (working.current) return;
    const url = postShareUrl(item.id);
    working.current = true;
    setBusy(true);
    setError('');
    try {
      if (!(await Clipboard.setStringAsync(url))) throw new Error();
      onDone('คัดลอกลิงก์แล้ว');
    } catch {
      setError('คัดลอกอัตโนมัติไม่ได้ แตะค้างที่ลิงก์ด้านล่างเพื่อคัดลอก');
      setManualLink(url);
    } finally {
      working.current = false;
      setBusy(false);
    }
  }
  return (
    <Modal
      visible
      transparent
      animationType={reduced ? 'none' : 'slide'}
      onRequestClose={close}
      supportedOrientations={['portrait', 'landscape']}
    >
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={[p.overlay, { paddingTop: insets.top + spacing.lg, marginBottom: mode === 'report' ? keyboardInset : 0 }]}>
        <Pressable
          accessibilityLabel="ปิดตัวเลือกโพสต์"
          accessibilityRole="button"
          disabled={busy}
          tabIndex={-1}
          style={StyleSheet.absoluteFill}
          onPress={close}
        />
        <View
          accessibilityViewIsModal
          style={[
            p.sheet,
            { paddingBottom: Math.max(insets.bottom, spacing.lg) },
          ]}
        >
          <View style={p.handle} />
          <View style={p.heading}>
            <View style={p.close} />
            <Text accessibilityRole="header" style={p.title}>
              {mode === 'delete'
                ? 'ยืนยันการลบโพสต์'
                : mode === 'report'
                  ? 'รายงานโพสต์'
                  : 'ตัวเลือกโพสต์'}
            </Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="ปิดเมนูโพสต์"
              disabled={busy}
              onPress={close}
              style={p.close}
            >
              <View style={p.cross}>
                <Icon name="plus" color={colors.muted} />
              </View>
            </Pressable>
          </View>
          <ScrollView
            contentContainerStyle={p.content}
            keyboardShouldPersistTaps="handled"
          >
            {mode === 'menu' ? (
              <>
                {!community.readOnly&&owner && (
                  <MenuRow
                    busy={busy}
                    label={
                      item.notificationsEnabled === false
                        ? 'เปิดแจ้งเตือนโพสต์นี้'
                        : 'ปิดแจ้งเตือนโพสต์นี้'
                    }
                    onPress={() =>
                      void perform(
                        () =>
                          community.setPostNotifications(
                            item.id,
                            item.notificationsEnabled === false,
                          ),
                        item.notificationsEnabled === false
                          ? 'เปิดแจ้งเตือนโพสต์นี้แล้ว'
                          : 'ปิดแจ้งเตือนโพสต์นี้แล้ว',
                      )
                    }
                  />
                )}
                <MenuRow
                  busy={busy}
                  label="คัดลอกลิงก์"
                  onPress={() => void copy()}
                />
                {!community.readOnly&&(owner ? (
                  <MenuRow
                    busy={busy}
                    label="ลบโพสต์"
                    onPress={() => {
                      setMode('delete');
                      setError('');
                    }}
                    danger
                  />
                ) : !item.reported && (
                  <MenuRow
                    busy={busy}
                    label="รายงานโพสต์"
                    onPress={() => {
                      setMode('report');
                      setError('');
                    }}
                    danger
                  />
                ))}
              </>
            ) : mode === 'report' ? (
              <>
                <Text style={p.description}>เลือกเหตุผลที่ต้องการรายงาน</Text>
                <View accessibilityRole="radiogroup" accessibilityLabel="เหตุผลที่รายงาน">
                  {reportReasons.map(option => <Pressable key={option.value} accessibilityRole="radio"
                    accessibilityState={{ checked: reason === option.value, disabled: busy }} disabled={busy}
                    onPress={() => { setReason(option.value); setError(''); }}
                    style={[p.reason, reason === option.value && p.pressed]}>
                    <View style={[p.radio, reason === option.value && p.selectedRadio]}>
                      {reason === option.value && <View style={p.radioDot} />}
                    </View>
                    <Text style={p.label}>{option.label}</Text>
                  </Pressable>)}
                </View>
                {reason === 'other' && <TextInput accessibilityLabel="รายละเอียดเพิ่มเติม (ถ้ามี)"
                  placeholder="รายละเอียดเพิ่มเติม (ถ้ามี)" placeholderTextColor={colors.muted}
                  value={detail} onChangeText={setDetail} editable={!busy} maxLength={500} multiline style={p.detail} />}
                <MenuRow busy={busy || !reason} label="ส่งรายงาน" danger
                  onPress={() => reason && void perform(
                    () => community.report(item.id, reason, reason === 'other' ? detail : ''),
                    'บันทึกรายงานแล้ว',
                  )} />
                <MenuRow busy={busy} label="ยกเลิก" onPress={() => { setMode('menu'); setError(''); }} />
              </>
            ) : (
              <>
                <Text style={p.description}>โพสต์นี้จะถูกนำออกจากชุมชนและรายการบันทึกของทุกคน</Text>
                <MenuRow busy={busy} label="ลบโพสต์" danger
                  onPress={() => void perform(() => community.deletePost(item.id), 'ลบโพสต์แล้ว')} />
                <MenuRow busy={busy} label="ยกเลิก" onPress={() => { setMode('menu'); setError(''); }} />
              </>
            )}
            {busy && (
              <Text accessibilityLiveRegion="polite" style={p.status}>
                กำลังดำเนินการ…
              </Text>
            )}
            {!!error && (
              <Text accessibilityLiveRegion="assertive" style={p.status}>
                {error}
              </Text>
            )}
            {!!manualLink && (
              <Text selectable style={p.description}>
                {manualLink}
              </Text>
            )}
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}
const p = StyleSheet.create({
  overlay: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: colors.photoOverlay,
  },
  sheet: {
    width: '100%',
    maxWidth: size.contentWidth,
    maxHeight: '85%',
    alignSelf: 'center',
    backgroundColor: colors.surface,
    borderTopLeftRadius: radius.card,
    borderTopRightRadius: radius.card,
  },
  handle: {
    width: 40,
    height: 4,
    borderRadius: radius.full,
    backgroundColor: colors.muted,
    alignSelf: 'center',
    marginTop: spacing.md,
  },
  heading: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.sm,
  },
  title: {
    flex: 1,
    textAlign: 'center',
    fontSize: fontSize.section,
    lineHeight: lineHeight.heading,
    color: colors.ink,
    fontWeight: '700',
  },
  close: {
    width: size.touchTarget,
    minHeight: size.touchTarget,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cross: { transform: [{ rotate: '45deg' }] },
  content: { paddingHorizontal: spacing.lg, paddingBottom: spacing.sm },
  row: {
    minHeight: 56,
    justifyContent: 'center',
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.sm,
    borderRadius: radius.control,
  },
  pressed: { backgroundColor: colors.field },
  disabled: { opacity: 0.6 },
  reason: { minHeight: size.touchTarget, borderRadius: radius.control, flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingHorizontal: spacing.sm, paddingVertical: spacing.sm },
  radio: { width: size.icon, height: size.icon, borderRadius: radius.full, borderWidth: size.border, borderColor: colors.muted, alignItems: 'center', justifyContent: 'center' },
  selectedRadio: { borderColor: colors.accentInk },
  radioDot: { width: spacing.sm, height: spacing.sm, borderRadius: radius.full, backgroundColor: colors.accentInk },
  detail: { marginTop: spacing.sm, padding: spacing.md, minHeight: size.touchTarget, borderRadius: radius.control, backgroundColor: colors.field, color: colors.ink, fontSize: fontSize.label },
  label: {
    fontSize: fontSize.body,
    lineHeight: lineHeight.body,
    color: colors.ink,
  },
  danger: { color: colors.danger },
  description: {
    fontSize: fontSize.body,
    lineHeight: lineHeight.body,
    color: colors.muted,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.sm,
  },
  status: {
    fontSize: fontSize.label,
    lineHeight: lineHeight.label,
    color: colors.muted,
    padding: spacing.sm,
  },
});
