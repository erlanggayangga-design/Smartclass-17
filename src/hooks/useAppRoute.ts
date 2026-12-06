import { useCallback, useEffect, useState } from 'react';
import { getNavigationItem, resolveRouteFromPath } from '../lib/navigation';
import type { AppRouteId } from '../types/navigation';

export function useAppRoute() {
  const [routeId, setRouteId] = useState<AppRouteId>(() =>
    resolveRouteFromPath(window.location.pathname),
  );

  useEffect(() => {
    const handlePopState = () => {
      setRouteId(resolveRouteFromPath(window.location.pathname));
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  const navigate = useCallback((nextRoute: AppRouteId) => {
    const target = getNavigationItem(nextRoute);
    if (window.location.pathname !== target.path) {
      window.history.pushState({ routeId: nextRoute }, '', target.path);
    }
    setRouteId(nextRoute);
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, []);

  return {
    routeId,
    activeItem: getNavigationItem(routeId),
    navigate,
  };
}
