import { expect, it } from "vitest";
import { sheetRequests, sheetRows } from "./registerSheets.js";
import type { ZoomRegister } from "../../../shared/zoomAttendance/types.js";

const reg: ZoomRegister = {
  title: "Курс",
  revision: 1,
  minPercent: 50,
  students: [{ id: "s", name: "=2+2", group: "Поток" }],
  names: [],
  lessons: [
    {
      id: "a",
      startAtMs: 1,
      endAtMs: 1000,
      kind: "practice",
      status: "ready",
      message: null,
      cells: [{ minutes: 0.1, present: true, provisional: true }],
    },
    {
      id: "b",
      startAtMs: 1000,
      endAtMs: 2000,
      kind: "seminar",
      status: "pending",
      message: null,
      cells: [null],
    },
  ],
};
const gridProperties = { rowCount: 1000, columnCount: 26 };
it("sends plain names, numeric minutes and a separate missing marker to Sheets", () => {
  const row = sheetRows(reg, false)[2].values;
  expect(row.map((c) => c.userEnteredValue)).toEqual([
    { numberValue: 1 },
    { stringValue: "=2+2" },
    { stringValue: "да" },
    { stringValue: "—" },
    { stringValue: "1 / 1" },
  ]);
  expect(row[2].note).toContain("Предварительная");
  expect(sheetRows(reg, true)[2].values[2].userEnteredValue).toEqual({
    numberValue: 0.1,
  });
});
it("creates the second sheet once and refuses unexpected destination tabs", () => {
  const initial = [{ sheetId: 0, title: "Лист1", gridProperties }];
  expect(
    sheetRequests(reg, initial).filter((x) => "addSheet" in x),
  ).toHaveLength(1);
  const existing = ["Посещаемость", "Минуты", "Заметки"].map(
    (title, sheetId) => ({ title, sheetId, gridProperties }),
  );
  expect(
    sheetRequests(reg, existing).filter((x) => "addSheet" in x),
  ).toHaveLength(0);
  expect(
    sheetRequests(reg, existing).filter((x) => "updateCells" in x),
  ).toHaveLength(2);
  expect(() => sheetRequests(reg, existing.slice(1))).toThrow();
});
