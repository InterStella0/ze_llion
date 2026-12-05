import type { Pack } from "../shared/types";
import { DEV_PACK_ID } from "./game";
import { validatePack } from "./packs";

/** The pack developer mode adds to the built-in ones (see `DEV_PACK_ID`), from the repo, never the database. */
const DEV_PACK_FILE = `${import.meta.dir}/../../dev/${DEV_PACK_ID}.json`;

export async function loadDevPack(): Promise<Pack> {
  const pack: unknown = await Bun.file(DEV_PACK_FILE).json();
  const problems = validatePack(pack);
  if ((pack as Pack).id !== DEV_PACK_ID) problems.push(`the pack's id must be "${DEV_PACK_ID}"`);
  if (problems.length) throw new Error(`dev/${DEV_PACK_ID}.json is not a valid pack:\n- ${problems.join("\n- ")}`);
  return pack as Pack;
}
