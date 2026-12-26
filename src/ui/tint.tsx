import { tint } from "@/core/look";
import type { Colour } from "@/core/types";

/** The whole page takes the owner's colour. The last one on the page wins. */
export const Tint = ({ colour }: { colour: Colour }) => <style>{tint(colour)}</style>;
