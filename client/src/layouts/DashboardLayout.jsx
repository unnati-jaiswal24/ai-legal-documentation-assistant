import {Suspense,useState} from 'react';
import {useLocation,useOutlet} from 'react-router-dom';
import {AnimatePresence,motion,useIsPresent} from 'framer-motion';
import DashboardShell from '../components/dashboard/DashboardShell';
import StepBar from '../components/StepBar';
import {LoadingState} from '../components/StatePanel';
import useMotionPreference from '../hooks/useMotionPreference';
import {agreementWorkflowRoute} from '../utils/documentWorkflow';

export default function DashboardLayout(){
  const {pathname}=useLocation(),outlet=useOutlet(),workflow=agreementWorkflowRoute(pathname);
  const reduced=useMotionPreference();
  const [previous,setPrevious]=useState({pathname,id:workflow?.id,index:workflow?.index,direction:1});
  const navigation=previous.pathname===pathname?previous:{pathname,id:workflow?.id,index:workflow?.index,direction:workflow&&workflow.id===previous.id&&workflow.index<previous.index?-1:1};
  if(navigation!==previous)setPrevious(navigation);

  return <DashboardShell>{workflow?<section key={workflow.id} aria-label="Agreement workspace" className="min-w-0">
    <StepBar id={workflow.id} active={workflow.step} reduced={reduced}/>
    <div className="min-w-0 overflow-x-clip"><AnimatePresence initial={false} mode="wait" custom={navigation.direction}>
      <StepContent key={pathname} direction={navigation.direction} reduced={reduced}>
        <Suspense fallback={<LoadingState label="Opening workflow step…"/>}>{outlet}</Suspense>
      </StepContent>
    </AnimatePresence></div>
  </section>:outlet}</DashboardShell>;
}
function StepContent({direction,reduced,children}){
  const present=useIsPresent();
  return <motion.div custom={direction} initial={reduced?false:'enter'} animate="visible" exit="exit" inert={!present} aria-hidden={!present||undefined}
    variants={{enter:value=>({opacity:0,x:value*18}),visible:{opacity:1,x:0},exit:value=>({opacity:reduced?1:0,x:reduced?0:value*-12,transition:{duration:reduced?0:0.12}})}}
    transition={{duration:reduced?0:0.22,ease:[0.2,0.8,0.2,1]}}>
    {children}
  </motion.div>;
}
