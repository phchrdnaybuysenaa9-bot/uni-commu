import { useCallback,useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { router,useFocusEffect } from 'expo-router';
import { BrandLogo } from '@/components/brand-logo';
import { Chips, ContentList, Frame, Icon } from '@/components/community';
import { PostComposer, type PostDraft } from '@/components/community/post-composer';
import { colors, fontSize, lineHeight, size, spacing } from '@/constants/design-tokens';
import { useAuth } from '@/features/auth/auth-context';
import { useDemo } from './demo-context';

export function FeedScreen() {
  const demo = useDemo();
  const { session } = useAuth();
  const canPublishAnnouncements = demo.catalog?.canClassify === true;
  const checkingPublisher = session?.user.role === 'department' && !demo.catalog && demo.loading;
  const refreshNotifications=demo.refreshNotifications;
  useFocusEffect(useCallback(()=>{void refreshNotifications();},[refreshNotifications]));
  const [category, setCategory] = useState('ทั้งหมด');
  const [composing, setComposing] = useState<'post' | 'announcement' | null>(null);
  const [draft, setDraft] = useState<PostDraft>({ body: '', category:'ชีวิตในมหาวิทยาลัย' });
  const [publishing,setPublishing]=useState(false);
  const [publishError,setPublishError]=useState('');
  const [dismissedAnnouncement, setDismissedAnnouncement] = useState<string | null>(null);
  const inFlight=useRef(false);
  const pending=useRef<{signature:string;id:string}|null>(null);
  async function publish() {
    if(inFlight.current)return;
    inFlight.current=true;setPublishing(true);setPublishError('');
    try{
      let mediaId=draft.photo?.mediaId;
      if(draft.photo && !mediaId){
        mediaId=(await demo.upload(draft.photo.base64)).id;
        setDraft({...draft,photo:{...draft.photo,mediaId}});
      }
      const target = composing === 'announcement' ? draft.target ?? { facultyIds: [], programIds: [] } : undefined;
      const signature=JSON.stringify([draft.body,draft.category,mediaId,target]);
      if(pending.current?.signature!==signature)pending.current={signature,id:demo.newRequestId()};
      await demo.publish(draft.body,draft.category,pending.current.id,mediaId,target);
      pending.current=null;setDraft({body:'',category:'ชีวิตในมหาวิทยาลัย'});
      setCategory('ทั้งหมด');demo.setCategory('');setComposing(null);
    }catch(e){setPublishError(e instanceof Error?e.message:`เผยแพร่${composing === 'announcement' ? 'ประกาศ' : 'โพสต์'}ไม่ได้ กรุณาลองอีกครั้ง`);}
    finally{inFlight.current=false;setPublishing(false);}
  }
  const items = demo.items.filter(item => item.kind === 'post' && demo.feedIds.includes(item.id) &&
    (category === 'ทั้งหมด' || item.category === category));
  const latestAnnouncement = demo.latestUnreadAnnouncementId;
  const announcementLabel = `มีประกาศใหม่ ${demo.unreadAnnouncementCount} โพสต์`;

  const header = <View style={f.header}>
    <View style={f.toolbar}>
      {demo.readOnly?<View style={f.iconButton}/>:<Pressable accessibilityRole="button" accessibilityLabel={canPublishAnnouncements ? 'สร้างประกาศ' : 'สร้างโพสต์'} disabled={checkingPublisher} onPress={() => setComposing(canPublishAnnouncements ? 'announcement' : 'post')} style={f.iconButton}><Icon name="plus" color={checkingPublisher ? colors.muted : colors.ink} large /></Pressable>}
      <View style={f.brand}>
        <BrandLogo dimension={32} />
        <Text accessibilityRole="header" style={f.name}>UniCommu</Text>
      </View>
      <View style={f.iconButton} />
    </View>
    <View style={f.categories}>
      <Chips dark wrap values={['ทั้งหมด', 'เรื่องเรียน', 'กิจกรรม', 'ชีวิตในมหาวิทยาลัย']} value={category}
        onChange={value => { setCategory(value); demo.setCategory(value === 'ทั้งหมด' ? '' : value); }} />
    </View>
    {category === 'ทั้งหมด' && latestAnnouncement && latestAnnouncement !== dismissedAnnouncement && <View style={f.announcement}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={announcementLabel}
        onPress={() => router.navigate({ pathname: '/announcements', params: { visit: demo.newRequestId() } })}
        style={({ pressed }) => [f.announcementLink, pressed && f.pressed]}
      >
        <Icon name="announcement" color={colors.accentInk} />
        <Text style={f.announcementTitle}>{announcementLabel}</Text>
      </Pressable>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="ปิดป้ายประกาศ"
        onPress={() => setDismissedAnnouncement(latestAnnouncement)}
        style={({ pressed }) => [f.iconButton, f.announcementClose, pressed && f.pressed]}
      >
        <View style={f.closeIcon}><Icon name="plus" color={colors.ink} /></View>
      </Pressable>
    </View>}
  </View>;

  return <Frame title="ชุมชนมหาวิทยาลัย" subtitle="เรื่องเรียน เรื่องเพื่อน และทุกวันของพวกเรา" maxWidth={size.contentWidth}>
    <ContentList layout="feed" items={items} emptyText={demo.loading?'กำลังโหลดโพสต์…':demo.error?'ยังโหลดโพสต์ไม่ได้':demo.readOnly?'ยังไม่มีโพสต์ในหมวดนี้':'ยังไม่มีโพสต์ในหมวดนี้ เริ่มแบ่งปันเรื่องราวเป็นคนแรกได้เลย'} header={header} refreshing={demo.loading} onRefresh={()=>void demo.refresh()} onEndReached={()=>void demo.loadMore()} loadingMore={demo.loadingMore} />
    {!demo.readOnly&&composing && <PostComposer draft={draft} onChangeDraft={value=>{setDraft(value);setPublishError('');}} onClose={() => setComposing(null)} onPublish={()=>void publish()} publishing={publishing} error={publishError} mediaEnabled={demo.mediaEnabled} announcementCatalog={composing === 'announcement' ? demo.catalog ?? undefined : undefined} />}
  </Frame>;
}

const f = StyleSheet.create({
  announcement: { flexDirection: 'row', alignItems: 'stretch', backgroundColor: colors.selected },
  announcementLink: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: spacing.md, padding: spacing.lg },
  announcementClose: { marginRight: spacing.sm },
  closeIcon: { transform: [{ rotate: '45deg' }] },
  pressed: { opacity: 0.7 },
  announcementTitle:{flex:1,color:colors.ink,fontSize:fontSize.label,lineHeight:lineHeight.label,fontWeight:'700'},
  header: { backgroundColor: colors.surface },
  toolbar: { minHeight: 56, paddingHorizontal: spacing.lg, paddingVertical: spacing.xs, flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  iconButton: { width: size.touchTarget, minHeight: size.touchTarget, alignItems: 'center', justifyContent: 'center' },
  brand: { flex: 1, minWidth: 0, minHeight: size.touchTarget, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.sm },
  name: { color: colors.ink, fontSize: fontSize.section, lineHeight: lineHeight.heading, fontWeight: '800' },
  categories: { paddingHorizontal: spacing.lg },
});
