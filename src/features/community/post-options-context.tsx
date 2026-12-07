import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { PostOptionsSheet } from '@/components/community/post-options-sheet';
import { colors, fontSize, radius, spacing } from '@/constants/design-tokens';
import { useDemo } from './demo-context';

const Context = createContext<{ openPostOptions: (id: string) => void } | null>(
  null,
);
export function PostOptionsProvider({ children }: { children: ReactNode }) {
  const community = useDemo();
  const [active, setActive] = useState<string | null>(null);
  const [notice, setNotice] = useState('');
  const item = active
    ? community.items.find((post) => post.id === active)
    : undefined;
  const openPostOptions = useCallback((id: string) => {
    setNotice('');
    setActive(id);
  }, []);
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(''), 3000);
    return () => clearTimeout(timer);
  }, [notice]);
  return (
    <Context.Provider value={{ openPostOptions }}>
      {children}
      {item && (
        <PostOptionsSheet
          key={item.id}
          item={item}
          onClose={() => setActive(null)}
          onDone={(message) => {
            setActive(null);
            setNotice(message);
          }}
        />
      )}
      {!!notice && (
        <View pointerEvents="none" style={s.toast}>
          <Text accessibilityLiveRegion="polite" style={s.text}>
            {notice}
          </Text>
        </View>
      )}
    </Context.Provider>
  );
}
export function usePostOptions() {
  const value = useContext(Context);
  if (!value) throw new Error('PostOptionsProvider is required');
  return value;
}
const s = StyleSheet.create({
  toast: {
    position: 'absolute',
    left: spacing.xl,
    right: spacing.xl,
    bottom: 112,
    alignItems: 'center',
  },
  text: {
    color: colors.ink,
    fontSize: fontSize.label,
    backgroundColor: colors.selected,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.lg,
    borderRadius: radius.control,
    overflow: 'hidden',
  },
});
