import { useState } from 'react';
import { Keyboard, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useReducedMotion } from 'react-native-reanimated';
import { StatusBar } from 'expo-status-bar';
import { colors, fontSize, lineHeight, radius, size, spacing } from '@/constants/design-tokens';
import { useAuth } from '@/features/auth/auth-context';
import type { AnnouncementTarget, CommunityCatalog } from '@/features/community/community-api';
import { useWebKeyboardInset } from '@/hooks/use-web-keyboard-inset';
import { Action } from './action';
import { CommentAvatar } from './comment-row';
import { PostPhotoCover } from './post-photo-cover';
import { Chips } from './chips';
import { Checkbox } from './checkbox';

export type PostDraft = { body: string; category: string; photo?: { uri:string; base64:string; width:number; height:number; mediaId?:string }; target?: AnnouncementTarget };

export function PostComposer({ draft, onChangeDraft, onClose, onPublish, publishing=false, error='', mediaEnabled=false, announcementCatalog }: {
  draft: PostDraft;
  onChangeDraft: (draft: PostDraft) => void;
  onClose: () => void;
  onPublish: () => void;
  publishing?: boolean;
  error?: string;
  mediaEnabled?: boolean;
  announcementCatalog?: Pick<CommunityCatalog, 'faculties' | 'programs'>;
}) {
  const [photoError,setPhotoError]=useState('');
  const [picking,setPicking]=useState(false);
  const { session } = useAuth();
  const reduceMotion = useReducedMotion();
  const keyboardInset = useWebKeyboardInset();
  const canPublish = !!draft.body.trim() && !publishing && !picking;
  const contentName = announcementCatalog ? 'ประกาศ' : 'โพสต์';
  const { facultyIds = [], programIds = [] } = draft.target ?? {};

  function changeFaculty(facultyId: string, checked: boolean) {
    const removedPrograms = announcementCatalog?.programs.filter(program => program.faculty_id === facultyId);
    onChangeDraft({ ...draft, target: {
      facultyIds: checked ? [...facultyIds, facultyId] : facultyIds.filter(id => id !== facultyId),
      programIds: checked ? programIds : programIds.filter(id => !removedPrograms?.some(program => program.id === id)),
    } });
  }
  async function pickPhoto() {
    setPicking(true);setPhotoError('');
    try {
      const selected=await ImagePicker.launchImageLibraryAsync({mediaTypes:['images'],base64:true,quality:0.85});
      if(selected.canceled)return;
      const image=selected.assets[0];
      if(!image.base64 || image.base64.length>7_000_000){setPhotoError('กรุณาเลือกรูป JPG, PNG หรือ WebP ขนาดไม่เกิน 5 MB');return;}
      onChangeDraft({...draft,photo:{uri:image.uri,base64:image.base64,width:image.width,height:image.height}});
    }catch{setPhotoError('เปิดคลังรูปไม่ได้ กรุณาตรวจสิทธิ์การเข้าถึงรูปแล้วลองอีกครั้ง');}
    finally{setPicking(false);}
  }
  function close() {
    if(publishing)return;
    Keyboard.dismiss();
    onClose();
  }

  return <Modal visible animationType={reduceMotion ? 'none' : 'slide'} onRequestClose={close} supportedOrientations={['portrait', 'landscape']}>
    <SafeAreaView style={p.safe}>
      <StatusBar style="light" />
      <KeyboardAvoidingView style={[p.safe, { paddingBottom: keyboardInset }]} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View style={p.header}>
          <Pressable accessibilityRole="button" accessibilityLabel={`ปิดหน้าสร้าง${contentName}`} disabled={publishing} onPress={close} style={p.headerAction}><Text style={p.cancel}>ยกเลิก</Text></Pressable>
          <Text accessibilityRole="header" style={p.title}>สร้าง{contentName}</Text>
          <Pressable accessibilityRole="button" accessibilityLabel={`เผยแพร่${contentName}`} disabled={!canPublish} accessibilityState={{ disabled: !canPublish, busy:publishing }} onPress={() => { Keyboard.dismiss(); onPublish(); }} style={p.headerAction}><Text style={[p.publish, !canPublish && p.disabled]}>{publishing?'กำลังส่ง…':'เผยแพร่'}</Text></Pressable>
        </View>
        <ScrollView style={p.scroll} contentContainerStyle={p.content} keyboardShouldPersistTaps="handled">
          <View style={p.identity}>
            <CommentAvatar name={session?.name ?? 'คุณ'} avatarUrl={session?.user.avatarUrl} />
            <View style={p.identityText}><Text style={p.author}>{session?.name ?? 'คุณ'}</Text><Text style={p.hint}>{announcementCatalog ? 'เมื่อเผยแพร่ ระบบจะแจ้งเตือนทุกคนในแอป' : 'แชร์กับชุมชนมหาวิทยาลัย'}</Text></View>
          </View>
          <TextInput accessibilityLabel={`เนื้อหา${contentName}`} placeholder={announcementCatalog ? 'เขียนประกาศ…' : 'อยากแบ่งปันอะไรกับเพื่อน ๆ ใส่ #แฮชแท็ก ได้ที่นี่'} placeholderTextColor={colors.muted} value={draft.body} onChangeText={body => onChangeDraft({ ...draft, body })} editable={!publishing} multiline maxLength={2000} autoFocus={!announcementCatalog} style={p.input} />
          {!publishing && <Chips dark values={['เรื่องเรียน','กิจกรรม','ชีวิตในมหาวิทยาลัย']} value={draft.category} onChange={category=>onChangeDraft({...draft,category})} />}
          {!!announcementCatalog?.faculties.length && !publishing && <View style={p.targets}>
            <Text accessibilityRole="header" style={p.author}>คณะและสาขาที่เกี่ยวข้อง</Text>
            <Text style={p.hint}>เลือกคณะเพื่อระบุสาขาได้มากกว่าหนึ่งสาขา หรือเว้นไว้สำหรับประกาศทั่วไป</Text>
            {announcementCatalog.faculties.map(faculty => <View key={faculty.id}>
              <Checkbox dark label={faculty.name} checked={facultyIds.includes(faculty.id)} onChange={checked => changeFaculty(faculty.id, checked)} />
              {facultyIds.includes(faculty.id) && <View style={p.programs}>
                {announcementCatalog.programs.filter(program => program.faculty_id === faculty.id).map(program =>
                  <Checkbox key={program.id} dark label={`วท.บ. สาขา${program.name}`} checked={programIds.includes(program.id)} onChange={checked => onChangeDraft({ ...draft, target: {
                    facultyIds,
                    programIds: checked ? [...programIds, program.id] : programIds.filter(id => id !== program.id),
                  } })} />
                )}
              </View>}
            </View>)}
          </View>}
          {!publishing && !picking && mediaEnabled && <Action dark icon="plus" label={draft.photo?'นำรูปออก':'เพิ่มรูปภาพ'} selected={!!draft.photo} onPress={()=>draft.photo?onChangeDraft({...draft,photo:undefined}):void pickPhoto()} />}
          {picking && <Text style={p.hint}>กำลังเลือกรูป…</Text>}
          {!mediaEnabled && <Text style={p.hint}>ขณะนี้เผยแพร่ได้เฉพาะข้อความ</Text>}
          {draft.photo && <PostPhotoCover photo={draft.photo} title="รูปแนบโพสต์" category={draft.category} layout="feed" />}
          {!!(error||photoError) && <Text accessibilityLiveRegion="assertive" style={p.hint}>{error||photoError}</Text>}
          <Text style={p.hint}>เคารพซึ่งกันและกัน ไม่โพสต์เนื้อหา 18+ ไม่คุกคาม และไม่เผยข้อมูลส่วนตัวของผู้อื่น</Text>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  </Modal>;
}

const p = StyleSheet.create({
  safe: { flex: 1, minHeight: 0, backgroundColor: colors.surface },
  header: { width: '100%', maxWidth: size.contentWidth, alignSelf: 'center', flexDirection: 'row', alignItems: 'center', paddingHorizontal: spacing.sm, paddingVertical: spacing.sm },
  headerAction: { minHeight: size.touchTarget, minWidth: size.touchTarget, paddingHorizontal: spacing.sm, justifyContent: 'center', alignItems: 'center' },
  title: { flex: 1, textAlign: 'center', fontSize: fontSize.section, lineHeight: lineHeight.heading, fontWeight: '700', color: colors.ink },
  cancel: { fontSize: fontSize.label, color: colors.muted },
  publish: { fontSize: fontSize.label, fontWeight: '700', color: colors.accentInk },
  disabled: { color: colors.muted },
  scroll: { flex: 1 },
  content: { width: '100%', maxWidth: size.contentWidth, alignSelf: 'center', padding: spacing.lg, gap: spacing.lg },
  identity: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  identityText: { flex: 1, gap: spacing.xs },
  author: { color: colors.ink, fontSize: fontSize.body, lineHeight: lineHeight.body, fontWeight: '700' },
  hint: { color: colors.muted, fontSize: fontSize.caption, lineHeight: lineHeight.caption },
  targets: { gap: spacing.sm, padding: spacing.lg, backgroundColor: colors.background, borderWidth: size.border, borderColor: colors.border, borderRadius: radius.card },
  programs: { paddingTop: spacing.xs, borderTopWidth: size.border, borderTopColor: colors.border },
  input: { minHeight: 104, fontSize: fontSize.body, lineHeight: lineHeight.body, color: colors.ink, padding: spacing.md, textAlignVertical: 'top', backgroundColor: colors.field, borderRadius: radius.control, borderWidth: size.border, borderColor: colors.border },
});
