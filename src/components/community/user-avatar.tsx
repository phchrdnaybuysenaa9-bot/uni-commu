import { useState, type ReactNode } from 'react';
import { Image } from 'expo-image';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

export function UserAvatar({ uri, style, children }: {
  uri?: string;
  style: StyleProp<ViewStyle>;
  children: ReactNode;
}) {
  const [failedUri, setFailedUri] = useState<string>();
  return (
    <View accessible={false} style={[style, avatar.clip]}>
      {uri && uri !== failedUri ? (
        <Image
          source={{ uri }}
          accessible={false}
          contentFit="cover"
          style={StyleSheet.absoluteFill}
          onError={() => setFailedUri(uri)}
        />
      ) : children}
    </View>
  );
}

const avatar = StyleSheet.create({ clip: { overflow: 'hidden' } });
