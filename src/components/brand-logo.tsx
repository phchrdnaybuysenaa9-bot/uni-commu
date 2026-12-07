import { Image } from 'react-native';
import { size } from '@/constants/design-tokens';

export function BrandLogo({ dimension = size.touchTarget }: { dimension?: number }) {
  return (
    <Image
      accessible={false}
      source={require('@/assets/images/branding/science-faculty-crest.png')}
      resizeMode="contain"
      style={{ width: dimension, height: dimension }}
    />
  );
}
