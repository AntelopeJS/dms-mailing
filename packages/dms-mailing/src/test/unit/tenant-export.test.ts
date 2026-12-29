import { GetRegisteredHooks, Hook } from "@antelopejs/interface-dms/hooks";
import { expect } from "chai";
import { MODULE_ID } from "../../constants";
import { registerHooks, unregisterHooks } from "../../hooks";
import {
  type ExportPageLoader,
  jsonArrayChunks,
} from "../../hooks/tenant-export";

const PAGE_SIZE = 3;
const EXTRA_ROW = 1;
const ROW_COUNT = PAGE_SIZE * 2 + EXTRA_ROW;

interface ExportedRow {
  _id: string;
}

const ROWS: ExportedRow[] = Array.from(
  { length: ROW_COUNT },
  (_row, index) => ({ _id: String(index) }),
);

function pagedLoader(cursors: string[]): ExportPageLoader<ExportedRow> {
  return (after, size) => {
    cursors.push(after);
    return Promise.resolve(
      ROWS.filter(({ _id }) => _id > after).slice(0, size),
    );
  };
}

async function collect(chunks: AsyncGenerator<string>): Promise<string> {
  let text = "";
  for await (const chunk of chunks) text += chunk;
  return text;
}

describe("[unit] hooks/tenant-export", () => {
  afterEach(() => {
    unregisterHooks();
  });

  it("contributes to the tenant data export under the module id and unregisters cleanly", () => {
    registerHooks();
    expect(
      GetRegisteredHooks(Hook.TENANT_DATA_EXPORT).map((hook) => hook.moduleId),
    ).to.include(MODULE_ID);
    unregisterHooks();
    expect(
      GetRegisteredHooks(Hook.TENANT_DATA_EXPORT).map((hook) => hook.moduleId),
    ).to.not.include(MODULE_ID);
  });

  it("streams a collection as one JSON array read page by page", async () => {
    const cursors: string[] = [];
    const signal = new AbortController().signal;

    const text = await collect(
      jsonArrayChunks(pagedLoader(cursors), signal, PAGE_SIZE),
    );

    expect(JSON.parse(text)).to.deep.equal(ROWS);
    expect(cursors).to.deep.equal(["", "2", "5"]);
  });

  it("streams an empty array when the collection has no row", async () => {
    const signal = new AbortController().signal;

    const text = await collect(
      jsonArrayChunks(() => Promise.resolve([]), signal, PAGE_SIZE),
    );

    expect(JSON.parse(text)).to.deep.equal([]);
  });

  it("stops streaming as soon as the export is aborted", async () => {
    const controller = new AbortController();
    const cursors: string[] = [];
    const chunks = jsonArrayChunks(
      pagedLoader(cursors),
      controller.signal,
      PAGE_SIZE,
    );
    await chunks.next();
    controller.abort();

    let aborted = false;
    try {
      await collect(chunks);
    } catch {
      aborted = true;
    }

    expect(aborted).to.equal(true);
    expect(cursors).to.deep.equal([]);
  });
});
