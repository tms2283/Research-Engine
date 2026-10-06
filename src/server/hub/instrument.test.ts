import { describe, expect, it, beforeEach, afterEach } from "vitest";
import { setupTestDb, type TestDbHandle } from "../db/test-harness";
import { buildInstrumentReading } from "./instrument";

describe("buildInstrumentReading", () => {
  let handle: TestDbHandle;

  beforeEach(() => {
    handle = setupTestDb();
  });

  afterEach(() => {
    handle.cleanup();
  });

  it("reads an empty guided project as a human ingest", () => {
    const reading = buildInstrumentReading(handle.projectId);
    expect(reading.move.id).toBe("ingest_sources");
    expect(reading.move.execution).toBe("human");
    expect(reading.custody.egressMode).toBe("local_only");
    expect(reading.custody.autonomy).toBe("guided");
    expect(reading.library.searchComplete).toBe(false);
    expect(reading.focus).toBeNull();
  });

  it("throws when the project does not exist", () => {
    expect(() => buildInstrumentReading("prj_missing")).toThrow(/Project not found/);
  });

  it("brakes a project whose egress mode is unrestricted", () => {
    handle.db.prepare("update projects set egress_mode = 'unrestricted', autonomy_level = 'full' where id = ?")
      .run(handle.projectId);
    const reading = buildInstrumentReading(handle.projectId);
    expect(reading.move.id).toBe("reconcile_egress");
    expect(reading.custody.agentMayFetch).toBe(false);
    expect(reading.custody.agentMayEgress).toBe(false);
  });
});
