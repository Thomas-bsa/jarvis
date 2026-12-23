"use client";

import { Failure } from "@/ui/failure";

export default function Trouble({ error, retry }: { error: unknown; retry: () => void }) {
  return <Failure error={error} retry={retry} />;
}
