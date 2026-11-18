import { useCallback, useEffect, useRef, useState } from 'react';
import { call } from '../api/client';
import { useAuth } from '../auth/AuthContext';

export default function useDashboardData({ analyticsRange = '6m' } = {}) {
  const { user } = useAuth();
  const userId = user?.id;
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const requestId = useRef(0);
  const reload = useCallback(async () => {
    const id = ++requestId.current;
    if (!userId) { setData(null); setLoading(false); return; }
    setLoading(true);
    setError('');
    try {
      const result = await call(`/dashboard?range=${encodeURIComponent(analyticsRange)}`);
      if (id === requestId.current) setData(result);
    } catch (e) {
      if (id === requestId.current) { setData(null); setError(e.message || 'Your database could not be loaded.'); }
    } finally { if (id === requestId.current) setLoading(false); }
  }, [analyticsRange, userId]);
  const invalidate = useCallback(() => { ++requestId.current; }, []);
  useEffect(() => {
    const task = setTimeout(reload, 0);
    const refresh = () => reload();
    window.addEventListener('focus', refresh);
    return () => { clearTimeout(task); invalidate(); window.removeEventListener('focus', refresh); };
  }, [reload, invalidate]);
  return { data, loading, error, reload };
}
