import type { ComponentType } from 'react';
import type { RouteObject } from 'react-router';
import { BarePage } from './BarePage';
import { ErrorScreen } from './ErrorScreen';
import { Gate } from './Gate';
import { LoadingScreen } from './LoadingScreen';
import { NotFoundPage } from './NotFoundPage';
import { Shell } from './Shell';

const page = (load: () => Promise<{ default: ComponentType }>) => async () => ({ Component: (await load()).default });

export const appRoutes: RouteObject[] = [
  {
    errorElement: <BarePage><ErrorScreen /></BarePage>,
    HydrateFallback: LoadingScreen,
    children: [
      { path: '/welcome', lazy: page(() => import('@/features/account/WelcomePage')) },
      { path: '/login', lazy: page(() => import('@/features/account/LoginPage')) },
      {
        Component: Gate,
        children: [
          {
            Component: Shell,
            children: [
              {
                // Inside the shell, so a broken screen still leaves the way to the others.
                ErrorBoundary: ErrorScreen,
                children: [
                  { index: true, lazy: page(() => import('@/features/today/TodayPage')) },
                  { path: 'week/:date?', lazy: page(() => import('@/features/week/WeekPage')) },
                  { path: 'week/:date?/sheet', lazy: page(() => import('@/features/sheet/SheetPage')) },
                  { path: 'year/:year?', lazy: page(() => import('@/features/year/YearPage')) },
                  { path: 'year/brain', lazy: page(() => import('@/features/brain/BrainPage')) },
                  { path: 'ideas/:id', lazy: page(() => import('@/features/brain/IdeaPage')) },
                  { path: 'projects', lazy: page(() => import('@/features/projects/ProjectsPage')) },
                  { path: 'projects/:id', lazy: page(() => import('@/features/projects/ProjectPage')) },
                  { path: 'tasks/:id', lazy: page(() => import('@/features/task/TaskPage')) },
                  { path: 'money/:date?', lazy: page(() => import('@/features/money/MoneyPage')) },
                  { path: 'labels/:id', lazy: page(() => import('@/features/labels/LabelPage')) },
                  { path: 'search', lazy: page(() => import('@/features/search/SearchPage')) },
                  { path: 'settings', lazy: page(() => import('@/features/settings/SettingsPage')) },
                  { path: '*', Component: NotFoundPage },
                ],
              },
            ],
          },
        ],
      },
    ],
  },
];
