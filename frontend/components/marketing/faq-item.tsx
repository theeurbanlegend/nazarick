import { Plus } from "lucide-react";

export function FaqItem({ question, answer }: { question: string; answer: string }) {
  return (
    <details className="group border-b border-line last:border-b-0">
      <summary className="flex cursor-pointer items-center justify-between gap-6 rounded-md py-5 text-left text-base font-medium text-ink transition-colors hover:text-forest-700 sm:text-[17px]">
        {question}
        <span className="flex size-8 shrink-0 items-center justify-center rounded-full border border-line text-ink-soft transition-[transform,background-color,color] duration-200 group-open:rotate-45 group-open:border-forest-800 group-open:bg-forest-800 group-open:text-lime-300">
          <Plus className="size-4" aria-hidden="true" />
        </span>
      </summary>
      <p className="-mt-1 max-w-3xl pb-6 pr-12 text-[15px] leading-7 text-muted">{answer}</p>
    </details>
  );
}
