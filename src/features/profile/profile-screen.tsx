import { useCallback, useEffect, useRef, useState } from 'react';
import { Keyboard, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { Link, router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useReducedMotion } from 'react-native-reanimated';
import * as ImagePicker from 'expo-image-picker';
import { colors, size } from '@/constants/design-tokens';
import { Frame, Icon } from '@/components/community';
import { PostGrid } from '@/components/community/post-grid';
import { UserAvatar } from '@/components/community/user-avatar';
import { useAuth } from '@/features/auth/auth-context';
import { roleLabels } from '@/features/auth/role-labels';
import { useDemo } from '@/features/community/demo-context';
import { useWebKeyboardInset } from '@/hooks/use-web-keyboard-inset';
import { p } from './styles';

type LibraryTab = 'posts' | 'saved';
const libraryTabs = [
  { key: 'posts', label: 'โพสต์', accessibilityLabel: 'โพสต์ของฉัน', icon: 'community' },
  { key: 'saved', label: 'บันทึก', accessibilityLabel: 'รายการบันทึก', icon: 'bookmark' },
] as const;

function ProfileSettings({ name, avatarUrl, onSave, onClose }: {
  name: string;
  avatarUrl?: string;
  onSave: (name: string, avatarBase64?: string) => Promise<void>;
  onClose: () => void;
}) {
  const { logout } = useAuth();
  const reduceMotion = useReducedMotion();
  const keyboardInset = useWebKeyboardInset();
  const [draft, setDraft] = useState(name);
  const [photo, setPhoto] = useState<{ uri: string; base64: string }>();
  const [rules, setRules] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const savingRef = useRef(false);
  const photoSelection = useRef(0);
  const previewUri = photo?.uri;
  const canSave = !!draft.trim() && !saving;

  useEffect(() => () => {
    if (previewUri?.startsWith('blob:')) URL.revokeObjectURL(previewUri);
  }, [previewUri]);

  function close() {
    if (savingRef.current) return;
    photoSelection.current++;
    Keyboard.dismiss();
    onClose();
  }

  async function choosePhoto() {
    if (savingRef.current) return;
    const selection = ++photoSelection.current;
    setSaveError('');
    Keyboard.dismiss();
    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'], allowsEditing: true, aspect: [1, 1], base64: true, quality: 0.85,
      });
      if (result.canceled) return;
      const image = result.assets[0];
      const current = photoSelection.current === selection && !savingRef.current;
      const usable = !!image?.base64 && image.base64.length <= 7_000_000;
      if (current && usable) setPhoto({ uri: image.uri, base64: image.base64! });
      else if (image?.uri.startsWith('blob:')) URL.revokeObjectURL(image.uri);
      if (current && !usable) {
        setSaveError('กรุณาเลือกรูป JPG, PNG หรือ WebP ขนาดไม่เกิน 5 MB');
      }
    } catch {
      if (photoSelection.current === selection && !savingRef.current) {
        setSaveError('เปิดคลังรูปไม่ได้ กรุณาลองอีกครั้ง');
      }
    }
  }

  async function save() {
    if (!canSave || savingRef.current) return;
    savingRef.current = true;
    photoSelection.current++;
    setSaving(true);
    setSaveError('');
    Keyboard.dismiss();
    try {
      await onSave(draft.trim(), photo?.base64);
      onClose();
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : 'บันทึกโปรไฟล์ไม่ได้ กรุณาลองอีกครั้ง');
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }

  return <Modal visible animationType={reduceMotion ? 'none' : 'slide'} onRequestClose={close} supportedOrientations={['portrait', 'landscape']}>
    <SafeAreaView style={p.safe}>
      <KeyboardAvoidingView style={[p.safe, { paddingBottom: keyboardInset }]} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <View style={p.settingsHeader}><Text accessibilityRole="header" style={p.heading}>แก้ไขโปรไฟล์</Text><Pressable accessibilityRole="button" accessibilityLabel="ปิดการตั้งค่าโปรไฟล์" disabled={saving} onPress={close} style={p.iconButton}><View style={p.closeIcon}><Icon name="plus" color={colors.ink} /></View></Pressable></View>
      <ScrollView contentContainerStyle={p.settingsContent} keyboardShouldPersistTaps="handled">
        <View style={p.avatarSettings}>
          <UserAvatar uri={photo?.uri ?? avatarUrl} style={p.avatar}><Text style={p.initial}>{Array.from(draft.trim() || name)[0]}</Text></UserAvatar>
          <Pressable accessibilityRole="button" disabled={saving} onPress={() => void choosePhoto()} style={[p.editButton, saving && p.disabled]}>
            <Icon name="edit" color={colors.ink} />
            <Text style={p.label}>เปลี่ยนรูปโปรไฟล์</Text>
          </Pressable>
        </View>
        <Text style={p.label}>ชื่อแสดงผล</Text>
        <TextInput accessibilityLabel="ชื่อแสดงผล" value={draft} onChangeText={value => { setDraft(value); setSaveError(''); }} editable={!saving} maxLength={100} style={p.input} />
        {!!saveError && <Text accessibilityLiveRegion="assertive" style={p.saveError}>{saveError}</Text>}
        <Pressable accessibilityRole="button" disabled={!canSave} accessibilityState={{ disabled: !canSave, busy: saving }} onPress={() => void save()} style={[p.editButton, !canSave && p.disabled]}>
          <Text style={p.label}>{saving ? 'กำลังบันทึก…' : 'บันทึกโปรไฟล์'}</Text>
        </Pressable>
        <Text style={p.meta}>อีเมลใช้สำหรับยืนยันตัวตน และไม่แสดงบนโปรไฟล์</Text>
        <Pressable accessibilityRole="button" aria-expanded={rules} onPress={() => setRules(!rules)} style={p.settingsRow}><Icon name="shield" color={colors.ink} /><Text style={p.label}>กติกาและมารยาทชุมชน</Text></Pressable>
        {rules && <Text style={p.meta}>เคารพผู้อื่น ห้ามเนื้อหา 18+ การคุกคาม และเผยข้อมูลส่วนตัว รายงานเนื้อหาที่ไม่เหมาะสมได้จากเมนูโพสต์</Text>}
        <Pressable accessibilityRole="button" disabled={saving} onPress={() => { onClose(); router.navigate('/notifications'); }} style={p.settingsRow}><Icon name="bell" color={colors.ink} /><Text style={p.label}>การแจ้งเตือนของฉัน</Text></Pressable>
        <Pressable accessibilityRole="button" disabled={saving} onPress={() => { onClose(); logout(); }} style={p.settingsRow}><Text style={p.label}>ออกจากระบบ</Text></Pressable>
        <Link href="https://icons8.com" style={p.meta}>Icons by Icons8</Link>
      </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  </Modal>;
}

export function ProfileScreen() {
  const { session, changeProfile } = useAuth();
  const demo = useDemo();
  const loadLibrary=demo.loadLibrary;
  useFocusEffect(useCallback(() => { void loadLibrary(); }, [loadLibrary]));
  const { tab: requestedTab } = useLocalSearchParams<{ tab?: string }>();
  const tab: LibraryTab = requestedTab === 'saved' ? 'saved' : 'posts';
  const name = session?.name ?? 'สมาชิกชุมชน';
  const avatarUrl = session?.user.avatarUrl;
  const [settings, setSettings] = useState(false);
  const [savedFilter, setSavedFilter] = useState('ทั้งหมด');
  const ownPosts = demo.items.filter(item => !item.hiddenByReports && demo.ownPostIds.includes(item.id));
  const saved = demo.items.filter(item => !item.hiddenByReports && demo.saved.includes(item.id));
  const visibleSaved = savedFilter === 'ทั้งหมด' ? saved : saved.filter(item => {
    const isAnnouncement = item.kind === 'announcement' || !!item.announcement;
    return savedFilter === 'ประกาศ' ? isAnnouncement : !isAnnouncement;
  });
  const items = tab === 'posts' ? ownPosts : visibleSaved;
  const stats = [
    { key: 'posts', count: ownPosts.length, label: 'โพสต์' },
    { key: 'saved', count: saved.length, label: 'บันทึก' },
  ] as const;
  const selectTab = (next: LibraryTab) => router.setParams({ tab: next });

  const header = <View>
    <View style={p.header}><Text accessibilityRole="header" numberOfLines={1} style={p.heading}>{name}</Text><Pressable accessibilityRole="button" accessibilityLabel="การตั้งค่าโปรไฟล์" onPress={() => setSettings(true)} style={p.iconButton}><Icon name="more" color={colors.ink} large /></Pressable></View>
    <View style={p.profile}>
      <View style={p.identity}>
        <UserAvatar uri={avatarUrl} style={p.avatar}><Text style={p.initial}>{Array.from(name)[0]}</Text></UserAvatar>
        <View style={p.stats}>
          {stats.map(stat => <Pressable key={stat.key} accessibilityRole="button" accessibilityLabel={`ดู${stat.label} ${stat.count} รายการ`} onPress={() => selectTab(stat.key)} style={p.stat}><Text style={p.count}>{stat.count}</Text><Text style={p.statLabel}>{stat.label}</Text></Pressable>)}
        </View>
      </View>
      <Text style={p.label}>{session ? roleLabels[session.user.role] : 'สมาชิก'}</Text>
      <Text style={p.meta}>พื้นที่ของคุณในชุมชนมหาวิทยาลัย</Text>
      <Pressable accessibilityRole="button" accessibilityLabel="แก้ไขโปรไฟล์" onPress={() => setSettings(true)} style={p.editButton}><Icon name="edit" color={colors.ink} /><Text style={p.label}>แก้ไขโปรไฟล์</Text></Pressable>
      {session?.user.role === 'admin' && <Pressable accessibilityRole="button" onPress={() => router.push('/admin')} style={p.editButton}><Icon name="shield" color={colors.accentInk} /><Text style={p.label}>จัดการสิทธิ์</Text></Pressable>}
      {session?.user.role === 'admin' && <Pressable accessibilityRole="button" onPress={() => router.push('/reports')} style={p.editButton}><Icon name="flag" color={colors.accentInk} /><Text style={p.label}>รายงานโพสต์</Text></Pressable>}
    </View>
    <View accessibilityRole="tablist" accessibilityLabel="เนื้อหาโปรไฟล์" style={p.tabs}>
      {libraryTabs.map(option => <Pressable key={option.key} accessibilityRole="tab" accessibilityLabel={option.accessibilityLabel} aria-selected={tab === option.key} onPress={() => selectTab(option.key)} style={[p.tab, tab === option.key && p.activeTab]}><Icon name={option.icon} color={tab === option.key ? colors.ink : colors.muted} /><Text style={[p.tabLabel, tab === option.key && p.activeLabel]}>{option.label}</Text></Pressable>)}
    </View>
    {tab === 'saved' && <View style={p.savedHeader}><Text style={p.meta}>รายการที่บันทึกไว้ เห็นได้เฉพาะคุณ</Text><View style={p.savedFilters}>{['ทั้งหมด', 'โพสต์', 'ประกาศ'].map(filter => <Pressable key={filter} accessibilityRole="button" accessibilityLabel={`กรองรายการบันทึก ${filter}`} aria-pressed={savedFilter === filter} onPress={() => setSavedFilter(filter)} style={[p.savedFilter, savedFilter === filter && p.selectedFilter]}><Text style={p.tabLabel}>{filter}</Text></Pressable>)}</View></View>}
  </View>;

  return <Frame title="โปรไฟล์" subtitle="ตัวตนของคุณในชุมชน" maxWidth={size.contentWidth}>
    <PostGrid items={items} header={header} emptyText={tab === 'saved' ? demo.readOnly?'ยังไม่มีรายการบันทึก':'ยังไม่มีรายการบันทึก กดบุ๊กมาร์กใต้โพสต์เพื่อเก็บไว้อ่าน' : demo.readOnly?'ยังไม่มีโพสต์ของบัญชีนี้':'ยังไม่มีโพสต์ของคุณ สร้างโพสต์ใหม่ได้จากหน้าแรก'} onOpen={item => router.push({ pathname: '/post/[id]', params: { id: item.id, from: 'profile' } })} />
    {settings && <ProfileSettings name={name} avatarUrl={avatarUrl} onSave={changeProfile} onClose={() => setSettings(false)} />}
  </Frame>;
}
