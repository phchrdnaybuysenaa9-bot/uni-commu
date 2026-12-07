import {useCallback,useState} from 'react';
import {Pressable,ScrollView,StyleSheet,Text,View} from 'react-native';
import {router,useFocusEffect} from 'expo-router';
import {Action,Chips,Empty,Frame,Icon,s} from '@/components/community';
import {colors,fontSize,lineHeight,opacity,radius,size,spacing} from '@/constants/design-tokens';
import {useDemo} from './demo-context';
import type {PostNotification} from './community-api';

const activityLabels = { like: 'ถูกใจโพสต์ของคุณ', comment: 'แสดงความคิดเห็นบนโพสต์ของคุณ' };
export function NotificationsScreen(){
  const community=useDemo();
  const [filter,setFilter]=useState('ทั้งหมด');
  const unreadCount = community.postUnread;
  const refresh=community.refreshNotifications;
  useFocusEffect(useCallback(()=>{void refresh();},[refresh]));
  const announcementCount = filter === 'โพสต์ของฉัน' ? 0 : community.unreadAnnouncementCount;
  const announcementLabel = `มีประกาศใหม่ ${announcementCount} โพสต์`;
  const items=community.postNotifications.filter(item=>
    (filter!=='โพสต์ของฉัน'||item.kind!=='announcement')&&(filter!=='ประกาศ'||item.kind==='announcement')&&(filter!=='ยังไม่อ่าน'||!item.read)&&
    (item.kind !== 'announcement' || item.read || !announcementCount));
  const [loadingMore,setLoadingMore]=useState(false);
  async function more(){if(loadingMore)return;setLoadingMore(true);try{await community.moreNotifications();}finally{setLoadingMore(false);}}
  function openNotification(item: PostNotification) {
    void community.readNotification(item.id);
    router.push({
      pathname: '/post/[id]',
      params: { id: item.postId, from: 'notifications' },
    });
  }
  return <Frame title="การแจ้งเตือน" subtitle="ความเคลื่อนไหวในชุมชน">
    <ScrollView contentContainerStyle={s.scroll} keyboardShouldPersistTaps="handled">
      <View style={n.heading}>
        <Text accessibilityRole="header" style={n.title}>การแจ้งเตือน</Text>
        <View style={n.readRow}>
          <Text accessibilityLiveRegion="polite" style={n.description}>
            {unreadCount > 0 ? `ยังไม่อ่าน ${unreadCount} รายการ` : 'อ่านครบแล้ว'}
          </Text>
          {unreadCount > 0 && <Pressable
            accessibilityRole="button"
            accessibilityLabel="ทำเครื่องหมายอ่านแล้วทั้งหมด"
            onPress={() => void community.readNotification()}
            style={({ pressed }) => [n.readAll, pressed && n.readAllPressed]}
          >
            <Text style={n.readAllLabel}>อ่านแล้วทั้งหมด</Text>
          </Pressable>}
        </View>
      </View>
      <Chips dark values={['ทั้งหมด','โพสต์ของฉัน','ประกาศ','ยังไม่อ่าน']} value={filter} onChange={setFilter}/>
      {!!community.notificationsError&&<View style={n.status}><Text accessibilityLiveRegion="assertive" style={n.description}>{community.notificationsError}</Text><Action dark label="ลองโหลดการแจ้งเตือนอีกครั้ง" onPress={()=>void refresh()}/></View>}
      {community.notificationsLoading&&<Text accessibilityLiveRegion="polite" style={n.description}>กำลังโหลดการแจ้งเตือน…</Text>}
      {announcementCount > 0 && <Pressable
        accessibilityRole="button"
        accessibilityLabel={announcementLabel}
        onPress={() => router.navigate({ pathname: '/announcements', params: { visit: community.newRequestId() } })}
        style={[n.item, n.unread]}
      >
        <View style={[n.row, n.summary]}>
          <View style={n.avatar}><Icon name="announcement" color={colors.accentInk}/></View>
          <Text style={[n.copy, n.body, n.actor]}>{announcementLabel}</Text>
          <Icon name="arrow" color={colors.accentInk}/>
        </View>
      </Pressable>}
      {items.map(item => {
        const { kind } = item;
        const isAnnouncement = kind === 'announcement';
        const heading = isAnnouncement ? 'ประกาศ' : item.actor;
        const activity = isAnnouncement ? '' : ` ${activityLabels[kind]}`;
        return <Pressable key={item.id} accessibilityRole="button"
          accessibilityLabel={`${item.read?'อ่านแล้ว':'ยังไม่อ่าน'} ${heading}${activity} ${item.title}`}
          onPress={() => openNotification(item)}
          style={[n.item,!item.read&&n.unread]}>
          <View style={n.row}><View style={n.avatar}><Icon name={isAnnouncement?'announcement':kind==='like'?'heartFilled':'comment'} color={colors.accentInk}/></View>
            <View style={n.copy}><Text style={n.body}><Text style={n.actor}>{heading}</Text>{activity}</Text>
              <Text numberOfLines={2} style={n.description}>{item.title}</Text>
              {!!item.preview&&item.preview!==item.title&&<Text numberOfLines={2} style={n.description}>{item.preview}</Text>}
              <Text style={n.time}>{new Date(item.createdAt).toLocaleString('th-TH')}</Text>
            </View>{!item.read&&<View style={[s.dot,n.dot]}/>}</View>
        </Pressable>;
      })}
      {community.hasMoreNotifications&&<Action dark label={loadingMore?'กำลังโหลด…':'ดูการแจ้งเตือนก่อนหน้า'} disabled={loadingMore} onPress={()=>void more()}/>}
      {!community.notificationsLoading&&!announcementCount&&!items.length&&!community.notificationsError&&<Empty text="ยังไม่มีการแจ้งเตือนในหมวดนี้"/>}
    </ScrollView>
  </Frame>;
}
const n=StyleSheet.create({
  dot:{backgroundColor:colors.accentInk},
  heading:{paddingTop:spacing.lg,gap:spacing.xs},
  title:{color:colors.ink,fontSize:fontSize.title,lineHeight:36,fontWeight:'700'},
  description:{color:colors.muted,fontSize:fontSize.label,lineHeight:lineHeight.label},
  readRow:{flexDirection:'row',flexWrap:'wrap',alignItems:'center',justifyContent:'space-between',columnGap:spacing.sm},
  readAll:{justifyContent:'center',minHeight:size.touchTarget,paddingHorizontal:spacing.sm,borderRadius:radius.control},
  readAllPressed:{opacity:opacity.disabled},
  readAllLabel:{color:colors.accentInk,fontSize:fontSize.label,lineHeight:lineHeight.label,fontWeight:'700'},
  body:{color:colors.ink,fontSize:fontSize.body,lineHeight:lineHeight.body},
  actor:{fontWeight:'700'},
  time:{color:colors.muted,fontSize:fontSize.caption,lineHeight:lineHeight.caption},
  status:{gap:spacing.sm},
  item:{padding:spacing.lg,backgroundColor:colors.surface,borderWidth:size.border,borderColor:colors.border,borderRadius:radius.control,minHeight:size.touchTarget},
  unread:{backgroundColor:colors.selected},
  row:{flexDirection:'row',alignItems:'flex-start',gap:spacing.md},
  summary:{alignItems:'center'},
  copy:{flex:1,gap:spacing.xs},
  avatar:{width:size.avatar,height:size.avatar,alignItems:'center',justifyContent:'center',borderRadius:radius.full,backgroundColor:colors.surface},
});
