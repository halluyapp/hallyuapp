import { Stack } from 'expo-router';

export default function AwardsLayout() {
  return (
    <Stack
      screenOptions={{
        headerShown: false,
        contentStyle: { backgroundColor: '#050505' },
      }}
    />
  );
}
