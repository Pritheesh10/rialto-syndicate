import { CarefulPersona } from "./careful.js";
import { CopycatPersona } from "./copycat.js";
import { NaivePersona } from "./naive.js";
import { SkimmerPersona } from "./skimmer.js";
import { TrainedPersona } from "./trained.js";
import type { Persona } from "./types.js";

export * from "./types.js";
export * from "./features.js";
export { CarefulPersona, SkimmerPersona, NaivePersona, CopycatPersona };

export function personaByName(name: string): Persona {
  switch (name) {
    case "careful":
      return new CarefulPersona();
    case "skimmer":
      return new SkimmerPersona();
    case "naive":
      return new NaivePersona();
    case "copycat":
      return new CopycatPersona();
    case "trained":
      return new TrainedPersona();
    default:
      throw new Error(`unknown persona: ${name}`);
  }
}

export const PERSONAS = ["careful", "skimmer", "naive", "copycat"] as const;
