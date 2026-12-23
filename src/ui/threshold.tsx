import { Hologram } from "./hologram";

/** The pages before Delta: the hologram on one side, a few words on the other. */
export function Threshold({ children }: { children: React.ReactNode }) {
  return (
    <main className="mx-auto grid min-h-dvh max-w-5xl content-center items-center gap-x-16 px-6 pt-[max(1.5rem,env(safe-area-inset-top))] pb-[max(2.5rem,env(safe-area-inset-bottom))] lg:grid-cols-2">
      <Hologram className="relative mx-auto aspect-square w-[min(68vw,34dvh)] lg:w-full" />
      <div className="mx-auto w-full max-w-md">{children}</div>
    </main>
  );
}
