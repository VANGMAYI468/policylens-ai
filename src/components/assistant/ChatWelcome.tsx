import { ArrowUpRight, Info, ShieldCheck } from 'lucide-react';

interface SuggestedPrompt {
  topic: string;
  question: string;
}

const SUGGESTED_QUESTIONS: SuggestedPrompt[] = [
  {
    topic: 'Leave & PTO',
    question: 'How many weeks of paid parental leave are offered to primary and secondary caregivers?',
  },
  {
    topic: 'Work From Home',
    question: 'What are the core collaboration hours and hybrid office attendance days for remote staff?',
  },
  {
    topic: 'IT Equipment',
    question: 'Within how many business days must company laptops be returned after separation?',
  },
  {
    topic: 'Holidays',
    question: 'How many floating holidays do full-time employees receive each year?',
  },
  {
    topic: 'Onboarding',
    question: 'What security training must new hires complete during their first week?',
  },
  {
    topic: 'Attendance',
    question: 'What is the procedure if an employee is unexpectedly late or absent?',
  },
];

interface ChatWelcomeProps {
  companyName?: string;
  isDefaultWorkspace?: boolean;
  documentCount: number;
  vectorCount: number;
  disabled: boolean;
  onSelectQuestion: (question: string) => void;
}

const GENERIC_SUGGESTED_QUESTIONS: SuggestedPrompt[] = [
  {
    topic: 'Leave & PTO',
    question: 'What is the annual leave entitlement and carryover limit for full-time employees?',
  },
  {
    topic: 'Remote Work',
    question: 'What are the core collaboration hours and remote work eligibility rules?',
  },
  {
    topic: 'Expenses',
    question: 'What expenses are reimbursable and what approval limits apply?',
  },
  {
    topic: 'Security & Devices',
    question: 'What are the key IT security and device return requirements for employees?',
  },
];

export function ChatWelcome({
  companyName = 'TechNova Solutions',
  isDefaultWorkspace = true,
  documentCount,
  vectorCount,
  disabled,
  onSelectQuestion,
}: ChatWelcomeProps) {
  const suggestions = isDefaultWorkspace ? SUGGESTED_QUESTIONS : GENERIC_SUGGESTED_QUESTIONS;

  return (
    <div className="mx-auto max-w-3xl py-2 sm:py-4 space-y-5">
      <div className="space-y-2.5">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600 border border-indigo-100 dark:bg-indigo-950/60 dark:text-indigo-400 dark:border-indigo-900">
            <ShieldCheck className="h-5 w-5" aria-hidden="true" />
          </div>
          <div>
            <h2 className="text-lg font-semibold tracking-tight text-slate-900 dark:text-slate-100">
              Ask {companyName} PolicyLens AI
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              {documentCount > 0
                ? `${documentCount} indexed policies · ${vectorCount} searchable chunks`
                : 'Ready when policy documents are indexed'}
            </p>
          </div>
        </div>

        <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed max-w-2xl">
          Every answer is synthesized strictly from retrieved company policy PDFs inside the{' '}
          <span className="font-medium text-slate-800 dark:text-slate-200">{companyName}</span>{' '}
          workspace and verified against ChromaDB source chunks. Unsupported questions return a
          clear refusal instead of guessing.
        </p>

        <div className="flex items-start gap-2.5 rounded-xl border border-slate-200 bg-slate-50/80 px-4 py-3 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-400">
          <Info
            className="h-4 w-4 shrink-0 mt-0.5 text-slate-500 dark:text-slate-400"
            aria-hidden="true"
          />
          <p className="leading-relaxed">
            <span className="font-medium text-slate-800 dark:text-slate-200">Single-Turn Mode:</span>{' '}
            Each question searches this workspace&rsquo;s policy index independently without
            cross-workspace leakage or conversational follow-up memory.
          </p>
        </div>
      </div>

      <div>
        <div className="flex items-center justify-between gap-2 mb-3">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
            Suggested Policy Questions
          </h3>
          <span className="text-xs text-slate-400 dark:text-slate-500">Click to ask</span>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {suggestions.map((item) => (
            <button
              key={item.question}
              type="button"
              disabled={disabled}
              onClick={() => onSelectQuestion(item.question)}
              className="group flex flex-col justify-between gap-2 rounded-xl border border-slate-200 bg-white p-4 text-left shadow-xs transition-colors duration-150 hover:border-indigo-300 hover:bg-indigo-50/25 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-indigo-700 dark:hover:bg-indigo-950/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 dark:focus-visible:ring-indigo-400 disabled:opacity-50 disabled:pointer-events-none cursor-pointer"
            >
              <div className="flex items-center justify-between gap-2 w-full">
                <span className="text-xs font-medium text-indigo-700 dark:text-indigo-400">
                  {item.topic}
                </span>
                <ArrowUpRight
                  className="h-3.5 w-3.5 text-slate-400 group-hover:text-indigo-600 dark:text-slate-500 dark:group-hover:text-indigo-400 shrink-0"
                  aria-hidden="true"
                />
              </div>
              <p className="text-sm text-slate-700 dark:text-slate-200 leading-snug">
                {item.question}
              </p>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
