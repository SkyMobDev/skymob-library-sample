import { mockRepository } from "@skymobdev/cad-mock"
import { BOARD_MATERIAL_SLOT, makeBoardParam } from "@skymobdev/sdk/authoring"
import {
  createLibraryTestbed,
  flattenPieceNodes,
  soakOracle,
  type TestMaterialization,
} from "@skymobdev/sdk/testing"
import { JOIN_SYSTEMS } from "@skymobdev/standard-catalog-types"
import { describe, expect, it } from "vitest"
import * as library from "../src"

const testbed = createLibraryTestbed(library, { repository: mockRepository })
const CABINET = library.makeModuleRef("drawer-door-cabinet")

const board = (id: string) => ({ isRef: true, refKind: "board", id })
const edge = (id: string) => ({ isRef: true, refKind: "edge", id })
const hardware = (id: string) => ({ isRef: true, refKind: "hardware", id })
const materials = {
  structuralMaterial: { board: board("oak-25"), edges: edge("white-edge") },
  frontMaterial: { board: board("walnut-18"), edges: edge("white-edge") },
}

/** The parameter sets whose builds `fixtures/drawer-door-cabinet.json` records. */
const CASES: Record<string, Record<string, unknown>> = {
  defaults: {},
  sized: { width: 600, height: 900, depth: 550 },
  materials,
  sizedMaterials: { width: 800, height: 1200, depth: 450, ...materials },
}

const round = (_key: string, value: unknown) =>
  typeof value === "number" ? Math.round(value * 1000) / 1000 : value

/** Each piece's id, role, size, material, edges and placement, plus the diagnostic codes. */
const describeBuild = ({ mat, diagnostics }: TestMaterialization) =>
  JSON.parse(
    JSON.stringify(
      {
        pieces: flattenPieceNodes(mat.root).map((p) => ({
          id: p.id,
          role: p.role,
          piece: p.piece,
          material: p.material.id,
          edges: p.edges,
          transform: p.transform,
        })),
        diagnostics: diagnostics.map((d) => `${d.severity}:${d.code}`).sort(),
      },
      round
    )
  )

describe("drawer-door-cabinet", () => {
  it("builds the recorded pieces for each recorded parameter set", async () => {
    const builds = Object.fromEntries(
      Object.entries(CASES).map(([name, params]) => [
        name,
        describeBuild(testbed.materialize(CABINET, params)),
      ])
    )
    await expect(`${JSON.stringify(builds, null, 1)}
`).toMatchFileSnapshot(
      "fixtures/drawer-door-cabinet.json"
    )
  })

  it("keeps its batten clear of the door's handle stretcher", () => {
    const { mat, diagnostics } = testbed.materialize(CABINET, {
      ...materials,
      drawers: { slideModel: hardware("blum-standard-slide-400") },
      door: {
        hingeModel: hardware("blum-71b3550"),
        pullHandle: hardware("handle-linear-profile"),
      },
    })
    const roles = flattenPieceNodes(mat.root).map((p) => p.role)
    expect(roles).toContain("piece.top-stretcher-front-vertical")
    expect(roles.filter((role) => String(role).includes("handle"))).not.toEqual([])
    expect(diagnostics).toEqual([])
    expect(soakOracle()({ mat, diagnostics })).toEqual([])
  })

  it("takes the active board preset when its material groups are unset", () => {
    const oak = board("oak-25")
    const presets = [
      {
        id: "oak",
        name: "Oak everywhere",
        category: "material",
        parameters: new Map([
          [BOARD_MATERIAL_SLOT, { param: makeBoardParam("Board", "preset.board"), value: oak }],
        ]),
      },
    ] as NonNullable<Parameters<typeof testbed.materialize>[2]>["presets"]
    const { mat } = testbed.materialize(CABINET, {}, { presets })
    const materials = flattenPieceNodes(mat.root).map((p) => p.material.id)
    expect(materials).toEqual(Array(13).fill("oak-25"))
  })

  it("routes each material group to its parts, and into the drawer body with its join system seeded or picked", () => {
    // A board and an edge of their own for each group, so a value in the wrong part shows.
    const structural = { board: board("oak-25"), edges: edge("oak-edge") }
    const front = { board: board("walnut-18"), edges: edge("walnut-edge") }
    const resolve = (params: Record<string, unknown>) =>
      testbed.materialize(CABINET, {
        structuralMaterial: structural,
        frontMaterial: front,
        ...params,
      }).resolved
    const routed = (joinSystem: string) => ({
      structureBoard: structural.board,
      backSideBoard: structural.board,
      edges: structural.edges,
      divider: { board: structural.board, edges: structural.edges },
      drawers: {
        frontBoard: front.board,
        frontEdges: front.edges,
        bodyConstruction: {
          sidesBoard: structural.board,
          bottomBoard: structural.board,
          sidesEdges: structural.edges,
          joinSystem,
        },
      },
      door: { board: front.board, edges: front.edges },
    })
    // The body's join system: the module's seed, then the user's choice.
    expect(resolve({})).toMatchObject(routed(JOIN_SYSTEMS.DFIX))
    expect(
      resolve({ drawers: { bodyConstruction: { joinSystem: JOIN_SYSTEMS.MINIFIX } } })
    ).toMatchObject(routed(JOIN_SYSTEMS.MINIFIX))
  })
})
