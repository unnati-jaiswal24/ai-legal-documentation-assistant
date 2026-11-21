import { Link } from 'react-router-dom';
import { Check } from 'lucide-react';

import {AnimatePresence,motion} from 'framer-motion';
import {agreementSteps as steps} from '../utils/documentWorkflow';

export default function StepBar({ id, active, reduced = false }) {
  const activeIndex = Math.max(0, steps.findIndex(([path]) => path === active));

  return (
    <nav aria-label="Agreement workflow" className="mb-8">
      <ol className="flex items-center">
        {steps.map(([path, label], index) => {
          const complete = index < activeIndex;
          const current = index === activeIndex;
          return (
            <li key={path} className="flex min-w-0 flex-1 items-center last:flex-none">
              <Link
                to={`/drafts/${id}/${path}`}
                aria-label={label}
                aria-current={current ? 'step' : undefined}
                className={`group flex flex-col items-center gap-1 rounded-full py-1 pr-2 text-[11px] sm:flex-row sm:gap-2 font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#55775d] ${
                  current ? 'text-[#31583b] dark:text-[#c0d3bd]' : complete ? 'text-[#5b765d] dark:text-[#a9c5a9]' : 'text-[#92998f] dark:text-[#879287]'
                }`}
              >
                <motion.span initial={false} animate={{scale:!reduced&&current?1.07:1}} transition={{duration:reduced?0:0.24}} className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full border text-[10px] transition-colors duration-300 ${
                  current ? 'border-[#45674c] bg-[#45674c] text-white dark:border-[#779779] dark:bg-[#779779] dark:text-[#101a12]'
                    : complete ? 'border-[#c9d8c8] bg-[#eaf0e8] text-[#45674c] dark:border-[#4a634a] dark:bg-[#29382b] dark:text-[#c0d3bd]'
                      : 'border-[#dfe2d9] bg-white text-[#92998f] dark:border-[#39443a] dark:bg-[#1b231c] dark:text-[#879287]'
                }`}>
                  <AnimatePresence initial={false} mode="wait"><motion.span key={complete?'complete':'number'} className="inline-flex items-center justify-center" initial={reduced?false:{opacity:0,scale:0.8}} animate={{opacity:1,scale:1}} exit={{opacity:reduced?1:0,scale:reduced?1:0.8}} transition={{duration:reduced?0:0.12}}>{complete?<Check size={12}/>: `0${index+1}`}</motion.span></AnimatePresence>
                </motion.span>
                <span className="text-[10px] sm:text-[11px]">{label}</span>
              </Link>
              {index < steps.length - 1 && <span aria-hidden="true" className="relative mx-2 h-px flex-1 bg-[#e2e4dd] dark:bg-[#343e35]"><motion.span initial={false} animate={{scaleX:complete?1:0}} transition={{duration:reduced?0:0.32,ease:'easeInOut'}} className="absolute inset-0 origin-left bg-[#b8cbb7] dark:bg-[#779779]"/></span>}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
