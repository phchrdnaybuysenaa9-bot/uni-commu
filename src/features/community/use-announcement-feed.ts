import {useCallback,useRef,useState} from 'react';
import {useFocusEffect} from 'expo-router';
import {useAuth} from '@/features/auth/auth-context';
import {communityRequest,type ApiPost} from './community-api';
import {useDemo} from './demo-context';

type Page={items:ApiPost[];nextCursor:string|null};
type Filters={programId:string;category:string;q:string;since:string};
type Result={key:string;ids:string[];cursor:string|null;error:string};
export function useAnnouncementFeed(filters:Filters, onPage: (items: ApiPost[]) => void){
  const {session}=useAuth();
  const {rememberPosts}=useDemo();
  const params=new URLSearchParams();
  for(const [name,value] of Object.entries(filters))if(value)params.set(name,value);
  const key=params.toString();
  const [result,setResult]=useState<Result|null>(null);
  const [refreshing,setRefreshing]=useState(false);
  const [loadingMore,setLoadingMore]=useState(false);
  const generation=useRef(0);
  const moreBusy=useRef(false);
  const load=useCallback(async(cursor:string|null,append=false)=>{
    if(!session?.token)return;
    const version=generation.current;
    try{
      const page=await communityRequest<Page>(session.token,`/announcements?${key}${cursor?`&cursor=${encodeURIComponent(cursor)}`:''}`);
      if(version!==generation.current)return;
      rememberPosts(page.items);
      onPage(page.items);
      setResult(old=>({key,ids:append&&old?.key===key?[...new Set([...old.ids,...page.items.map(p=>p.id)])]:page.items.map(p=>p.id),cursor:page.nextCursor,error:''}));
    }catch(error){
      if(version===generation.current)setResult(old=>({key,ids:old?.key===key?old.ids:[],cursor:old?.key===key?old.cursor:null,error:error instanceof Error?error.message:'โหลดประกาศไม่ได้ กรุณาลองอีกครั้ง'}));
    }
  },[session?.token,key,rememberPosts,onPage]);
  useFocusEffect(useCallback(()=>{
    generation.current++;void load(null);
    return()=>{generation.current++;moreBusy.current=false;setRefreshing(false);setLoadingMore(false);};
  },[load]));
  const loading=result?.key!==key;
  return {
    ids:loading?[]:result?.ids??[],
    error:loading?'':result?.error??'',
    loading,
    refreshing,
    loadingMore,
    refresh:async()=>{const version=++generation.current;moreBusy.current=false;setRefreshing(true);try{await load(null);}finally{if(version===generation.current)setRefreshing(false);}},
    more:async()=>{
      if(loading||moreBusy.current||!result?.cursor)return;
      const version=generation.current;
      moreBusy.current=true;setLoadingMore(true);
      try{await load(result.cursor,true);}finally{if(version===generation.current){moreBusy.current=false;setLoadingMore(false);}}
    },
  };
}
