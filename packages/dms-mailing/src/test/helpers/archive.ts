import type { Readable } from "node:stream";
import type { JsonValue } from "@antelopejs/interface-dms/base/types";
import type { TenantExportArchive } from "@antelopejs/interface-dms/hooks";

/** An in-memory export archive that collects written entries by path. */
export class CollectingArchive implements TenantExportArchive {
  readonly entries = new Map<string, string>();

  addJson(path: string, data: JsonValue): Promise<void> {
    this.entries.set(path, JSON.stringify(data));
    return Promise.resolve();
  }

  addFile(path: string): Promise<void> {
    return Promise.reject(new Error(`Unexpected file entry "${path}"`));
  }

  async addStream(path: string, stream: Readable): Promise<void> {
    let text = "";
    for await (const chunk of stream) text += String(chunk);
    this.entries.set(path, text);
  }
}
