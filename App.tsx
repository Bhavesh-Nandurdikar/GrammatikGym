import { useFonts } from 'expo-font';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { initialWindowMetrics, SafeAreaProvider } from 'react-native-safe-area-context';

import { DatabaseErrorScreen } from './src/components/DatabaseErrorScreen';
import { Navigation } from './src/navigation/RootNavigator';
import { initializeDatabase } from './src/storage/database';
import { getDatabaseInitFailureKind, type DatabaseInitFailureKind } from './src/storage/errors';

type DatabaseState =
  { status: 'pending' } | { status: 'ready' } | { status: 'failed'; kind: DatabaseInitFailureKind };

export default function App() {
  const [fontsLoaded, fontError] = useFonts({
    Ionicons: require('./assets/fonts/Ionicons.ttf'),
  });
  const [databaseState, setDatabaseState] = useState<DatabaseState>({ status: 'pending' });
  const [retryCount, setRetryCount] = useState(0);

  useEffect(() => {
    let cancelled = false;

    initializeDatabase()
      .then(() => {
        if (!cancelled) {
          setDatabaseState({ status: 'ready' });
        }
      })
      .catch((error: unknown) => {
        if (!cancelled) {
          setDatabaseState({ status: 'failed', kind: getDatabaseInitFailureKind(error) });
        }
      });

    return () => {
      cancelled = true;
    };
  }, [retryCount]);

  const fontsReady = fontsLoaded || Boolean(fontError);
  const databaseReady = databaseState.status !== 'pending';

  if (!fontsReady || !databaseReady) {
    return null;
  }

  return (
    <SafeAreaProvider
      initialMetrics={
        initialWindowMetrics ?? {
          frame: { x: 0, y: 0, width: 390, height: 844 },
          insets: { top: 0, left: 0, right: 0, bottom: 0 },
        }
      }
    >
      {databaseState.status === 'failed' ? (
        <DatabaseErrorScreen
          kind={databaseState.kind}
          onRetry={() => {
            setDatabaseState({ status: 'pending' });
            setRetryCount((count) => count + 1);
          }}
        />
      ) : (
        <Navigation />
      )}
      <StatusBar style="dark" />
    </SafeAreaProvider>
  );
}
