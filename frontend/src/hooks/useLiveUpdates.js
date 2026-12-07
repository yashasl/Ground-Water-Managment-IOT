import { useEffect, useRef, useState } from 'react';
import api from '../services/api';
import { demoMode } from '../utils/withMockFallback';

// Live dashboard updates over Server-Sent Events.
//
// The backend sends a small "update" event ({ types: [...] }) when this
// household's data changes (reading, device, pump, payment). The page then
// re-loads its data through the normal APIs. On every (re)connect the page
// also re-loads, so nothing is missed while the connection was down.
//
// onUpdate(types) is throttled: at most one call per `minIntervalMs`; extra
// events during that window are merged into one trailing call.
//
// Returns the connection state: 'connecting' | 'live' | 'reconnecting' | 'off'.
const useLiveUpdates = (onUpdate, { minIntervalMs = 2000, fallbackPollMs = 5 * 60 * 1000 } = {}) => {
  const [state, setState] = useState(demoMode ? 'off' : 'connecting');
  const callbackRef = useRef(onUpdate);
  callbackRef.current = onUpdate;

  useEffect(() => {
    if (demoMode || typeof window === 'undefined' || !('EventSource' in window)) {
      setState('off');
      return undefined;
    }

    let source = null;
    let stopped = false;
    let retryTimer = null;
    let retryDelay = 2000;
    let lastCall = 0;
    let trailingTimer = null;
    const pendingTypes = new Set();

    const fire = () => {
      trailingTimer = null;
      lastCall = Date.now();
      const types = [...pendingTypes];
      pendingTypes.clear();
      try {
        callbackRef.current?.(types);
      } catch {
        /* a page error must not break the live connection */
      }
    };

    const schedule = (types) => {
      types.forEach((type) => pendingTypes.add(type));
      if (trailingTimer) return;
      const wait = Math.max(0, minIntervalMs - (Date.now() - lastCall));
      trailingTimer = setTimeout(fire, wait);
    };

    const connect = async () => {
      if (stopped) return;
      try {
        const { data } = await api.post('/events/ticket');
        if (stopped) return;
        const base = (api.defaults.baseURL || '').replace(/\/+$/, '');
        source = new EventSource(`${base}/events?ticket=${encodeURIComponent(data.data.ticket)}`);

        source.addEventListener('ready', () => {
          retryDelay = 2000;
          setState('live');
          schedule(['reconnect']);
        });
        source.addEventListener('update', (event) => {
          try {
            schedule(JSON.parse(event.data).types || ['update']);
          } catch {
            schedule(['update']);
          }
        });
        source.onerror = () => {
          // Tickets are single use, so let the browser not retry with the old
          // URL: close and fetch a fresh ticket with backoff.
          source?.close();
          source = null;
          if (stopped) return;
          setState('reconnecting');
          retryTimer = setTimeout(connect, retryDelay);
          retryDelay = Math.min(retryDelay * 2, 30000);
        };
      } catch {
        if (stopped) return;
        setState('reconnecting');
        retryTimer = setTimeout(connect, retryDelay);
        retryDelay = Math.min(retryDelay * 2, 30000);
      }
    };

    connect();

    // Safety net for changes with no device event (e.g. the daily free
    // allowance reset at midnight).
    const poll = setInterval(() => schedule(['poll']), fallbackPollMs);

    return () => {
      stopped = true;
      clearTimeout(retryTimer);
      clearTimeout(trailingTimer);
      clearInterval(poll);
      source?.close();
    };
  }, [minIntervalMs, fallbackPollMs]);

  return state;
};

export default useLiveUpdates;
