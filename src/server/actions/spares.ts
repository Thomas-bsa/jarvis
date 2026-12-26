"use server";

import { SpareError, chooseModel, modelsOf, ownerOf, plug, serviceOf, setDeep, unplug } from "../spares";
import { Invalid, act, line, need, type Outcome } from "./common";

const plainly = (e: unknown): never => {
  throw e instanceof SpareError ? new Invalid(e.message) : e;
};

/** Another AI, for when Gemini cannot answer. Its key is tried at once, and never shown again. */
export async function plugSpare(id: string, key: string): Promise<Outcome> {
  return act(async () => {
    const k = String(key ?? "").trim();
    // It travels in a header: letters, digits and signs only.
    if (!/^[\x21-\x7e]{16,300}$/.test(k)) throw new Invalid("Ce n'est pas une clé entière. Copie-la d'un bout à l'autre, sans espace.");
    const { service, thinks } = await plug(ownerOf(k) ?? line(id, 20), k).catch(plainly);
    return { say: `${service.name} est prêt, avec ${thinks}.` };
  });
}

export async function unplugSpare(id: string): Promise<Outcome> {
  return act(() => unplug(line(id, 20)));
}

export async function spareModels(id: string): Promise<Outcome & { models?: string[] }> {
  let models: string[] = [];
  const o = await act(async () => {
    models = await modelsOf(line(id, 20)).catch(plainly);
  });
  return { ...o, models };
}

export async function setSpareModel(id: string, model: string): Promise<Outcome> {
  return act(async () => {
    await chooseModel(line(id, 20), line(model, 200)).catch(plainly);
    return { say: "Essayé, et gardé." };
  });
}

/** Hard questions go to this one first. */
export async function preferSpare(id: string | null): Promise<Outcome> {
  return act(async () => {
    if (id) need(serviceOf(id), "Ce service n'est pas dans la liste.");
    await setDeep(id);
  });
}
