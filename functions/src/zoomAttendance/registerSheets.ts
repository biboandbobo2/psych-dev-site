import { GoogleAuth } from "google-auth-library";
import type { ZoomRegister } from "../../../shared/zoomAttendance/types.js";

type Tab = {
  sheetId: number;
  title: string;
  gridProperties: { columnCount: number; rowCount: number };
};
const sheetsAuth = new GoogleAuth({
  scopes: ["https://www.googleapis.com/auth/spreadsheets"],
});
const titles = ["Посещаемость", "Минуты"];
const day = new Intl.DateTimeFormat("ru-RU", {
  timeZone: "Europe/Moscow",
  day: "2-digit",
  month: "2-digit",
  year: "2-digit",
});

function color(hex: string) {
  const value = parseInt(hex, 16);
  return {
    red: (value >> 16) / 255,
    green: ((value >> 8) & 255) / 255,
    blue: (value & 255) / 255,
  };
}

function cell(
  value: string | number,
  fill: string,
  bold = false,
  left = false,
  note = "",
) {
  return {
    userEnteredValue:
      typeof value === "number"
        ? { numberValue: value }
        : { stringValue: value },
    userEnteredFormat: {
      backgroundColor: color(fill),
      verticalAlignment: "MIDDLE",
      horizontalAlignment: left ? "LEFT" : "CENTER",
      textFormat: {
        bold,
        fontSize: 10,
        foregroundColor: color(fill === "30654F" ? "FFFFFF" : "25483C"),
      },
    },
    note,
  };
}

export function sheetRows(register: ZoomRegister, minutes: boolean) {
  const { lessons, students } = register;
  const header = [
    "№",
    "Имя студента",
    ...lessons.map((l) => day.format(l.startAtMs)),
    "Зачтено",
  ];
  const rows = [
    { values: header.map((v, i) => cell(v, "30654F", true, i === 1)) },
    {
      values: [
        cell("", "DBEBE3"),
        cell(
          minutes
            ? "Минуты за занятие"
            : `Порог зачёта — ${register.minPercent}%`,
          "DBEBE3",
          true,
          true,
        ),
        ...lessons.map((l) =>
          cell(
            l.kind === "seminar" ? "Семинар" : "Практика",
            "DBEBE3",
            false,
            false,
            l.message ?? "",
          ),
        ),
        cell("из известных", "DBEBE3"),
      ],
    },
  ];
  students.forEach((s, i) => {
    const fill = i % 2 ? "FFFFFF" : "F1F6F4";
    let passed = 0,
      known = 0;
    const values = lessons.map((l) => {
      const c = l.cells[i];
      if (l.status !== "ready")
        return cell("—", "E8ECEB", false, false, l.message || "Нет отчёта");
      if (!c) return cell("?", "FFF0C8", false, false, "Нет привязки");
      known++;
      if (c.present) passed++;
      return cell(
        minutes ? c.minutes : c.present ? "да" : "нет",
        c.provisional ? "FFF0C8" : fill,
        c.present,
        false,
        c.provisional
          ? "Предварительная привязка. Проверьте имя в админке."
          : "",
      );
    });
    rows.push({
      values: [
        cell(i + 1, fill),
        cell(s.name, fill, false, true, s.group),
        ...values,
        cell(`${passed} / ${known}`, "DBEBE3", true),
      ],
    });
  });
  return rows;
}

// Only the two designated output tabs are managed. No deletion or resizing of other tabs.
export function sheetRequests(register: ZoomRegister, tabs: Tab[]) {
  const requests: object[] = [];
  const first = tabs.find((t) => t.sheetId === 0);
  const initial = tabs.length === 1 && first?.title === "Лист1";
  if (
    !initial &&
    titles.some(
      (t, i) => !tabs.some((tab) => tab.sheetId === i && tab.title === t),
    )
  )
    throw new Error("Unexpected register tabs");
  for (const [sheetId, title] of titles.entries()) {
    const rows = sheetRows(register, sheetId === 1);
    const columns = rows[0].values.length;
    const old = tabs.find((tab) => tab.sheetId === sheetId);
    const gridProperties = {
      frozenRowCount: 2,
      frozenColumnCount: 2,
      columnCount: Math.max(columns, old?.gridProperties.columnCount ?? 0),
      rowCount: Math.max(rows.length, old?.gridProperties.rowCount ?? 0),
    };
    const properties = { sheetId, title, gridProperties };
    requests.push(
      old
        ? {
            updateSheetProperties: {
              properties,
              fields:
                "title,gridProperties(frozenRowCount,frozenColumnCount,columnCount,rowCount)",
            },
          }
        : { addSheet: { properties } },
    );
    requests.push({
      updateCells: {
        range: {
          sheetId,
          startRowIndex: 0,
          startColumnIndex: 0,
          endColumnIndex: gridProperties.columnCount,
          endRowIndex: rows.length,
        },
        rows,
        fields: "userEnteredValue,userEnteredFormat,note",
      },
    });
    for (const [dimension, startIndex, endIndex, pixelSize] of [
      ["COLUMNS", 0, 1, 44],
      ["COLUMNS", 1, 2, 225],
      ["COLUMNS", 2, columns - 1, 91],
      ["COLUMNS", columns - 1, columns, 125],
      ["ROWS", 0, rows.length, 30],
    ] as const) {
      if (startIndex < endIndex)
        requests.push({
          updateDimensionProperties: {
            range: { sheetId, dimension, startIndex, endIndex },
            properties: { pixelSize },
            fields: "pixelSize",
          },
        });
    }
  }
  return requests;
}

export async function publishRegister(
  register: ZoomRegister,
  spreadsheetId: string,
) {
  if (
    !/^[a-zA-Z0-9_-]+$/.test(spreadsheetId) ||
    !register.lessons.length ||
    !register.students.length
  )
    throw new Error("Invalid register");
  const url = `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}`;
  const client = await sheetsAuth.getClient();
  const response = await client.request<{ sheets: { properties: Tab }[] }>({
    url,
    params: {
      fields:
        "sheets(properties(sheetId,title,gridProperties(rowCount,columnCount)))",
    },
    timeout: 15000,
  });
  const tabs = response.data.sheets.map((s) => s.properties);
  const requests = sheetRequests(register, tabs);
  await client.request({
    url: url + ":batchUpdate",
    method: "POST",
    data: { requests },
    timeout: 30000,
  });
  const params = new URLSearchParams({
    valueRenderOption: "UNFORMATTED_VALUE",
  });
  for (const t of titles)
    params.append(
      "ranges",
      "'" +
        t +
        "'!A1:" +
        column(register.lessons.length + 3) +
        (register.students.length + 2),
    );
  const readback = await client.request<{
    valueRanges: { values: (string | number)[][] }[];
  }>({
    url: url + "/values:batchGet?" + params,
    timeout: 15000,
  });
  for (const i of [0, 1]) {
    const expected = sheetRows(register, i === 1).map((row) =>
      row.values.map(
        (c) => c.userEnteredValue.stringValue ?? c.userEnteredValue.numberValue,
      ),
    );
    if (
      JSON.stringify(readback.data.valueRanges[i]?.values) !==
      JSON.stringify(expected)
    )
      throw new Error("Register readback mismatch");
  }
}

function column(index: number): string {
  return index <= 0
    ? ""
    : column(Math.floor((index - 1) / 26)) +
        String.fromCharCode(65 + ((index - 1) % 26));
}
