import { checkUp, type ComputerState } from "@/core/computer";

/** How the computer is doing, and what would do it good. */
export function CheckUp({ state }: { state: ComputerState }) {
  return (
    <dl className="divide-y divide-trait text-[0.9375rem]">
      {checkUp(state).map((l) => (
        <div key={l.what} className="grid grid-cols-[7.5rem_1fr] items-baseline gap-x-4 py-2">
          <dt className="text-brume">{l.what}</dt>
          <dd className="min-w-0">
            {l.how}
            {l.advice && <span className="block text-sm text-ambre first-letter:uppercase">{l.advice}</span>}
          </dd>
        </div>
      ))}
    </dl>
  );
}
