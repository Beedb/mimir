import { RouterProvider } from 'react-router-dom';
import { ConfirmProvider } from './providers/ConfirmProvider';
import { NotificationProvider } from './providers/NotificationProvider';
import { SettingsProvider } from './providers/SettingsProvider';
import { router } from './router/router';
import type { InitResult } from './initialization/initialize';

export function App(_props: { init: InitResult }) {
  return (
    <SettingsProvider>
      <ConfirmProvider>
        <RouterProvider router={router} />
        <NotificationProvider />
      </ConfirmProvider>
    </SettingsProvider>
  );
}
