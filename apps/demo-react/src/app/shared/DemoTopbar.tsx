import { Text, View } from '@ns-experiment/react';
import { THEME } from '../demos.js';

export interface DemoTopbarProps {
  readonly title: string;
  readonly icon: string;
  readonly color: string;
  readonly iconTextColor: string;
  readonly onBack: () => void;
}

export function DemoTopbar({
  title,
  icon,
  color,
  iconTextColor,
  onBack,
}: DemoTopbarProps) {
  return (
    <View
      style={{
        display: 'flex',
        flexDirection: 'row',
        alignItems: 'center',
        flexShrink: 0,
        height: 58,
        padding: '0 14',
        gap: 10,
        backgroundColor: THEME.card,
      }}
    >
      <View
        role="button"
        aria-label="Back to Demos"
        testId="topbar-back"
        onTap={onBack}
        style={{
          display: 'flex',
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'center',
          width: 92,
          height: 36,
          flexShrink: 0,
          backgroundColor: THEME.canvas,
          borderRadius: 18,
          borderWidth: 1.5,
          borderColor: THEME.border,
        }}
      >
        <Text
          style={{
            width: 84,
            height: 22,
            fontSize: 14,
            color: THEME.cyan,
            textAlign: 'center',
            fontWeight: 'bold',
          }}
        >
          ‹ Demos
        </Text>
      </View>

      <View
        style={{
          display: 'flex',
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'center',
          width: 30,
          height: 30,
          flexShrink: 0,
          borderRadius: 8,
          backgroundColor: color,
        }}
      >
        <Text
          style={{
            width: 26,
            height: 22,
            fontSize: 14,
            color: iconTextColor,
            textAlign: 'center',
            fontWeight: 'bold',
          }}
        >
          {icon}
        </Text>
      </View>

      <Text
        maxLines={1}
        role="header"
        style={{
          flexGrow: 1,
          height: 28,
          fontSize: 18,
          color: THEME.textPrimary,
          textAlign: 'left',
          fontWeight: 'bold',
        }}
      >
        {title}
      </Text>
    </View>
  );
}
