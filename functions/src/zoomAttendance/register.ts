import type {
  ZoomRegister,
  SetZoomRegisterMatch,
} from "../../../shared/zoomAttendance/types.js";
import type {
  AttendanceEvent,
  AttendanceInterval,
  AttendanceRow,
} from "./model.js";
import {
  hashKey,
  nameAliasKey,
  nameAliasOptions,
  normalizeZoomName,
} from "./identity.js";
import { unionSeconds } from "./logic.js";
import { HttpsError } from "firebase-functions/v2/https";

type Match = { studentId: string | null; provisional?: boolean };
export interface RegisterSettings {
  spreadsheetId?: string;
  title: string;
  sourceGroupId: string;
  linkedGroupId: string;
  accountKey: string;
  startAtMs: number;
  revision: number;
  students: ZoomRegister["students"];
  aliases: Record<string, Match>;
  exceptions: Record<string, Record<string, Match>>;
  excluded: string[];
}

interface Entry {
  key: string;
  name: string;
  ambiguous: boolean;
  intervals: AttendanceInterval[];
}
export interface RegisterLesson extends Pick<
  AttendanceEvent,
  "id" | "startAtMs" | "endAtMs"
> {
  accountKey: string;
  meetingId: string;
  kind: "seminar" | "practice";
  status: "ready" | "pending" | "error";
  message: string | null;
  entries: Entry[];
}

export function registerKey(accountKey: string, name: string) {
  return hashKey(`${accountKey}:register:${normalizeZoomName(name)}`);
}

export function registerLesson(
  event: AttendanceEvent,
  accountKey: string,
  rows: AttendanceRow[],
): RegisterLesson {
  const options = nameAliasOptions(rows, accountKey);
  const entries = new Map<string, Entry>();
  for (const row of rows) {
    const key = registerKey(accountKey, row.name);
    const entry = entries.get(key) ?? {
      key,
      name: row.name,
      ambiguous: false,
      intervals: [],
    };
    entry.ambiguous ||= options.get(row.key)?.issue === "ambiguous";
    entry.intervals.push(...row.intervals);
    entries.set(key, entry);
  }
  return {
    id: event.id,
    startAtMs: event.startAtMs,
    endAtMs: event.endAtMs,
    meetingId: event.meetingId,
    accountKey,
    kind: /практи[кч]/iu.test(event.title) ? "practice" : "seminar",
    status: rows.length ? "ready" : "pending",
    message: null,
    entries: [...entries.values()],
  };
}

function genericName(accountKey: string, name: string) {
  return (
    !nameAliasKey(accountKey, name) ||
    /^пользователь zoom(?:\s*\d+)?$/u.test(normalizeZoomName(name))
  );
}

export function buildRegister(
  settings: RegisterSettings,
  history: RegisterLesson[],
  minPercent: number,
): ZoomRegister {
  const { students, revision, accountKey, aliases, exceptions } = settings;
  const names = new Map<string, ZoomRegister["names"][number]>();
  const known = new Set<string>();
  const excluded = new Set(settings.excluded);
  const lessons = history
    .filter((l) => l.accountKey === accountKey)
    .sort((a, b) => a.startAtMs - b.startAtMs);
  const result: ZoomRegister = {
    title: settings.title,
    students,
    revision,
    minPercent,
    lessons: [],
    names: [],
  };
  for (const {
    id,
    startAtMs,
    endAtMs,
    status,
    message,
    kind,
    entries,
  } of lessons) {
    const totals = new Map<string, AttendanceInterval[]>();
    const provisionalIds = new Set<string>();
    for (const item of status === "ready" ? entries : []) {
      const { key, name, ambiguous, intervals } = item;
      if (excluded.has(key)) continue;
      const generic = genericName(accountKey, name);
      const saved = generic ? undefined : aliases[key];
      const row: ZoomRegister["names"][number] = names.get(key) ?? {
        key,
        name,
        generic,
        studentId: saved?.studentId ?? null,
        provisional: !!saved?.provisional,
        occurrences: [],
      };
      const override = exceptions[id]?.[key];
      const match = override ?? (ambiguous ? undefined : saved);
      const studentId = match?.studentId ?? null;
      const provisional = !!match?.provisional;
      if (studentId) {
        known.add(studentId);
        if (provisional) provisionalIds.add(studentId);
        totals.set(studentId, [...(totals.get(studentId) ?? []), ...intervals]);
      }
      const minutes = Math.round(unionSeconds(intervals) / 6) / 10;
      row.occurrences.push({
        lessonId: id,
        studentId,
        minutes,
        provisional,
        ambiguous,
        overridden: !!override,
      });
      names.set(key, row);
    }
    const cells = students.map((student) => {
      if (status !== "ready") return null;
      const seconds = unionSeconds(totals.get(student.id) ?? []);
      return {
        minutes: Math.round(seconds / 6) / 10,
        present: seconds * 100000 >= (endAtMs - startAtMs) * minPercent,
        provisional: provisionalIds.has(student.id),
      };
    });
    result.lessons.push({
      id,
      startAtMs,
      endAtMs,
      status,
      message,
      kind,
      cells,
    });
  }
  // With no recognized identity in the entire register, absence cannot be inferred.
  for (const lesson of result.lessons) {
    students.forEach((s, i) => {
      if (!known.has(s.id)) lesson.cells[i] = null;
    });
  }
  result.names = [...names.values()].sort((a, b) =>
    a.name.localeCompare(b.name, "ru"),
  );
  return result;
}

export function applyMatch(
  settings: RegisterSettings,
  register: ZoomRegister,
  input: SetZoomRegisterMatch,
) {
  const { nameKey, lessonId, studentId, reset } = input;
  if (input.revision !== settings.revision)
    throw new HttpsError(
      "aborted",
      "Ведомость изменилась. Обновите её и повторите выбор.",
    );
  const name = register.names.find((n) => n.key === nameKey);
  if (
    !name ||
    (studentId !== null &&
      !settings.students.some((s) => s.id === studentId)) ||
    (reset !== undefined && typeof reset !== "boolean")
  )
    throw new HttpsError(
      "invalid-argument",
      "Выберите имя и студента из ведомости.",
    );
  if (lessonId !== undefined) {
    const occurrence = name.occurrences.find((o) => o.lessonId === lessonId);
    if (!occurrence)
      throw new HttpsError("not-found", "Имя не найдено на занятии.");
    const entries = (settings.exceptions[lessonId] ??= {});
    if (reset) delete entries[nameKey];
    else entries[nameKey] = { studentId };
  } else {
    if (reset || name.generic || !name.occurrences.some((o) => !o.ambiguous))
      throw new HttpsError(
        "failed-precondition",
        "Уточните привязку для отдельного занятия.",
      );
    settings.aliases[nameKey] = { studentId };
  }
  settings.revision++;
  return settings;
}
