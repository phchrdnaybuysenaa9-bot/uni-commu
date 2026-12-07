import { useLocalSearchParams } from 'expo-router';
import { AnnouncementsScreen } from '@/features/community/announcements-screen';

export default function AnnouncementsRoute() {
  const { visit } = useLocalSearchParams<{ visit?: string }>();
  return <AnnouncementsScreen key={visit ?? 'announcements'} />;
}
