import { Image, Text, View } from '@ns-experiment/solid';

export interface CoinBadgeProps {
  readonly symbol: string;
  readonly iconUrl: string;
  readonly brandColor: string;
  readonly size?: number | undefined;
}

/**
 * Circular crypto asset emblem combining a branded colored monogram backdrop
 * with a cached remote coin icon (`ImageCacheIt` / Glide) so icons look sharp
 * both online and offline with zero blank squares.
 */
export function CoinBadge(props: CoinBadgeProps) {
  const size = () => props.size ?? 34;
  const radius = () => Math.round(size() / 2);
  const label = () => props.symbol.slice(0, 3);
  const fontSize = () => (size() >= 38 ? 12 : size() >= 30 ? 10 : 9);

  return (
    <View
      style={{
        position: 'relative',
        width: size(),
        height: size(),
        borderRadius: radius(),
        backgroundColor: props.brandColor,
        alignItems: 'center',
        justifyContent: 'center',
        clip: true,
        overflow: 'hidden',
      }}
    >
      <Text
        style={{
          fontSize: fontSize(),
          bold: true,
          color: '#FFFFFF',
          textAlign: 'center',
        }}
      >
        {label()}
      </Text>
      <Image
        src={props.iconUrl}
        stretch="aspectFit"
        clip={true}
        borderRadius={radius()}
        style={{
          position: 'absolute',
          left: 0,
          top: 0,
          width: size(),
          height: size(),
        }}
      />
    </View>
  );
}
