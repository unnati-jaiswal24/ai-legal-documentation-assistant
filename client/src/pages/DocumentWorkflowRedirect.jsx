import {useCallback} from 'react';
import {Navigate,useParams} from 'react-router-dom';
import {api} from '../api/client';
import useAsyncData from '../hooks/useAsyncData';
import {LoadingState,ErrorState} from '../components/StatePanel';
import {documentWorkflowPath} from '../utils/documentWorkflow';

// Preserve old document bookmarks without showing an intermediate summary page.
export default function DocumentWorkflowRedirect(){
  const {id}=useParams(),load=useCallback(()=>api.draft(id),[id]);
  const {data,loading,error,reload}=useAsyncData(load);
  if(loading)return <LoadingState label="Opening your agreement…"/>;
  if(error)return <ErrorState message={error} onRetry={reload}/>;
  const draft=data?.draft||data;
  return draft?<Navigate replace to={documentWorkflowPath({...draft,id})}/>:<ErrorState message="This agreement could not be found."/>;
}
