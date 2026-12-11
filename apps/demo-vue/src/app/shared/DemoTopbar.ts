import { defineComponent, h, type PropType } from '@vue/runtime-core';
import { THEME } from '../demos.js';

export const DemoTopbar = defineComponent({
  name: 'DemoTopbar',
  props: {
    title: { type: String, required: true },
    icon: { type: String, required: true },
    color: { type: String, default: THEME.cyan },
    iconTextColor: { type: String, default: THEME.textPrimary },
    onBack: { type: Function as PropType<() => void>, required: true },
  },
  setup(props) {
    return () =>
      h(
        'header',
        {
          style: {
            display: 'flex',
            flexDirection: 'row',
            alignItems: 'center',
            flexShrink: 0,
            height: 58,
            padding: '0 14',
            gap: 10,
            backgroundColor: THEME.card,
          },
        },
        [
          h(
            'div',
            {
              role: 'button',
              'aria-label': 'Back to Demos',
              testId: 'back-btn',
              onTap: props.onBack,
              style: {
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
              },
            },
            [
              h(
                'span',
                {
                  style: {
                    width: 84,
                    height: 22,
                    fontSize: 14,
                    color: THEME.cyan,
                    textAlign: 'center',
                    fontWeight: 'bold',
                  },
                },
                '‹ Demos',
              ),
            ],
          ),
          h(
            'div',
            {
              style: {
                display: 'flex',
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'center',
                width: 30,
                height: 30,
                flexShrink: 0,
                borderRadius: 8,
                backgroundColor: props.color,
              },
            },
            [
              h(
                'span',
                {
                  style: {
                    width: 26,
                    height: 22,
                    fontSize: 14,
                    textAlign: 'center',
                    fontWeight: 'bold',
                    color: props.iconTextColor,
                  },
                },
                props.icon,
              ),
            ],
          ),
          h(
            'span',
            {
              maxLines: 1,
              role: 'header',
              style: {
                flexGrow: 1,
                height: 28,
                fontSize: 18,
                color: THEME.textPrimary,
                textAlign: 'left',
                fontWeight: 'bold',
              },
            },
            props.title,
          ),
        ],
      );
  },
});
