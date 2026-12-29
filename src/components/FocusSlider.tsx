import Slider from '@react-native-community/slider';
import { StyleSheet, Text, View } from 'react-native';

import { MAX_FOCUS_WEIGHT, MIN_FOCUS_WEIGHT, formatFocusSummary } from '../domain/preferences';
import { colors } from '../theme/colors';
import { spacing, touchTarget } from '../theme/spacing';
import { typography } from '../theme/typography';

const SLIDER_VALUE_OFFSET = 1;

type FocusSliderProps = {
  label: string;
  percent: number;
  minutes: number | null;
  restoreKey: number;
  onValueChange: (value: number) => void;
  onSlidingComplete: (value: number) => void;
};

function toNativeValue(weight: number): number {
  return weight + SLIDER_VALUE_OFFSET;
}

function fromNativeValue(nativeValue: number): number {
  return Math.round(nativeValue) - SLIDER_VALUE_OFFSET;
}

export function FocusSlider({
  label,
  percent,
  minutes,
  restoreKey,
  onValueChange,
  onSlidingComplete,
}: FocusSliderProps) {
  const summary = formatFocusSummary(percent, minutes);

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.label}>{label}</Text>
        <Text style={styles.percent} testID={`focus-summary-${label}`}>
          {summary}
        </Text>
      </View>
      <Slider
        key={`${label}-${restoreKey}`}
        testID={`focus-slider-${label}`}
        accessibilityLabel={`${label} training share, ${summary}`}
        minimumValue={toNativeValue(MIN_FOCUS_WEIGHT)}
        maximumValue={toNativeValue(MAX_FOCUS_WEIGHT)}
        step={1}
        value={toNativeValue(percent)}
        minimumTrackTintColor={colors.walnut}
        maximumTrackTintColor={colors.border}
        thumbTintColor={colors.walnut}
        onValueChange={(nativeValue) => {
          onValueChange(fromNativeValue(nativeValue));
        }}
        onSlidingComplete={(nativeValue) => {
          onSlidingComplete(fromNativeValue(nativeValue));
        }}
        style={styles.slider}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: spacing.sm,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    minHeight: touchTarget.minSize,
  },
  label: {
    color: colors.text,
    fontSize: typography.label.fontSize,
    fontWeight: typography.label.fontWeight,
    lineHeight: typography.label.lineHeight,
  },
  percent: {
    color: colors.text,
    fontSize: typography.body.fontSize,
    fontWeight: typography.body.fontWeight,
    lineHeight: typography.body.lineHeight,
  },
  slider: {
    width: '100%',
    height: touchTarget.minSize,
  },
});
