import { useEffect, useState } from 'react';
import { Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { router, useIsFocused } from 'expo-router';
import { Action, Frame, Icon } from '@/components/community';
import { colors, spacing } from '@/constants/design-tokens';
import { useAuth } from '@/features/auth/auth-context';
import { roleLabels } from '@/features/auth/role-labels';
import { useWebKeyboardInset } from '@/hooks/use-web-keyboard-inset';
import { findAdminUser, getAdminCatalog, savePermissions, type AdminCatalog, type ManagedUser, type RoleMember } from './admin-api';
import {MemberList} from './member-list';
import { a } from './styles';

type Role = ManagedUser['role'];
const roleOptions: {value:Role;detail:string}[] = [
  {value:'student',detail:'ใช้งานชุมชนทั่วไป'},
  {value:'department',detail:'กำหนดคณะและเผยแพร่ประกาศในศูนย์พระนครเหนือ'},
  {value:'admin',detail:'จัดการสิทธิ์สมาชิกและดูข้อมูลชุมชน'},
];
function Input({label,value,onChange,disabled,email=false,secure=false}:{
  label:string;value:string;onChange:(value:string)=>void;disabled:boolean;email?:boolean;secure?:boolean;
}) {
  const [focused,setFocused]=useState(false);
  return <View style={a.field}><Text style={a.label}>{label}</Text>
    <TextInput accessibilityLabel={label} value={value} onChangeText={onChange} editable={!disabled}
      keyboardType={email?'email-address':'default'} autoCapitalize="none" autoCorrect={false}
      secureTextEntry={secure} autoComplete={secure?'current-password':email?'email':'off'}
      maxLength={secure?256:254} onFocus={()=>setFocused(true)} onBlur={()=>setFocused(false)}
      placeholder={email?'student@rmutp.ac.th':label} placeholderTextColor={colors.muted}
      style={[a.input,focused&&a.focused,disabled&&a.disabled]}/>
  </View>;
}

export function AdminScreen() {
  const focused=useIsFocused();
  // Tabs retain routes. Give each visit its own form, directory and async work.
  return focused?<AdminWorkflow/>:null;
}

function AdminWorkflow() {
  const {session}=useAuth();
  const token=session?.token,authorized=session?.user.role==='admin';
  const keyboardInset=useWebKeyboardInset();
  const [catalog,setCatalog]=useState<AdminCatalog|null>(null);
  const [catalogLoading,setCatalogLoading]=useState(true);
  const [reload,setReload]=useState(0);
  const [busy,setBusy]=useState('');
  const [error,setError]=useState('');
  const [notice,setNotice]=useState('');
  const [email,setEmail]=useState('');
  const [user,setUser]=useState<ManagedUser|null>(null);
  const [role,setRole]=useState<Role>('student');
  const [review,setReview]=useState(false);
  const [password,setPassword]=useState('');
  const [saveError,setSaveError]=useState<{message:string;refresh:boolean}|null>(null);
  const [editing,setEditing]=useState(false);
  const [removing,setRemoving]=useState(false);
  const [listVersion,setListVersion]=useState(0);
  const disabled=!!busy||catalogLoading;
  useEffect(()=>{
    if(!authorized||!token)return;
    let active=true;
    getAdminCatalog(token).then(value=>{if(active)setCatalog(value);})
      .catch(reason=>{if(active)setError(reason instanceof Error?reason.message:'โหลดข้อมูลไม่สำเร็จ');})
      .finally(()=>{if(active)setCatalogLoading(false);});
    return()=>{active=false;};
  },[authorized,token,reload]);
  function clearConfirmation(){setReview(false);setPassword('');setSaveError(null);}
  function showUser(next:ManagedUser){setUser(next);setRole(next.role);setRemoving(false);clearConfirmation();}
  function closeEditor(){setEditing(false);setRemoving(false);setUser(null);setEmail('');clearConfirmation();setError('');}
  async function run(kind:string,work:(authToken:string)=>Promise<void>){
    if(!authorized||!token||busy)return;
    setBusy(kind);setError('');setNotice('');setSaveError(null);
    try{await work(token);}
    catch(reason){
      const message=reason instanceof Error?reason.message:'ทำรายการไม่สำเร็จ กรุณาลองอีกครั้ง';
      if(kind==='save')setSaveError({message,refresh:reason instanceof Error&&'code'in reason&&reason.code==='permissions_conflict'});
      else setError(message);
    }finally{setBusy('');}
  }
  function findUser(){void run('lookup',async authToken=>{
    setUser(null);clearConfirmation();showUser((await findAdminUser(authToken,email)).user);
  });}
  function selectMember(member:RoleMember,remove:boolean){
    setEditing(true);setEmail(member.email);setUser(null);clearConfirmation();
    void run('lookup',async authToken=>{
      const next=(await findAdminUser(authToken,member.email)).user;
      showUser(next);
      if(remove){setRole('student');setRemoving(true);setReview(true);}
    });
  }
  const originalIds=user?.organizations.map(org=>org.id)??[];
  const chosenIds=role==='admin'?originalIds:role==='department'?(catalog?.organizations.map(org=>org.id)??[]):[];
  const changed=!!user&&(role!==user.role||[...chosenIds].sort().join(',')!==[...originalIds].sort().join(','));
  const needsPassword=!!user&&(user.role==='admin'||role==='admin');
  const ownAccount=user?.id===session?.user.id;
  return <Frame title="จัดการสิทธิ์" subtitle="สำหรับผู้ดูแลชุมชน">
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={[a.content,{paddingBottom:keyboardInset+spacing.xxxl*4}]}>
      <View style={a.header}><Pressable accessibilityRole="button" accessibilityLabel="กลับไปโปรไฟล์" onPress={()=>router.replace('/profile')} style={a.back}>
        <View style={a.backIcon}><Icon name="arrow" color={colors.ink}/></View>
      </Pressable><Text accessibilityRole="header" style={a.heading}>จัดการสิทธิ์</Text></View>
      {!authorized?<Text style={a.meta}>หน้านี้ใช้ได้เฉพาะผู้ดูแลชุมชน</Text>:<>
        <Text style={a.meta}>เพิ่มหรือถอนสิทธิ์แอดมินและผู้เผยแพร่ประกาศ</Text>
        {!editing?<>
          <Action primary icon="plus" label="เพิ่มผู้มีสิทธิ์" disabled={disabled} onPress={()=>{setEditing(true);setEmail('');setUser(null);clearConfirmation();setNotice('');setError('');}}/>
          {!!notice&&<Text accessibilityLiveRegion="polite" style={a.notice}>{notice}</Text>}
          {!!error&&<Text accessibilityLiveRegion="assertive" style={a.error}>{error}</Text>}
          {catalogLoading&&<Text style={a.meta}>กำลังโหลดข้อมูล…</Text>}
          {!!error&&!catalog&&<Action dark label="โหลดข้อมูลใหม่" disabled={disabled} onPress={()=>{setError('');setCatalogLoading(true);setReload(value=>value+1);}}/>}
          {token&&<MemberList token={token} currentId={session!.user.id} refreshKey={listVersion} disabled={!!busy} onSelect={selectMember}/>}
        </>:<>
        <Action dark label="กลับไปรายชื่อ" disabled={!!busy} onPress={closeEditor}/>
        <View style={a.section}>
          <Input label="อีเมลมหาวิทยาลัยของสมาชิก" email value={email} disabled={disabled} onChange={value=>{
            setEmail(value);setUser(null);clearConfirmation();setError('');setNotice('');
          }}/>
          <Action primary label={busy==='lookup'?'กำลังค้นหา…':'ค้นหาบัญชี'} disabled={disabled||!email.trim()} onPress={findUser}/>
          {catalogLoading&&<Text accessibilityLiveRegion="polite" style={a.meta}>กำลังโหลดข้อมูล…</Text>}
          {!!error&&<Text accessibilityLiveRegion="assertive" style={a.error}>{error}</Text>}
          {!!error&&(!catalog||!user)&&<Action dark label="โหลดข้อมูลใหม่" disabled={disabled} onPress={()=>{setError('');setCatalogLoading(true);setReload(value=>value+1);}}/>}
        </View>
        {!!notice&&<Text accessibilityLiveRegion="polite" style={a.notice}>{notice}</Text>}
        {user&&<View style={a.section}>
          <View style={a.account}><Text accessibilityRole="header" style={a.sectionTitle}>{user.name}</Text>
            <Text selectable style={a.meta}>{user.email}</Text>
            <Text style={a.meta}>สิทธิ์ปัจจุบัน: {roleLabels[user.role]} · {user.verified?'ยืนยันอีเมลแล้ว':'ยังไม่ยืนยันอีเมล'}</Text>
          </View>
          {!user.verified?<Text style={a.meta}>ให้เจ้าของบัญชียืนยันอีเมลด้วย OTP ก่อนเปลี่ยนสิทธิ์</Text>
            :ownAccount?<Text style={a.meta}>นี่คือบัญชีแอดมินที่คุณกำลังใช้งาน ค้นหาบัญชีอื่นเพื่อจัดการสิทธิ์</Text>
            :review?<>
              <Text accessibilityRole="header" style={a.sectionTitle}>{removing?'ยืนยันถอนสิทธิ์':'ตรวจสอบสิทธิ์ก่อนบันทึก'}</Text>
              <Text style={a.meta}>เดิม: {roleLabels[user.role]}</Text><Text style={a.label}>ใหม่: {roleLabels[role]}</Text>
              {role==='department'&&<Text style={a.meta}>บัญชีนี้จะสร้างประกาศและเลือกคณะหรือสาขาที่เกี่ยวข้องได้</Text>}
              {role==='admin'&&<Text style={a.meta}>แอดมินเพิ่มหรือถอนสิทธิ์สมาชิกและดูข้อมูลชุมชนได้</Text>}
              {role==='student'&&originalIds.length>0&&<Text style={a.meta}>สิทธิ์เผยแพร่ประกาศเดิมจะถูกยกเลิก</Text>}
              {removing&&<Text style={a.meta}>บัญชีนี้จะกลับเป็นนักศึกษาและใช้งานชุมชนได้ตามปกติ</Text>}
              <Text style={a.meta}>เจ้าของบัญชีจะต้องเข้าสู่ระบบใหม่หลังเปลี่ยนสิทธิ์</Text>
              {needsPassword&&<><Input label="รหัสผ่านของคุณ" secure value={password} disabled={disabled} onChange={value=>{setPassword(value);setSaveError(null);}}/>
                <Text style={a.meta}>ใช้รหัสผ่านของบัญชีแอดมินที่คุณกำลังใช้งาน</Text></>}
              {saveError&&<Text accessibilityLiveRegion="assertive" style={a.error}>{saveError.message}</Text>}
              {saveError?.refresh&&<Action dark label="โหลดสิทธิ์ล่าสุด" disabled={disabled} onPress={findUser}/>}
              <Action primary label={busy==='save'?'กำลังบันทึก…':removing?'ยืนยันถอนสิทธิ์':'ยืนยันบันทึกสิทธิ์'} disabled={disabled||needsPassword&&!password} onPress={()=>void run('save',async authToken=>{
                try{await savePermissions(authToken,user,role,chosenIds,needsPassword?password:undefined);closeEditor();setListVersion(value=>value+1);setNotice(removing?'ถอนสิทธิ์แล้ว บัญชีนี้กลับเป็นนักศึกษา':'บันทึกสิทธิ์แล้ว ให้เจ้าของบัญชีเข้าสู่ระบบใหม่');}
                finally{setPassword('');}
              })}/>
              <Action dark label="กลับไปแก้ไข" disabled={disabled} onPress={clearConfirmation}/>
            </>:<>
              <Text accessibilityRole="header" style={a.sectionTitle}>สิทธิ์ที่ต้องการ</Text>
              <View accessibilityRole="radiogroup" accessibilityLabel="สิทธิ์ของสมาชิก" style={a.field}>
                {roleOptions.map(option=><Pressable key={option.value} accessibilityRole="radio" accessibilityLabel={roleLabels[option.value]}
                  accessibilityState={{checked:role===option.value,disabled}} aria-checked={role===option.value} disabled={disabled}
                  onPress={()=>{setRole(option.value);setRemoving(false);clearConfirmation();setError('');setNotice('');}}
                  style={({pressed})=>[a.choice,role===option.value&&a.chosen,(disabled||pressed)&&a.disabled]}>
                  <View style={[a.check,a.radio,role===option.value&&a.checked]}>{role===option.value&&<View style={a.radioDot}/>}</View>
                  <View style={a.grow}><Text style={a.label}>{roleLabels[option.value]}</Text><Text style={[a.meta,role===option.value&&a.choiceDetail]}>{option.detail}</Text></View>
                </Pressable>)}
              </View>
              {role==='department'&&<Text style={a.meta}>สำหรับอาจารย์และสมาชิกสโมที่ได้รับมอบหมาย คณะที่เกี่ยวข้องเลือกบนโพสต์ได้มากกว่าหนึ่งคณะ</Text>}
              <Action primary label="ตรวจสอบและบันทึก" disabled={disabled||!changed||role==='department'&&!chosenIds.length}
                onPress={()=>{setError('');setNotice('');setReview(true);setPassword('');setSaveError(null);}}/>
            </>}
        </View>}
        </>}
      </>}
    </ScrollView>
  </Frame>;
}
