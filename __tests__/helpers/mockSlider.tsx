import { createElement, type ReactElement } from 'react';
import { View, type ViewProps } from 'react-native';

type MockSliderProps = {
  testID?: string;
  accessibilityLabel?: string;
  value?: number;
  onValueChange?: (value: number) => void;
  onSlidingComplete?: (value: number) => void;
};

type MockSliderViewProps = ViewProps & {
  onValueChange?: (value: number) => void;
  onSlidingComplete?: (value: number) => void;
};

export function MockSlider(props: MockSliderProps): ReactElement {
  const viewProps: MockSliderViewProps = {
    testID: props.testID,
    accessibilityRole: 'adjustable',
    accessibilityLabel: props.accessibilityLabel,
    accessibilityValue: { now: props.value },
    onValueChange: props.onValueChange,
    onSlidingComplete: props.onSlidingComplete,
  };

  return createElement(View, viewProps);
}
