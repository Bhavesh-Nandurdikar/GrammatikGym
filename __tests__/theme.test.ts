import { colors } from '../src/theme/colors';
import { feedbackColors } from '../src/theme/feedbackColors';
import { learningColors } from '../src/theme/learningColors';
import { touchTarget } from '../src/theme/spacing';
import { typography } from '../src/theme/typography';

const AA_NORMAL_TEXT = 4.5;

function channelLuminance(channel: number): number {
  const value = channel / 255;
  return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
}

function relativeLuminance(hex: string): number {
  const value = Number.parseInt(hex.slice(1), 16);
  const red = channelLuminance((value >> 16) & 255);
  const green = channelLuminance((value >> 8) & 255);
  const blue = channelLuminance(value & 255);
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}

function contrastRatio(foreground: string, background: string): number {
  const lighter = Math.max(relativeLuminance(foreground), relativeLuminance(background));
  const darker = Math.min(relativeLuminance(foreground), relativeLuminance(background));
  return (lighter + 0.05) / (darker + 0.05);
}

describe('design tokens', () => {
  it('keeps application, learning and feedback colours in separate semantic groups', () => {
    expect(Object.keys(colors).sort()).toEqual(
      ['beige', 'border', 'canvas', 'sage', 'text', 'textSecondary', 'walnut'].sort(),
    );
    expect(Object.keys(learningColors).sort()).toEqual(
      ['feminine', 'masculine', 'neuter', 'plural'].sort(),
    );
    expect(Object.keys(feedbackColors).sort()).toEqual(['error', 'success', 'warning'].sort());
    expect(Object.keys(learningColors)).toEqual(
      expect.not.arrayContaining(['der', 'die', 'das', 'den', 'dem', 'des']),
    );
  });

  it('defines typography roles for headings, body text, labels and captions', () => {
    expect(typography.heading).toBeDefined();
    expect(typography.body).toBeDefined();
    expect(typography.label).toBeDefined();
    expect(typography.caption).toBeDefined();
  });

  it('keeps the minimum navigation touch target at 48', () => {
    expect(touchTarget.minSize).toBeGreaterThanOrEqual(48);
  });

  it('meets WCAG AA contrast for text and interactive colours on the canvas', () => {
    expect(contrastRatio(colors.text, colors.canvas)).toBeGreaterThanOrEqual(AA_NORMAL_TEXT);
    expect(contrastRatio(colors.textSecondary, colors.canvas)).toBeGreaterThanOrEqual(
      AA_NORMAL_TEXT,
    );
    expect(contrastRatio(colors.walnut, colors.canvas)).toBeGreaterThanOrEqual(AA_NORMAL_TEXT);
    expect(contrastRatio(colors.canvas, colors.walnut)).toBeGreaterThanOrEqual(AA_NORMAL_TEXT);
  });

  it('meets WCAG AA contrast for grammatical and feedback colour pairs', () => {
    for (const token of Object.values(learningColors)) {
      expect(contrastRatio(token.foreground, token.background)).toBeGreaterThanOrEqual(
        AA_NORMAL_TEXT,
      );
    }

    for (const token of Object.values(feedbackColors)) {
      expect(contrastRatio(token.foreground, token.background)).toBeGreaterThanOrEqual(
        AA_NORMAL_TEXT,
      );
    }
  });
});
