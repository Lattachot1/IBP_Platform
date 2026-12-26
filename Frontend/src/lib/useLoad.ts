import { useCallback, useEffect, useRef, useState } from 'react';

import { describeFailure } from './apiClient';

export interface Loaded<T> {
  data: T | null;
  /** why the latest attempt failed; the data of an earlier one stays */
  error: string | null;
  loading: boolean;
  reload: () => Promise<void>;
}

/** Load once, and again whenever `key` changes; an answer that has been overtaken is dropped. */
export function useLoad<T>(load: () => Promise<T>, key: unknown = null): Loaded<T> {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const latest = useRef(0);
  const loader = useRef(load);
  loader.current = load;

  const reload = useCallback(async () => {
    const call = ++latest.current;
    setLoading(true);
    try {
      const value = await loader.current();
      if (call !== latest.current) return;
      setData(value);
      setError(null);
    } catch (err) {
      if (call === latest.current) setError(describeFailure(err));
    } finally {
      if (call === latest.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    void reload();
    return () => {
      latest.current += 1;
    };
  }, [reload, key]);

  return { data, error, loading, reload };
}
