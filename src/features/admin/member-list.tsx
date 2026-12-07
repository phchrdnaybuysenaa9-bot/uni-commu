import {useEffect,useState} from 'react';
import {Pressable,Text,TextInput,View} from 'react-native';
import {Action} from '@/components/community';
import {colors} from '@/constants/design-tokens';
import { roleLabels } from '@/features/auth/role-labels';
import {getRoleMembers,type MemberPage,type RoleMember} from './admin-api';
import {a} from './styles';

const filters=[{label:'ทั้งหมด',value:''},{label:roleLabels.admin,value:'admin'},{label:roleLabels.department,value:'department'}];
export function MemberList({token,currentId,refreshKey,disabled,onSelect}:{
  token:string;currentId:string;refreshKey:number;disabled:boolean;onSelect:(member:RoleMember,remove:boolean)=>void;
}){
  const [role,setRole]=useState('');
  const [draft,setDraft]=useState('');
  const [q,setQ]=useState('');
  const [after,setAfter]=useState('');
  const [retry,setRetry]=useState(0);
  const requestKey=JSON.stringify([token,role,q,after,refreshKey,retry]);
  const [result,setResult]=useState<{key:string;page:MemberPage|null;error:string}|null>(null);
  const loading=result?.key!==requestKey;
  const page=loading?null:result?.page;
  const error=loading?'':result?.error;
  useEffect(()=>{
    let active=true;
    getRoleMembers(token,{role,q,after}).then(page=>{if(active)setResult({key:requestKey,page,error:''});})
      .catch(reason=>{if(active)setResult({key:requestKey,page:null,error:reason instanceof Error?reason.message:'โหลดรายชื่อไม่สำเร็จ'});});
    return()=>{active=false;};
  },[token,role,q,after,refreshKey,retry,requestKey]);
  const busy=disabled||loading;
  function search(){setAfter('');setQ(draft.trim());setRetry(value=>value+1);}
  return <View style={a.section}>
    <Text accessibilityRole="header" style={a.sectionTitle}>รายชื่อผู้มีสิทธิ์</Text>
    <TextInput accessibilityLabel="ค้นหารายชื่อด้วยชื่อหรืออีเมล" value={draft} onChangeText={setDraft}
      placeholder="ค้นหาชื่อหรืออีเมล" placeholderTextColor={colors.muted} editable={!disabled}
      autoCapitalize="none" autoCorrect={false} maxLength={120} returnKeyType="search" onSubmitEditing={search} style={a.input}/>
    <Action dark label="ค้นหารายชื่อ" disabled={busy} onPress={search}/>
    <View accessibilityLabel="กรองรายชื่อตามสิทธิ์" style={a.filters}>
      {filters.map(filter=><Pressable key={filter.value} accessibilityRole="button" accessibilityLabel={`รายชื่อ${filter.label}`}
        accessibilityState={{selected:role===filter.value,disabled:busy}} aria-pressed={role===filter.value} disabled={busy}
        onPress={()=>{setAfter('');setRole(filter.value);}}
        style={({pressed})=>[a.filter,role===filter.value&&a.filterSelected,pressed&&a.disabled]}>
        <Text style={[a.label,a.filterLabel,role===filter.value&&a.filterTextSelected]}>{filter.label}</Text>
      </Pressable>)}
    </View>
    {loading?<Text accessibilityLiveRegion="polite" style={a.meta}>กำลังโหลดรายชื่อ…</Text>
      :error?<><Text accessibilityLiveRegion="assertive" style={a.error}>{error}</Text><Action dark label="ลองโหลดรายชื่ออีกครั้ง" disabled={disabled} onPress={()=>setRetry(value=>value+1)}/></>
      :<>
        {!page?.items.length&&<Text accessibilityLiveRegion="polite" style={a.meta}>{q?'ไม่พบรายชื่อตามคำค้น':role?'ยังไม่มีผู้ได้รับสิทธิ์นี้':'ยังไม่มีรายชื่อผู้มีสิทธิ์'}</Text>}
        {page?.items.map(member=><View key={member.id} style={a.member}>
          <View style={a.memberHeading}><Text style={[a.label,a.grow]}>{member.name}</Text><Text style={a.notice}>{roleLabels[member.role]}</Text></View>
          <Text selectable style={a.meta}>{member.email}</Text>
          {!member.verified?<Text style={a.meta}>ยังไม่ยืนยันอีเมล</Text>
            :member.id===currentId?<Text style={a.meta}>บัญชีของคุณ</Text>
            :<View style={a.memberActions}>
              <Pressable accessibilityRole="button" accessibilityLabel={`แก้ไขสิทธิ์ ${member.email}`} disabled={disabled}
                accessibilityState={{disabled}} onPress={()=>onSelect(member,false)} style={({pressed})=>[a.memberAction,pressed&&a.disabled]}><Text style={a.notice}>แก้ไขสิทธิ์</Text></Pressable>
              <Pressable accessibilityRole="button" accessibilityLabel={`ถอนสิทธิ์ ${member.email}`} disabled={disabled}
                accessibilityState={{disabled}} onPress={()=>onSelect(member,true)} style={({pressed})=>[a.memberAction,pressed&&a.disabled]}><Text style={a.error}>ถอนสิทธิ์</Text></Pressable>
            </View>}
        </View>)}
        {!!page?.nextCursor&&<Action dark label="ดูรายชื่อถัดไป" disabled={disabled} onPress={()=>setAfter(page.nextCursor!)}/>}
        {!!after&&<Action dark label="กลับรายชื่อแรก" disabled={disabled} onPress={()=>setAfter('')}/>}
      </>}
  </View>;
}
