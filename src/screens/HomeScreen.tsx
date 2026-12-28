import { StyleSheet, Text, View } from 'react-native';

export function HomeScreen() {
  return (
    <View style={styles.container} testID="home-screen">
      <Text accessibilityRole="header" style={styles.title}>
        GrammatikGym
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#ffffff',
  },
  title: {
    color: '#1f2933',
    fontSize: 32,
    fontWeight: '700',
  },
});
