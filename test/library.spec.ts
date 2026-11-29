import { mockRepository } from "@skymobdev/cad-mock"
import { baseOracle, createLibraryTestbed } from "@skymobdev/sdk/testing"
import { describe, expect, it } from "vitest"
import * as library from "../src"

const testbed = createLibraryTestbed(library, { repository: mockRepository })

describe("library", () => {
  it("loads without errors", () => {
    expect(testbed.setupDiagnostics.filter((d) => d.severity === "error")).toEqual([])
    expect(testbed.modules.length).toBeGreaterThan(0)
  })

  for (const ref of testbed.modules) {
    it(`${ref.moduleId} materializes with its default params`, () => {
      const result = testbed.materialize(ref, {})
      expect(baseOracle({ mat: result.mat, diagnostics: result.diagnostics })).toEqual([])
    })
  }
})
