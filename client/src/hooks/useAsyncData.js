import { useCallback, useEffect, useReducer, useState } from 'react';

function reducer(state, action) {
  switch (action.type) {
    case 'start':
      return { ...state, loading: true, error: '', errorStatus: null };
    case 'success':
      return { data: action.data, loading: false, error: '', errorStatus: null };
    case 'failure':
      return { ...state, loading: false, error: action.error, errorStatus: action.status ?? null };
    default:
      return state;
  }
}

export default function useAsyncData(load) {
  const [state, dispatch] = useReducer(reducer, { data: null, loading: true, error: '', errorStatus: null });
  const [requestNumber, setRequestNumber] = useState(0);

  const reload = useCallback(() => {
    dispatch({ type: 'start' });
    setRequestNumber((number) => number + 1);
  }, []);

  useEffect(() => {
    let active = true;
    dispatch({ type: 'start' });

    load()
      .then((result) => {
        if (active) dispatch({ type: 'success', data: result });
      })
      .catch((requestError) => {
        if (active) dispatch({ type: 'failure', error: requestError.message || 'Unable to load this information.', status: requestError.status });
      })

    return () => {
      active = false;
    };
  }, [load, requestNumber]);

  return { ...state, reload };
}
