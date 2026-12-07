import { useCallback, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { colors, fontSize, lineHeight, size, spacing } from '@/constants/design-tokens';
import { ContentList, Frame, Icon } from '@/components/community';
import { useDemo } from './demo-context';

export function PostScreen() {
  const { id, from } = useLocalSearchParams<{ id?: string; from?: string }>();
  const demo = useDemo();
  const [checked, setChecked] = useState<{ id: string; available: boolean }>();
  const item = checked?.id === id && checked?.available ? demo.items.find(post => post.id === id) : undefined;
  const loadPost=demo.loadPost;
  useFocusEffect(useCallback(() => {
    if (!id) return;
    let active = true;
    void loadPost(id).then(available => { if (active) setChecked({ id, available }); });
    return () => { active = false; setChecked(undefined); };
  }, [id, loadPost]));
  function back() {
    if (router.canGoBack()) router.back();
    else if (from === 'feed') router.replace('/');
    else if (from === 'reports') router.replace('/reports');
    else router.replace(from === 'profile' ? '/profile' : from==='notifications'?'/notifications':'/explore');
  }
  const header = <View style={p.header}>
    <Pressable accessibilityRole="button" accessibilityLabel={from === 'reports' ? 'กลับไปรายงานโพสต์' : from === 'notifications' ? 'กลับไปหน้าแจ้งเตือน' : 'กลับจากโพสต์'} onPress={back} style={p.back}><View style={p.backIcon}><Icon name="arrow" color={colors.ink} large /></View></Pressable>
    <Text accessibilityRole="header" style={p.title}>{item?.announcement ? 'ประกาศ' : 'โพสต์'}</Text>
    <View style={p.back} />
  </View>;
  return <Frame title="โพสต์" subtitle="เรื่องราวในชุมชน" maxWidth={size.contentWidth}>
    <ContentList layout="feed" items={item ? [item] : []} header={header}
      emptyText={id && checked?.id !== id ? 'กำลังโหลดโพสต์…' : 'ไม่พบโพสต์นี้ ลองกลับไปค้นหาโพสต์อื่น'} />
  </Frame>;
}

const p = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', minHeight: 64, padding: spacing.sm, backgroundColor: colors.surface },
  back: { width: size.touchTarget, minHeight: size.touchTarget, justifyContent: 'center', alignItems: 'center' },
  backIcon: { transform: [{ rotate: '180deg' }] },
  title: { flex: 1, color: colors.ink, fontSize: fontSize.section, lineHeight: lineHeight.heading, fontWeight: '700', textAlign: 'center' },
});
