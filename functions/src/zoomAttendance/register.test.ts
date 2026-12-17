import { describe, it, expect } from "vitest";
import {
  applyMatch,
  buildRegister,
  registerLesson,
  registerKey,
  type RegisterSettings,
} from "./register.js";
import type { AttendanceRow } from "./model.js";
const key = (name: string) => registerKey("one", name);
const lesson = {
  id: "x",
  meetingId: "123456789",
  title: "Практическое занятие",
  startAtMs: 1000,
  endAtMs: 101000,
};
function row(name: string, startMs: number, endMs: number): AttendanceRow {
  return {
    name,
    key: name + startMs,
    email: null,
    aliasKey: null,
    intervals: [{ startMs, endMs }],
  };
}
function configure(): RegisterSettings {
  return {
    title: "Тест",
    sourceGroupId: "g",
    linkedGroupId: "h",
    revision: 1,
    accountKey: "one",
    startAtMs: 0,
    students: [
      { id: "a", name: "Тест А", group: "Группа" },
      { id: "b", name: "Тест Б", group: "Группа" },
    ],
    aliases: {
      [key("Тест А")]: { studentId: "a" },
      [key("Другое имя")]: { studentId: "a", provisional: true },
    },
    exceptions: {},
    excluded: [key("Ведущий")],
  };
}
describe("admin register", () => {
  it("uses the same saved names after the next import without double counting overlaps", () => {
    const s = configure();
    const l = registerLesson(lesson, "one", [
      row("  ТЕСТ  А ", 1000, 41000),
      row("Другое имя", 21000, 51000),
      row("Ведущий", 1000, 101000),
    ]);
    const next = registerLesson({ ...lesson, id: "next" }, "one", [
      row("Тест А", 1000, 50999),
    ]);
    const reg = buildRegister(s, [l, next], 50);
    expect(reg.names).toHaveLength(2);
    expect(reg.lessons[0]).toMatchObject({
      kind: "practice",
      cells: [{ minutes: 0.8, present: true, provisional: true }, null],
    });
    expect(reg.lessons[1].cells[0]?.present).toBe(false);
    expect(JSON.stringify(reg)).not.toContain(lesson.meetingId);
  });
  it("distinguishes no report, unknown identity and no match on a ready date", () => {
    const s = configure(),
      l = registerLesson(lesson, "one", [row("Тест А", 1000, 51000)]);
    const no = registerLesson({ ...lesson, id: "missing" }, "one", []);
    const unknown = registerLesson({ ...lesson, id: "known" }, "one", [
      row("Другой", 1000, 101000),
    ]);
    const reg = buildRegister(
      s,
      [l, no, unknown, { ...l, accountKey: "two" }],
      50,
    );
    expect(reg.lessons).toHaveLength(3);
    expect(reg.lessons[1].cells).toEqual([null, null]);
    expect(reg.lessons[2].cells).toEqual([
      { minutes: 0, present: false, provisional: false },
      null,
    ]);
  });
  it("keeps generic names date-specific, respects explicit unbinding, reset and conflicts", () => {
    const s = configure(),
      l = registerLesson(lesson, "one", [
        row("Пользователь Zoom", 1000, 81000),
      ]);
    const all = [l, { ...l, id: "y" }],
      read = () => buildRegister(s, all, 50);
    const input = {
      nameKey: key("Пользователь Zoom"),
      groupId: "g",
      studentId: "b",
      revision: 1,
    };
    expect(() => applyMatch(s, read(), input)).toThrow();
    applyMatch(s, read(), { ...input, lessonId: "x" });
    expect(read().lessons.map((x) => x.cells[1]?.present)).toEqual([
      true,
      false,
    ]);
    expect(() => applyMatch(s, read(), { ...input, lessonId: "x" })).toThrow(
      /изменилась/,
    );
    applyMatch(s, read(), {
      ...input,
      lessonId: "x",
      revision: 2,
      studentId: null,
    });
    expect(read().names[0].occurrences[0]).toMatchObject({
      overridden: true,
      studentId: null,
    });
    applyMatch(s, read(), {
      ...input,
      lessonId: "x",
      revision: 3,
      reset: true,
    });
    expect(read().names[0].occurrences[0].overridden).toBe(false);
  });
  it("rejects foreign roster ids and suppresses ambiguous names until reviewed", () => {
    const s = configure(),
      l = registerLesson(lesson, "one", [
        row("Тест А", 1000, 81000),
        row("Тест А", 2000, 31000),
      ]);
    const reg = buildRegister(s, [l], 50);
    expect(reg.names[0].occurrences[0].studentId).toBeNull();
    expect(() =>
      applyMatch(s, reg, {
        groupId: "g",
        revision: 1,
        nameKey: key("Тест А"),
        studentId: "outside",
        lessonId: "x",
      }),
    ).toThrow();
  });
});
