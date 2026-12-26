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

/** Worth waiting for, but not for long: past that time `instead` is given, and the work goes on by itself. */
export function within<T>(ms: number, work: Promise<T>, instead: T): Promise<T> {
  let timer: NodeJS.Timeout;
  const late = new Promise<T>((give) => {
    timer = setTimeout(() => {
      later(() => work);
      give(instead);
    }, ms);
  });
  return Promise.race([work, late]).finally(() => clearTimeout(timer));
}
