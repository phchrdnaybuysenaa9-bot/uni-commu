import { AuthProvider, useAuth } from '@/features/auth/auth-context';
import { AuthScreen } from '@/features/auth/auth-screen';
import { SessionRestoreScreen } from '@/features/auth/session-restore-screen';
import { WelcomeScreen } from '@/features/auth/welcome-screen';
import { useState } from 'react';
import '@/global.css';
import { colors } from '@/constants/design-tokens';
import { Tabs, useGlobalSearchParams } from 'expo-router';
import { useReducedMotion } from 'react-native-reanimated';
import { FloatingTabBar } from '@/components/community/floating-tab-bar';
import { DemoProvider, useDemo } from '@/features/community/demo-context';
import { CommentsProvider } from '@/features/community/comments-context';
import {PostOptionsProvider} from '@/features/community/post-options-context';
function Navigation() {
  const demo = useDemo();
  const reduceMotion = useReducedMotion();
  const { session, restoreStatus, retryRestore } = useAuth();
  const [authStep, setAuthStep] = useState<'login' | 'register' | null>(null);
  const { preview } = useGlobalSearchParams<{ preview?: string }>();
  const [previewDismissed, setPreviewDismissed] = useState(false);
  const unread = demo.postUnread;
  if (restoreStatus !== 'ready') return <SessionRestoreScreen failed={restoreStatus === 'failed'} onRetry={retryRestore} />;
  if (__DEV__ && !session && preview === 'otp' && !previewDismissed) {
    return <AuthScreen key="otp-preview" previewOtp onExitPreview={() => {
      setPreviewDismissed(true);
      setAuthStep('login');
    }} />;
  }
  if (!session && !authStep) return <WelcomeScreen onContinue={setAuthStep} />;
  if (!session) return <AuthScreen initialStep={authStep ?? 'login'} />;
  return <Tabs backBehavior="history" tabBar={props => <FloatingTabBar {...props} />} screenOptions={{ headerShown: false, sceneStyle: { backgroundColor: colors.surface } }}>
    <Tabs.Screen name="index" options={{ title: 'ชุมชน' }} />
    <Tabs.Screen name="announcements" options={{ title: 'ประกาศ' }} />
    <Tabs.Screen name="explore" options={{ title: 'ค้นหา' }} />
    <Tabs.Screen name="notifications" options={{ title: 'แจ้งเตือน', tabBarBadge: unread || undefined }} />
    <Tabs.Screen name="profile" options={{ title: 'โปรไฟล์' }} />
    <Tabs.Screen name="saved" options={{ href: null }} />
    <Tabs.Screen name="admin" options={{ href: null }} />
    <Tabs.Screen name="reports" options={{ href: null }} />
    <Tabs.Screen name="post/[id]" options={({ route }) => ({
      href: null,
      animation: !reduceMotion && (route.params as { from?: string } | undefined)?.from === 'feed' ? 'shift' : 'none',
    })} />
  </Tabs>;
}
export default function RootLayout() { return <AuthProvider><DemoProvider><CommentsProvider><PostOptionsProvider><Navigation /></PostOptionsProvider></CommentsProvider></DemoProvider></AuthProvider>; }
