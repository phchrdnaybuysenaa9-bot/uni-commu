import {useCallback,useEffect,useRef,useState} from 'react';
import {StyleSheet,Text,View} from 'react-native';
import {useFocusEffect} from 'expo-router';
import {FilterOverlay,defaultFilters,type FilterValues} from '@/components/community/filter-overlay';
import {Action,ContentList,Field,Frame} from '@/components/community';
import {colors,fontSize,lineHeight,size,spacing} from '@/constants/design-tokens';
import {useDemo} from './demo-context';
import {useAnnouncementFeed} from './use-announcement-feed';
import type {ApiPost} from './community-api';

function sinceDate(date:string){
  if(date==='ทุกช่วงเวลา')return '';
  const parts=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Bangkok',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date());
  const part=(type:string)=>parts.find(p=>p.type===type)?.value;
  const midnight=Date.parse(`${part('year')}-${part('month')}-${part('day')}T00:00:00+07:00`);
  return new Date(midnight-(date==='7 วันล่าสุด'?6*86400000:0)).toISOString();
}
export function AnnouncementsScreen(){
  const community=useDemo();
  const [search,setSearch]=useState('');
  const [query,setQuery]=useState('');
  const [filters,setFilters]=useState<FilterValues>(defaultFilters);
  const [choosing,setChoosing]=useState(false);
  const opened = useRef(new Set<string>());
  const { readAnnouncements } = community;
  const recordPage = useCallback((posts: ApiPost[]) => {
    for (const post of posts) {
      if (post.announcement?.unread) opened.current.add(post.id);
    }
  }, []);
  useFocusEffect(useCallback(() => () => {
    const postIds = [...opened.current];
    opened.current.clear();
    if (postIds.length) void readAnnouncements(postIds);
  }, [readAnnouncements]));
  useEffect(()=>{const timer=setTimeout(()=>setQuery(search.trim()),250);return()=>clearTimeout(timer);},[search]);
  const programs = community.catalog?.programs ?? [];
  const programId = programs.find(program => program.name === filters.program)?.id ?? '';
  const feed=useAnnouncementFeed({programId,category:filters.category==='ทั้งหมด'?'':filters.category,q:query,since:sinceDate(filters.date)},recordPage);
  const items=feed.ids.flatMap(id=>{
    const item=community.items.find(item=>item.id===id);
    return item?.announcement?[item]:[];
  });
  const header=<View style={a.header}>
    <Text accessibilityRole="header" style={a.title}>ประกาศ</Text>
    <Text style={a.description}>ข่าวสารคณะวิทยาศาสตร์และเทคโนโลยี</Text>
    <Field placeholder="ค้นหาประกาศ ชื่อผู้โพสต์ หรือ #แท็ก" value={search} onChangeText={setSearch}/>
    <View style={a.actions}><Action dark icon="filter" label="ตัวกรอง" onPress={()=>setChoosing(true)}/><Action dark label="ล้างตัวกรอง" onPress={()=>{setSearch('');setQuery('');setFilters(defaultFilters);}}/></View>
    <Text style={a.description}>{filters.program} · {filters.category} · {filters.date}</Text>
    {!!feed.error&&<><Text accessibilityLiveRegion="assertive" style={a.error}>{feed.error}</Text><Action dark label="ลองโหลดประกาศอีกครั้ง" onPress={()=>void feed.refresh()}/></>}
  </View>;
  return <Frame title="ประกาศ" subtitle="ข่าวสารของชุมชน" maxWidth={size.contentWidth}>
    <ContentList layout="feed" showNewAnnouncements items={items} header={header} emptyText={feed.loading?'กำลังโหลดประกาศ…':feed.error?'ยังโหลดประกาศไม่ได้':'ยังไม่มีประกาศที่ตรงกับตัวกรอง'}
      refreshing={feed.refreshing} onRefresh={()=>void feed.refresh()} onEndReached={()=>void feed.more()} loadingMore={feed.loadingMore}/>
    {choosing&&<FilterOverlay programNames={programs.map(program => program.name)} value={filters} onClose={()=>setChoosing(false)} onApply={value=>{setFilters(value);setChoosing(false);}}/>}
  </Frame>;
}
const a=StyleSheet.create({
  header:{paddingHorizontal:spacing.lg,paddingTop:spacing.xl,paddingBottom:spacing.lg,gap:spacing.sm},
  title:{color:colors.ink,fontSize:fontSize.title,lineHeight:lineHeight.heading,fontWeight:'700'},
  description:{color:colors.muted,fontSize:fontSize.label,lineHeight:lineHeight.label},
  actions:{flexDirection:'row',flexWrap:'wrap',gap:spacing.sm},
  error:{color:colors.danger,fontSize:fontSize.label,lineHeight:lineHeight.label},
});
