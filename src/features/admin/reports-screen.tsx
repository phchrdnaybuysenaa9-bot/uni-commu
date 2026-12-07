import { useEffect, useRef, useState } from 'react';
import { router, useIsFocused } from 'expo-router';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { Action, Empty, Frame, Icon } from '@/components/community';
import { colors } from '@/constants/design-tokens';
import { useAuth } from '@/features/auth/auth-context';
import { reportReasons } from '@/features/community/report-reasons';
import { getPostReports, reviewPostReport, type PostReport, type ReportStatus } from './admin-api';
import { a } from './styles';

const statuses = [
  { value: 'pending', label: 'รอตรวจ' },
  { value: 'reviewed', label: 'ตรวจแล้ว' },
] as const;
const dateFormat = new Intl.DateTimeFormat('th-TH', { dateStyle: 'short', timeStyle: 'short', timeZone: 'Asia/Bangkok' });

export function ReportsScreen() {
  const { session } = useAuth();
  const focused = useIsFocused();
  const [status, setStatus] = useState<ReportStatus>('pending');
  if (!focused) return null;

  return <Frame title="รายงานโพสต์" subtitle="สำหรับผู้ดูแลชุมชน">
    <ScrollView contentContainerStyle={a.content}>
      <View style={a.header}>
        <Pressable accessibilityRole="button" accessibilityLabel="กลับไปโปรไฟล์"
          onPress={() => router.replace('/profile')} style={a.back}>
          <View style={a.backIcon}><Icon name="arrow" color={colors.ink} /></View>
        </Pressable>
        <Text accessibilityRole="header" style={a.heading}>รายงานโพสต์</Text>
      </View>
      {session?.user.role === 'admin' ? <>
        <View style={a.filters}>
          {statuses.map(option => (
            <Pressable key={option.value} accessibilityRole="button" accessibilityState={{ selected: status === option.value }}
              onPress={() => setStatus(option.value)} style={[a.filter, status === option.value && a.filterSelected]}>
              <Text style={[a.label, status === option.value && a.filterTextSelected]}>{option.label}</Text>
            </Pressable>
          ))}
        </View>
        <ReportQueue key={status} token={session.token} status={status} />
      </> : <Text style={a.meta}>หน้านี้ใช้ได้เฉพาะผู้ดูแลชุมชน</Text>}
    </ScrollView>
  </Frame>;
}

function ReportQueue({ token, status }: { token: string; status: ReportStatus }) {
  const [page, setPage] = useState<Awaited<ReturnType<typeof getPostReports>>>();
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [loading, setLoading] = useState(true);
  const [working, setWorking] = useState(false);
  const [version, setVersion] = useState(0);
  const inFlight = useRef(false);

  useEffect(() => {
    let active = true;
    getPostReports(token, status)
      .then(value => { if (active) setPage(value); })
      .catch(reason => { if (active) setError(reason instanceof Error ? reason.message : 'โหลดรายงานไม่ได้'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [token, status, version]);

  function reload() {
    setError('');
    setLoading(true);
    setVersion(value => value + 1);
  }

  async function run(work: () => Promise<void>) {
    if (inFlight.current) return;
    inFlight.current = true;
    setWorking(true);
    setError('');
    setNotice('');
    try {
      await work();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'ทำรายการไม่ได้ กรุณาลองอีกครั้ง');
    } finally {
      inFlight.current = false;
      setWorking(false);
    }
  }

  function more(cursor: string) {
    void run(async () => {
      const next = await getPostReports(token, status, cursor);
      setPage(current => current && { items: [...current.items, ...next.items], nextCursor: next.nextCursor });
    });
  }

  function review(report: PostReport) {
    void run(async () => {
      const reviewed = status === 'pending';
      await reviewPostReport(token, report.id, reviewed);
      setNotice(reviewed ? 'บันทึกว่าตรวจแล้ว' : 'ย้ายรายงานกลับไปรอตรวจแล้ว');
      setPage(current => current && { ...current, items: current.items.filter(item => item.id !== report.id) });
      if (page?.items.length === 1 && page.nextCursor) reload();
    });
  }

  return <>
    {!!notice && <Text accessibilityLiveRegion="polite" style={a.notice}>{notice}</Text>}
    {!!error && <View style={a.section}>
      <Text accessibilityLiveRegion="assertive" style={a.error}>{error}</Text>
      <Action dark label="โหลดรายการใหม่" disabled={loading || working} onPress={reload} />
    </View>}
    {loading && <Text accessibilityLiveRegion="polite" style={a.meta}>กำลังโหลดรายงาน…</Text>}
    {page?.items.map(report => (
      <View key={report.id} style={a.member}>
        <Text accessibilityRole="header" style={a.sectionTitle} numberOfLines={2}>{report.title ?? 'โพสต์ถูกลบแล้ว'}</Text>
        {!!report.author && <Text style={a.meta}>{report.author}</Text>}
        {report.hiddenByReports && <Text style={a.notice}>ซ่อนอัตโนมัติจากรายงาน</Text>}
        <Text style={a.label}>{reportReasons.find(reason => reason.value === report.reason)?.label ?? 'ไม่ระบุเหตุผล'}</Text>
        {!!report.detail && <Text selectable style={a.meta}>{report.detail}</Text>}
        <Text style={a.meta}>รายงานเมื่อ {dateFormat.format(new Date(report.createdAt))}</Text>
        {report.reviewedAt && <Text style={a.meta}>ตรวจเมื่อ {dateFormat.format(new Date(report.reviewedAt))}</Text>}
        <View style={a.reportActions}>
          {!!report.title && <Action dark label="เปิดโพสต์" icon="arrow" disabled={working}
            onPress={() => router.push({ pathname: '/post/[id]', params: { id: report.postId, from: 'reports' } })} />}
          <Action dark label={status === 'pending' ? 'ทำเครื่องหมายว่าตรวจแล้ว' : 'ย้ายกลับไปรอตรวจ'}
            icon={status === 'pending' ? 'check' : undefined} disabled={working || loading} onPress={() => review(report)} />
        </View>
      </View>
    ))}
    {!loading && !error && !page?.items.length && (
      <Empty text={status === 'pending' ? 'ไม่มีรายงานที่รอตรวจ' : 'ยังไม่มีรายงานที่ตรวจแล้ว'} />
    )}
    {!!page?.nextCursor && <Action dark label="โหลดรายงานเพิ่ม" disabled={working || loading} onPress={() => more(page.nextCursor!)} />}
  </>;
}
