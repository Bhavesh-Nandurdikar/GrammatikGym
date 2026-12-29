import { createStaticNavigation, type StaticParamList } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';

import { SettingsScreen } from '../screens/SettingsScreen';
import { MainTabs } from './MainTabs';

const RootStack = createNativeStackNavigator({
  initialRouteName: 'Main',
  screenOptions: {
    headerShown: false,
  },
  screens: {
    Main: {
      screen: MainTabs,
    },
    Settings: {
      screen: SettingsScreen,
      options: {
        // Keep Settings on the root stack so Android system back pops to the previous tab.
        gestureEnabled: true,
        headerBackButtonMenuEnabled: false,
      },
    },
  },
});

export const Navigation = createStaticNavigation(RootStack);

type RootStackParamList = StaticParamList<typeof RootStack>;

declare global {
  namespace ReactNavigation {
    interface RootParamList extends RootStackParamList {
      Main: RootStackParamList['Main'];
      Settings: RootStackParamList['Settings'];
    }
  }
}
