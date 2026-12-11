import type { Engine } from "./engine";

/** A plain map. A plugin system is not needed until there is a second engine. */
export class EngineRegistry {
  private engines = new Map<string, Engine<any, any, any>>();

  register(engine: Engine<any, any, any>): this {
    if (this.engines.has(engine.id)) throw new Error(`engine already registered: ${engine.id}`);
    this.engines.set(engine.id, engine);
    return this;
  }

  get(id: string): Engine<any, any, any> {
    const e = this.engines.get(id);
    if (!e) throw new Error(`unknown engine: ${id}`);
    return e;
  }

  list(): Array<Pick<Engine, "id" | "version" | "economicModel" | "description">> {
    return [...this.engines.values()].map(({ id, version, economicModel, description }) => ({
      id,
      version,
      economicModel,
      description,
    }));
  }
}
