import { useEffect, useRef } from 'react';

export const useVisibleInterval = (
  callback: () => Promise<void>,
  intervalMs: number,
) => {
  const callbackRef = useRef(callback);
  const isRunningRef = useRef(false);

  useEffect(() => {
    callbackRef.current = callback;
  }, [callback]);

  useEffect(() => {
    const runWhenVisible = () => {
      if (document.visibilityState !== 'visible' || isRunningRef.current) return;

      isRunningRef.current = true;
      void callbackRef.current().finally(() => {
        isRunningRef.current = false;
      });
    };

    const intervalId = window.setInterval(runWhenVisible, intervalMs);
    document.addEventListener('visibilitychange', runWhenVisible);

    return () => {
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', runWhenVisible);
    };
  }, [intervalMs]);
};
