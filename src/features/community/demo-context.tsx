import { createContext, useContext, type ReactNode } from 'react';
import { useAuth } from '@/features/auth/auth-context';
import { useCommunityPosts } from './use-community-posts';

export type { CommunityComment } from './community-api';

function useDemoState() {
  const postsApi = useCommunityPosts();
  return { ...postsApi, items:postsApi.posts,
    toggleSaved: (id: string) => void postsApi.toggleSaved(id),
    toggleLiked: (id: string) => void postsApi.toggleLiked(id),
  };
}
type DemoState = ReturnType<typeof useDemoState>;
const DemoContext = createContext<DemoState | null>(null);
function SessionCommunity({ children }: { children: ReactNode }) { return <DemoContext.Provider value={useDemoState()}>{children}</DemoContext.Provider>; }
export function DemoProvider({ children }: { children: ReactNode }) { const {session}=useAuth(); return <SessionCommunity key={session?.token??'guest'}>{children}</SessionCommunity>; }
export function useDemo() { const state = useContext(DemoContext); if (!state) throw new Error('DemoProvider is required'); return state; }
