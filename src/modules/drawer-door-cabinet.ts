import {
  completeModule,
  composeMultiSlot,
  type ConfigGroupDef,
  defaultConfigMerge,
  defineSchema,
  makeBoardParam,
  makeEdgebandParam,
  mapParams,
  mapParamsNested,
  type ModuleDefinition,
  type ModuleLibraryContext,
} from "@skymobdev/sdk/authoring"
import {
  CABINET_BOX,
  DIVIDER,
  DRAWER_GROUP,
  JOIN_SYSTEMS,
  PIVOT_DOOR,
} from "@skymobdev/standard-catalog-types"
import { i18nKey } from "../i18n"
import { makeModuleRef } from "../info"

const structuralMaterialSchema = defineSchema({
  board: {
    ...makeBoardParam("Board", i18nKey("drawer-door-cabinet.structuralMaterial.board")),
    aiContext:
      "One board for every structural part of the model (carcass with its top batten, " +
      "divider, drawer box sides and bottom), set in one place.",
  },
  edges: {
    ...makeEdgebandParam("Edges", i18nKey("drawer-door-cabinet.structuralMaterial.edges")),
    aiContext: "One edgeband for every structural part of the model, matching its board.",
  },
})

const frontMaterialSchema = defineSchema({
  board: {
    ...makeBoardParam("Board", i18nKey("drawer-door-cabinet.frontMaterial.board")),
    aiContext: "One board for the visible fronts of the model (door and drawer front).",
  },
  edges: {
    ...makeEdgebandParam("Edges", i18nKey("drawer-door-cabinet.frontMaterial.edges")),
    aiContext: "One edgeband for the visible fronts of the model, matching their board.",
  },
})

/** Board and edgeband for the cabinet box, the divider and the drawer body. */
const structuralMaterialGroup: ConfigGroupDef<typeof structuralMaterialSchema> = {
  schema: structuralMaterialSchema,
  paramBase: {
    label: "Structural Material",
    i18nKey: i18nKey("drawer-door-cabinet.structuralMaterial"),
    aiContext:
      "Board and edgeband shared by all structural parts of the model; they fill the parts' " +
      "own board and edgeband params.",
  },
}

/** Board and edgeband for the door and the drawer front. */
const frontMaterialGroup: ConfigGroupDef<typeof frontMaterialSchema> = {
  schema: frontMaterialSchema,
  paramBase: {
    label: "Front Material",
    i18nKey: i18nKey("drawer-door-cabinet.frontMaterial"),
    aiContext:
      "Board and edgeband shared by the model's visible fronts; they fill the fronts' own " +
      "board and edgeband params.",
  },
}

/**
 * Drawer and Door Cabinet: a standard-catalog cabinet box with back stretchers and a batten on edge
 * at the top front, split by a horizontal divider into a drawer section at the bottom and a pivot
 * door above.
 */
export const buildDrawerDoorCabinet = (libContext: ModuleLibraryContext): ModuleDefinition[] => {
  const cabinetBox = CABINET_BOX.resolve(libContext)
  const divider = DIVIDER.resolve(libContext)
  const drawerGroup = DRAWER_GROUP.resolve(libContext)
  const pivotDoor = PIVOT_DOOR.resolve(libContext)

  const cabinet = composeMultiSlot({
    parent: {
      module: cabinetBox,
      overrides: {
        excluded: [],
        replacements: {},
        seed: {
          topSide: "FrontVerticalStretcher",
          topFrontStretcherHeight: 100,
          backSide: "RegularStretchers",
          joinSystem: JOIN_SYSTEMS.DFIX,
        },
        paramPropertyOverrides: {
          structureBoard: { level: "advanced" },
          backSideBoard: { level: "advanced" },
          edges: { level: "advanced" },
        },
      },
      sharedConfigRefs: [
        {
          configKey: "structuralMaterial",
          merge: mapParams({
            board: ["structureBoard", "backSideBoard"],
            edges: "edges",
          }),
        },
      ],
    },
    slotProvider: {
      module: divider,
      childKey: "divider",
      paramBase: {
        label: "Divider",
        i18nKey: i18nKey("drawer-door-cabinet.divider"),
        aiContext:
          "Horizontal divider between the 150 mm drawer section at the bottom and the door " +
          "section above; the model fixes its sections.",
      },
      parentSlot: "child",
      numSlots: 2,
      overrides: {
        excluded: [
          "standalone",
          "standaloneDimensions",
          "openAreaKey",
          "direction",
          "sections",
          "joinSystem",
          "dividerMode",
          "dividerOwnership",
          "frontIndent",
          "backIndent",
        ],
        replacements: {
          standalone: false,
          openAreaKey: "front-open-area",
          direction: "horizontal",
          dividerMode: "physical",
          frontIndent: 0,
          backIndent: 0,
          sections: [
            { mode: "fixed", value: 150 },
            { mode: "proportional", value: 1 },
          ],
          joinSystem: JOIN_SYSTEMS.DFIX,
        },
        paramPropertyOverrides: {
          sections: { level: "internal" },
          board: { level: "advanced" },
          edges: { level: "advanced" },
        },
      },
      sharedConfigRefs: [
        {
          configKey: "structuralMaterial",
          merge: defaultConfigMerge,
        },
      ],
    },
    configGroups: {
      structuralMaterial: structuralMaterialGroup,
      frontMaterial: frontMaterialGroup,
    },
    slotChildren: {
      drawers: {
        slotIndex: 0,
        module: drawerGroup,
        paramBase: {
          label: "Drawers",
          i18nKey: i18nKey("drawer-door-cabinet.drawers"),
          aiContext:
            "The single drawer in the bottom section; its materials come from " +
            "structuralMaterial and frontMaterial.",
        },
        sharedConfigRefs: [
          {
            configKey: "structuralMaterial",
            merge: mapParamsNested("bodyConstruction", {
              board: ["sidesBoard", "bottomBoard"],
              edges: "sidesEdges",
            }),
          },
          {
            configKey: "frontMaterial",
            merge: mapParams({ board: "frontBoard", edges: "frontEdges" }),
          },
        ],
        overrides: {
          excluded: ["openAreaKey", "drawerHeights"],
          replacements: {
            openAreaKey: "front-open-area",
            drawerHeights: [{ mode: "proportional", value: 1 }],
          },
          seed: {
            bodyConstruction: { joinSystem: JOIN_SYSTEMS.DFIX },
          },
          paramPropertyOverrides: {
            drawerHeights: { level: "internal" },
            frontBoard: { level: "advanced" },
            frontEdges: { level: "advanced" },
            bodyConstruction: { level: "advanced" },
          },
        },
      },
      door: {
        slotIndex: 1,
        module: pivotDoor,
        paramBase: {
          label: "Door",
          i18nKey: i18nKey("drawer-door-cabinet.door"),
          aiContext:
            "The pivot door in the top section, in front of the cabinet's top batten; its " +
            "materials come from frontMaterial.",
        },
        sharedConfigRefs: [{ configKey: "frontMaterial", merge: defaultConfigMerge }],
        overrides: {
          excluded: ["standalone", "standaloneHeight", "standaloneWidth", "openAreaKey"],
          replacements: { standalone: false, openAreaKey: "front-open-area" },
          paramPropertyOverrides: {
            board: { level: "advanced" },
            edges: { level: "advanced" },
          },
        },
      },
    },
  })

  return [
    completeModule(cabinet, i18nKey("module.drawer-door-cabinet"), {
      name: "Drawer and Door Cabinet",
      aiContext:
        "A fixed cabinet model: a cabinet box with back stretchers and a batten on edge at " +
        "the top front (100 mm by default), split horizontally into a 150 mm drawer section " +
        "at the bottom and a pivot door above. Materials are set once in structuralMaterial " +
        "and frontMaterial. Use it only when this exact model is asked for.",
      version: cabinetBox.version,
      ref: makeModuleRef("drawer-door-cabinet"),
      tags: [
        ...new Set([
          ...cabinetBox.tags,
          ...divider.tags,
          ...drawerGroup.tags,
          ...pivotDoor.tags,
        ]),
      ],
    }),
  ]
}
