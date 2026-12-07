import { Checkbox } from '@/components/community/checkbox';
import { AuthPhotoBackdrop, AuthPhotoHero } from './auth-photo-hero';
import { BrandLogo } from '@/components/brand-logo';
import { useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Action } from '@/components/community';
import { colors } from '@/constants/design-tokens';
import { useAuth } from './auth-context';
import { completePasswordReset, confirmEmail, loginAccount, registerAccount, requestPasswordReset, resendEmailOtp, usesTestOtp, verifyPasswordReset } from './registration-api';
import { a } from './styles';
import { OtpCodeInput } from './otp-code-input';
import { useResponsiveLayout } from '@/hooks/use-responsive-layout';
type Step = 'login' | 'register' | 'verify' | 'forgot' | 'reset-code' | 'reset';
const resetHero = 'กลับมาคุยกัน\nได้เสมอ';
const formTitles: Record<Step, string> = {
  login: 'เข้าสู่ระบบ', register: 'สร้างบัญชีใหม่', verify: 'ยืนยันอีเมล',
  forgot: 'ลืมรหัสผ่าน', 'reset-code': 'ยืนยันรหัสตั้งรหัสผ่านใหม่', reset: 'ตั้งรหัสผ่านใหม่',
};
const submitLabels: Record<Step, string> = {
  login: 'เข้าสู่ระบบ', register: 'สมัครสมาชิก', verify: 'ยืนยันรหัส',
  forgot: 'ส่งรหัสยืนยัน', 'reset-code': 'ยืนยันรหัส', reset: 'บันทึกรหัสผ่านใหม่',
};
export function AuthScreen({ initialStep = 'login', previewOtp = false, onExitPreview }: {
  initialStep?: 'login' | 'register';
  previewOtp?: boolean;
  onExitPreview?: () => void;
}) {
  const isOtpPreview = __DEV__ && previewOtp;
  const { isTabletLayout } = useResponsiveLayout();
  const { enter } = useAuth();
  const [step, setStep] = useState<Step>(isOtpPreview ? 'verify' : initialStep);
  const [email, setEmail] = useState(isOtpPreview ? 'preview@rmutp.ac.th' : ''); const [password, setPassword] = useState(''); const [confirm, setConfirm] = useState(''); const [name, setName] = useState('');
  const [show, setShow] = useState(false); const [agreed, setAgreed] = useState(false); const [error, setError] = useState(''); 
  const [challenge, setChallenge] = useState('');
  const [code, setCode] = useState('');
  const [testCode, setTestCode] = useState('');
  const [codeResent, setCodeResent] = useState(false);
  const [previewFeedback, setPreviewFeedback] = useState('');
  const [resetToken, setResetToken] = useState('');
  const [resetSentAt, setResetSentAt] = useState(0);
  const [success, setSuccess] = useState('');
  const [busy, setBusy] = useState(false);
  const isResetCode = step === 'reset-code';
  const isOtpStep = step === 'verify' || isResetCode;
  const canResumeReset = step === 'forgot' && !!challenge;

  function change(next: Step) {
    if (isOtpPreview) { onExitPreview?.(); return; }
    setStep(next);
    setError('');
    setSuccess('');
    setPassword('');
    setConfirm('');
    setShow(false);
    setCode('');
    setCodeResent(false);
    if (next !== 'reset') setResetToken('');
    if (next !== 'verify' && next !== 'reset-code' && !(isResetCode && next === 'forgot')) {
      setChallenge('');
      setTestCode('');
    }
  }

  function changeEmail(value: string) {
    if (value === email) return;
    setEmail(value);
    setResetSentAt(0);
    if (step === 'forgot') setChallenge('');
  }

  async function sendResetCode() {
    if (Date.now() - resetSentAt < 60_000) {
      setError('กรุณารอ 1 นาทีหลังขอรหัสครั้งล่าสุด');
      return;
    }
    setBusy(true);
    try {
      const nextChallenge = await requestPasswordReset(email.trim());
      change('reset-code');
      setChallenge(nextChallenge);
      setResetSentAt(Date.now());
    } catch (error) {
      setError(error instanceof Error ? error.message : 'ขอรหัสใหม่ไม่สำเร็จ กรุณาลองอีกครั้ง');
    } finally {
      setBusy(false);
    }
  }

  async function resendCode() {
    if (busy) return;
    if (isOtpPreview) {
      setCode('');
      setError('');
      setPreviewFeedback('ดูตัวอย่างเท่านั้น ไม่มีการส่งอีเมล');
      return;
    }
    setBusy(true);
    setError('');
    setCodeResent(false);
    try {
      setTestCode(await resendEmailOtp(challenge));
      setCode('');
      setCodeResent(true);
    } catch (error) {
      setError(error instanceof Error ? error.message : 'ขอรหัสใหม่ไม่สำเร็จ กรุณาลองอีกครั้ง');
    } finally {
      setBusy(false);
    }
  }

  async function submit() {
    if (busy) return;
    setError('');
    setSuccess('');
    if (step === 'reset-code') {
      if (code.length !== 6) return setError('กรุณากรอกรหัส 6 หลัก');
      setBusy(true);
      try {
        const verified = await verifyPasswordReset(challenge, code);
        change('reset');
        setResetToken(verified);
      } catch (error) {
        setError(error instanceof Error ? error.message : 'ยืนยันรหัสไม่ได้ กรุณาลองอีกครั้ง');
      } finally {
        setBusy(false);
      }
      return;
    }
    if (step === 'reset') {
      const length = [...password.normalize('NFC')].length;
      if (length < 9 || length > 128) return setError('กรุณาใช้รหัสผ่าน 9–128 ตัวอักษร');
      if (password !== confirm) return setError('รหัสผ่านทั้งสองช่องไม่ตรงกัน');
      setBusy(true);
      try {
        await completePasswordReset(resetToken, password);
        change('login');
        setSuccess('ตั้งรหัสผ่านใหม่แล้ว เข้าสู่ระบบด้วยรหัสผ่านใหม่ได้เลย');
      } catch (error) {
        setError(error instanceof Error ? error.message : 'ตั้งรหัสผ่านใหม่ไม่ได้ กรุณาลองอีกครั้ง');
      } finally {
        setBusy(false);
      }
      return;
    }
    if (step === 'verify') {
      if (code.length !== 6) return setError('กรุณากรอกรหัส 6 หลัก');
      if (isOtpPreview) {
        setPreviewFeedback('เมื่อยืนยันรหัสจริงสำเร็จ จะเข้าหน้าหลักทันที');
        return;
      }
      setBusy(true);
      try {
        const session = await confirmEmail(challenge, code);
        setChallenge('');
        setCode('');
        setTestCode('');
        setPassword('');
        setConfirm('');
        enter(session);
      } catch (error) {
        setError(error instanceof Error ? error.message : 'ยืนยันอีเมลไม่สำเร็จ กรุณาลองอีกครั้ง');
      } finally {
        setBusy(false);
      }
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) return setError('กรุณากรอกอีเมลให้ถูกต้อง');
    if (!email.trim().toLowerCase().endsWith('@rmutp.ac.th')) return setError('กรุณาใช้อีเมลมหาวิทยาลัย @rmutp.ac.th');
    if (step === 'forgot') {
      if (canResumeReset) return change('reset-code');
      return sendResetCode();
    }
    if (step === 'register') {
      if (!name.trim()) return setError('กรุณากรอกชื่อแสดงผล');
      const passwordLength = [...password.normalize('NFC')].length;
      if (passwordLength < 9) return setError('กรุณาใช้รหัสผ่านอย่างน้อย 9 ตัวอักษร เช่น วลีหลายคำที่จำง่าย');
      if (passwordLength > 128) return setError('กรุณาใช้รหัสผ่านไม่เกิน 128 ตัวอักษร');
      if (password !== confirm) return setError('รหัสผ่านทั้งสองช่องไม่ตรงกัน');
      if (!agreed) return setError('กรุณายอมรับกติกาก่อนเริ่มใช้งาน');
      setBusy(true);
      try {
        const registration = await registerAccount(email.trim(), name.trim(), password);
        setChallenge(registration.challenge);
        setTestCode(registration.testCode);
        change('verify');
      } catch (error) {
        setError(error instanceof Error ? error.message : 'สมัครสมาชิกไม่สำเร็จ กรุณาลองอีกครั้ง');
      } finally {
        setBusy(false);
      }
      return;
    }
    if (!password) return setError('กรุณากรอกรหัสผ่าน');
    setBusy(true);
    try {
      enter(await loginAccount(email.trim(), password));
      setPassword('');
    } catch (error) {
      setError(error instanceof Error ? error.message : 'เข้าสู่ระบบไม่สำเร็จ กรุณาลองอีกครั้ง');
    } finally {
      setBusy(false);
    }
  }
  const titles: Record<Step, string> = { login: 'พื้นที่ของคุณ\nในรั้วมหาวิทยาลัย', register: 'เรื่องดี ๆ เริ่มที่\nการรู้จักกัน', verify: 'อีกนิดเดียว\nก็ได้เจอกันแล้ว', forgot: resetHero, 'reset-code': resetHero, reset: resetHero };
  function input(label: string, value: string, set: (v: string) => void, secure = false) {
    const isEmail = label === 'อีเมลมหาวิทยาลัย';
    return <View style={a.field}>
      <Text style={a.label}>{label}</Text>
      <View style={a.inputRow}>
        <TextInput
          accessibilityLabel={label}
          value={value}
          onChangeText={set}
          editable={!busy}
          secureTextEntry={secure && !show}
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType={isEmail ? 'email-address' : 'default'}
          maxLength={secure ? 256 : 120}
          style={a.input}
          placeholderTextColor={colors.muted}
          placeholder={isEmail ? 'student@rmutp.ac.th' : label}
        />
        {secure && <Pressable accessibilityRole="button" accessibilityLabel={show ? 'ซ่อนรหัสผ่าน' : 'แสดงรหัสผ่าน'} onPress={() => setShow(!show)} style={a.reveal}><Text style={a.link}>{show ? 'ซ่อน' : 'แสดง'}</Text></Pressable>}
      </View>
    </View>;
  }
  return <SafeAreaView style={[a.safe, a.loginSafe]}><KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}><ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={[a.scroll, isTabletLayout && a.tabletScroll, a.loginScroll]}>
    <View style={[a.shell, a.loginShell]}>
    <AuthPhotoBackdrop />
    <View style={[a.header, a.loginHeader]}>
      <View style={a.brand}><BrandLogo /><Text style={[a.wordmark, a.loginWordmark]}>UniCommu</Text></View>
      <Pressable accessibilityRole="button" disabled={busy}
        onPress={() => change(isResetCode ? 'forgot' : step === 'login' ? 'register' : 'login')} style={a.demo}>
        <Text style={a.caption}>{isResetCode ? 'ย้อนกลับ' : step === 'login' ? 'สมัครสมาชิก' : 'เข้าสู่ระบบ'}</Text>
      </Pressable>
    </View>
    <View style={[a.body, a.loginBody]}>
    <AuthPhotoHero title={titles[step]} />
    <View style={a.formColumn}>
    <View style={[a.form, a.loginForm]}><View style={[a.formHeading, a.loginFormHeading]}><Text style={[a.formTitle, a.loginFormTitle]}>{formTitles[step]}</Text>{isOtpPreview ? <Text style={a.caption}>ดูตัวอย่าง UI · ไม่ส่งอีเมลหรือยืนยันบัญชีจริง</Text> : usesTestOtp && (step === 'register' || step === 'verify') && <Text style={a.caption}>โหมดทดสอบการสมัครสมาชิก</Text>}</View>
      {!isOtpStep && step !== 'reset' && input('อีเมลมหาวิทยาลัย', email, changeEmail)}
      {step === 'register' && input('ชื่อแสดงผล', name, setName)}
      {(step === 'login' || step === 'register') && <View style={a.passwordGroup}>{input('รหัสผ่าน', password, setPassword, true)}{step === 'login' && <Pressable onPress={() => change('forgot')} accessibilityRole="button" style={a.forgot}><Text style={a.link}>ลืมรหัสผ่าน</Text></Pressable>}</View>}
      {step === 'register' && <>
        <Text style={a.caption}>ใช้ 9–128 ตัวอักษร เช่น วลีหลายคำที่จำง่าย ไม่บังคับพิมพ์ใหญ่ ตัวเลข หรือสัญลักษณ์</Text>
        {input('ยืนยันรหัสผ่าน', confirm, setConfirm, true)}
        <Checkbox checked={agreed} onChange={setAgreed} label="ยอมรับกติกาชุมชน: ไม่โพสต์เนื้อหา 18+ ไม่คุกคาม และไม่เผยข้อมูลส่วนตัวของผู้อื่น" />
      </>}
      {step === 'reset' && <>
        {input('รหัสผ่านใหม่', password, setPassword, true)}
        <Text style={a.caption}>ใช้ 9–128 ตัวอักษร เช่น วลีหลายคำที่จำง่าย</Text>
        {input('ยืนยันรหัสผ่านใหม่', confirm, setConfirm, true)}
      </>}
      {isOtpStep && <>
          <Text accessibilityLiveRegion="polite" style={a.caption}>
            {step === 'reset-code' ? `หาก ${email.trim()} เป็นอีเมลของบัญชีที่ยืนยันแล้ว คุณจะได้รับรหัสที่ใช้ได้ 10 นาที` : isOtpPreview ? 'สำหรับ preview@rmutp.ac.th · รหัสใช้ได้ 10 นาที' : usesTestOtp ? `รหัสทดสอบ ${testCode} ใช้ได้ 10 นาที` : `${codeResent ? 'ส่งรหัสใหม่ไปที่' : 'ส่งรหัสไปที่'} ${email.trim()} รหัสใช้ได้ 10 นาที`}
          </Text>
          <View style={a.field}>
            <Text style={a.label}>รหัสยืนยัน 6 หลัก</Text>
            <OtpCodeInput value={code} onChange={(value) => { setCode(value); setError(''); }} disabled={busy} invalid={!!error && error !== 'กรุณารอ 1 นาทีหลังขอรหัสครั้งล่าสุด'} />
          </View>
        </>}

      {isOtpPreview && !!previewFeedback && <Text accessibilityLiveRegion="polite" style={a.caption}>{previewFeedback}</Text>}
      {!!success && <Text accessibilityLiveRegion="polite" style={a.caption}>{success}</Text>}
      {!!error && <Text accessibilityLiveRegion="polite" style={a.error}>{error}</Text>}
      <Action primary disabled={busy} label={busy ? 'กำลังดำเนินการ…' : canResumeReset ? 'กรอกรหัสยืนยัน' : submitLabels[step]} onPress={submit} />
      {step === 'verify' && <Action label="ส่งรหัสอีกครั้ง" disabled={busy} onPress={resendCode} />}
      {step === 'reset-code' && <Action label="ส่งรหัสอีกครั้ง" disabled={busy} onPress={sendResetCode} />}
      {step === 'reset' && <Action label="กลับไปกรอกอีเมล" disabled={busy} onPress={() => change('forgot')} />}
      {step === 'login' ? <View style={a.secondaryActions}><View style={a.bottomRow}><Text style={a.signupPrompt}>ยังไม่มีบัญชี</Text><Action label="สมัครสมาชิก" onPress={() => change('register')} /></View></View> : !isResetCode && <Action label="กลับไปเข้าสู่ระบบ" disabled={busy} onPress={() => change('login')} />}
    </View>{(step === 'login' || step === 'forgot') && <Text style={a.privacy}>อีเมลของคุณใช้สำหรับยืนยันตัวตน และไม่แสดงต่อสาธารณะ</Text>}
    </View></View></View>
  </ScrollView></KeyboardAvoidingView></SafeAreaView>;
}

