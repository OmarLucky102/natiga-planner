import './styles.css';
import '@/i18n';
import { QueryClientProvider } from '@tanstack/react-query';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { createBrowserRouter, RouterProvider } from 'react-router';
import { appRoutes } from '@/app/routes';
import { followSystemTheme } from '@/app/theme';
import { queryClient } from '@/lib/data';
import { ToastProvider } from '@/ui/Toasts';

followSystemTheme();

const root = document.getElementById('root');
if (!root) throw new Error('index.html has no #root');

createRoot(root).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <ToastProvider>
        <RouterProvider router={createBrowserRouter(appRoutes)} />
      </ToastProvider>
    </QueryClientProvider>
  </StrictMode>,
);
