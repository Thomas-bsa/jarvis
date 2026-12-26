import "server-only";
import { after } from "next/server";

/** Work that nobody waits for: the server stays awake until it is done. */
export function later(work: () => Promise<unknown>): void {
  const quiet = () => work().then(() => {}, (e) => console.error("later", e));
  try {
    after(quiet);
  } catch {
    void quiet(); // outside a request, nothing needs to be held open
  }
}
