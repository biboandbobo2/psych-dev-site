import { useCallback, useEffect, useRef, useState } from "react";
import type {
  ZoomRegister,
  SetZoomRegisterMatch,
} from "../../../shared/zoomAttendance";
import { exportRegister, getRegister, saveRegisterMatch } from "./api";

const control =
  "rounded-md border border-[#DDE5EE] bg-white px-2 py-1.5 text-sm";
const date = (ms: number) =>
  new Date(ms).toLocaleDateString("ru-RU", {
    timeZone: "Europe/Moscow",
    day: "2-digit",
    month: "2-digit",
  });

function NameRow({
  name,
  register,
  save,
  busy,
}: {
  name: ZoomRegister["names"][number];
  register: ZoomRegister;
  save: (
    input: Omit<SetZoomRegisterMatch, "groupId" | "revision" | "nameKey">,
  ) => void;
  busy: boolean;
}) {
  const [studentId, setStudentId] = useState(name.studentId ?? "");
  useEffect(() => setStudentId(name.studentId ?? ""), [name.studentId]);
  const ambiguous = name.occurrences.some((item) => item.ambiguous);
  const allAmbiguous =
    name.occurrences.length > 0 &&
    name.occurrences.every((item) => item.ambiguous);
  return (
    <div className="border-t border-slate-200 py-3 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <strong>{name.name || "Без имени"}</strong>
        {(name.provisional || !name.studentId) && (
          <span className="rounded bg-amber-100 px-2">
            {name.provisional ? "Предварительно" : "Неизвестно"}
          </span>
        )}
        <select
          aria-label={`Студент для ${name.name}`}
          className={control}
          value={studentId}
          onChange={(e) => setStudentId(e.target.value)}
        >
          <option value="">Не привязан</option>
          {register.students.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name} ({s.group})
            </option>
          ))}
        </select>
        <button
          className={control}
          disabled={busy || name.generic || allAmbiguous}
          onClick={() => save({ studentId: studentId || null })}
        >
          Сохранить на все даты
        </button>
        {(name.generic || ambiguous) && (
          <span className="text-amber-800">
            {name.generic || allAmbiguous
              ? "Выбор только по дате"
              : "Неоднозначные совпадения сохраняются только по дате"}
          </span>
        )}
      </div>
      <details className="mt-2">
        <summary className="cursor-pointer">
          Даты ({name.occurrences.length})
        </summary>
        {name.occurrences.map((o) => {
          const lesson = register.lessons.find((l) => l.id === o.lessonId);
          return (
            <div
              key={o.lessonId}
              className="mt-2 flex flex-wrap items-center gap-2 text-slate-600"
            >
              <span>
                {lesson ? date(lesson.startAtMs) : o.lessonId} · {o.minutes}{" "}
                мин.
                {o.ambiguous ? " · неоднозначно" : ""}
                {o.provisional ? " · предварительно" : ""}
                {o.overridden ? " · выбор для даты" : ""} · Назначено:{" "}
                {register.students.find((s) => s.id === o.studentId)?.name ??
                  "не привязан"}
              </span>
              <button
                className={control}
                disabled={busy}
                onClick={() =>
                  save({ studentId: studentId || null, lessonId: o.lessonId })
                }
              >
                Сохранить для даты
              </button>
              {o.overridden && (
                <button
                  className={control}
                  disabled={busy}
                  onClick={() =>
                    save({ studentId: null, lessonId: o.lessonId, reset: true })
                  }
                >
                  Сбросить выбор даты
                </button>
              )}
            </div>
          );
        })}
      </details>
    </div>
  );
}

export function ZoomRegisterPanel({
  groupId,
  refresh,
}: {
  groupId: string;
  refresh: number;
}) {
  const [register, setRegister] = useState<ZoomRegister | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [tab, setTab] = useState<"table" | "minutes" | "names">("table");
  const [exportMessage, setExportMessage] = useState("");
  const [kind, setKind] = useState<"all" | "seminar" | "practice">("all");
  const sequence = useRef(0);
  const activeGroup = useRef(groupId);
  activeGroup.current = groupId;
  const load = useCallback(async () => {
    const request = ++sequence.current;
    try {
      const result = await getRegister(groupId);
      if (request === sequence.current && activeGroup.current === groupId) {
        setRegister(result);
        setError("");
      }
    } catch {
      if (request === sequence.current && activeGroup.current === groupId)
        setError("Не удалось загрузить ведомость Zoom.");
    }
  }, [groupId]);
  useEffect(() => {
    setRegister(null);
  }, [groupId]);
  useEffect(() => {
    const requests = sequence;
    void load();
    return () => {
      requests.current++;
    };
  }, [load, refresh]);
  useEffect(() => {
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") void load();
    }, 600000);
    return () => window.clearInterval(timer);
  }, [load]);
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === "visible") void load();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [load]);
  const save = async (
    nameKey: string,
    input: Omit<SetZoomRegisterMatch, "groupId" | "revision" | "nameKey">,
  ) => {
    if (!register) return;
    setBusy(true);
    setError("");
    try {
      await saveRegisterMatch({
        groupId,
        revision: register.revision,
        nameKey,
        ...input,
      });
      await load();
    } catch {
      await load();
      setError(
        "Не удалось сохранить выбор. Обновите ведомость и попробуйте снова.",
      );
    } finally {
      setBusy(false);
    }
  };
  if (!register)
    return error ? (
      <p role="alert" className="text-red-700">
        {error}
      </p>
    ) : null;
  const lessons = register.lessons
    .map((lesson, index) => ({ lesson, index }))
    .filter(({ lesson }) => kind === "all" || lesson.kind === kind);
  const rows = register.students.map((student, i) => {
    const known = lessons.filter(
      ({ lesson }) => lesson.status === "ready" && lesson.cells[i] !== null,
    );
    return [
      String(i + 1),
      student.name,
      student.group,
      ...lessons.map(({ lesson }) => {
        const cell = lesson.cells[i];
        if (lesson.status !== "ready") return "—";
        if (!cell) return "?";
        return `${tab === "minutes" ? cell.minutes : cell.present ? "Да" : "Нет"}${cell.provisional ? "*" : ""}`;
      }),
      `${known.filter(({ lesson }) => lesson.cells[i]?.present).length} / ${known.length}`,
    ];
  });
  const download = () => {
    const csv = [
      [
        "№",
        "ФИО",
        "Группа",
        ...lessons.map(({ lesson }) => date(lesson.startAtMs)),
        "Итого зачтено",
      ],
      ...rows,
    ]
      .map((row) => row.map((v) => `"${v.replace(/"/g, '""')}"`).join(";"))
      .join("\r\n");
    const url = URL.createObjectURL(
      new Blob(["\ufeff", csv], { type: "text/csv;charset=utf-8" }),
    );
    const a = document.createElement("a");
    a.href = url;
    a.download = "zoom-attendance.csv";
    a.click();
    URL.revokeObjectURL(url);
  };
  return (
    <section
      aria-label="Ведомость Zoom"
      className="mb-4 overflow-hidden rounded-2xl border border-[#DDE5EE] bg-white"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 bg-[#285747] p-4 text-white">
        <h2 className="text-lg font-semibold">
          Ведомость посещаемости Zoom · {register.title}
        </h2>
        <button
          className="rounded border border-white px-3 py-1 text-sm"
          onClick={() => void load()}
        >
          Обновить
        </button>
      </div>
      <div className="space-y-3 p-4">
        <p className="text-sm text-slate-600">
          Зачёт от {register.minPercent}% времени занятия. «Нет» означает, что по
          связанным именам времени недостаточно. Прочерк — нет отчёта, «?» — нет
          привязки, звёздочка — предварительное совпадение. Даты по Москве.
        </p>
        {error && (
          <p role="alert" className="text-red-700">
            {error}
          </p>
        )}
        <div className="flex flex-wrap gap-2">
          <button
            className={`${control} ${tab === "table" ? "!bg-[#285747] !text-white" : ""}`}
            aria-pressed={tab === "table"}
            onClick={() => setTab("table")}
          >
            Да / нет
          </button>
          <button
            className={`${control} ${tab === "minutes" ? "!bg-[#285747] !text-white" : ""}`}
            aria-pressed={tab === "minutes"}
            onClick={() => setTab("minutes")}
          >
            Минуты
          </button>
          <button
            className={`${control} ${tab === "names" ? "!bg-[#285747] !text-white" : ""}`}
            aria-pressed={tab === "names"}
            onClick={() => setTab("names")}
          >
            Имена Zoom ({register.names.length})
          </button>
        </div>
        {tab !== "names" ? (
          <>
            <div className="flex flex-wrap gap-2">
              <label>
                Тип занятия:{" "}
                <select
                  className={control}
                  value={kind}
                  onChange={(e) => setKind(e.target.value as typeof kind)}
                >
                  <option value="all">Все</option>
                  <option value="seminar">Семинары</option>
                  <option value="practice">Практики</option>
                </select>
              </label>
              {register.spreadsheetUrl && (
                <>
                  <button
                    className={control}
                    disabled={busy}
                    onClick={async () => {
                      setBusy(true);
                      setExportMessage("");
                      try {
                        await exportRegister(groupId);
                        await load();
                        setExportMessage("Google Таблица обновлена.");
                      } catch {
                        setExportMessage("Не удалось обновить Google Таблицу.");
                      } finally {
                        setBusy(false);
                      }
                    }}
                  >
                    Обновить Google Таблицу
                  </button>
                  <a
                    className={control}
                    href={register.spreadsheetUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    Открыть в Google Таблицах
                  </a>
                  <span className="text-sm text-slate-600">
                    Весь период заменит данные на листах «Посещаемость» и «Минуты».
                  </span>
                </>
              )}
              <button className={control} onClick={download}>
                Скачать CSV
              </button>
            </div>
            {exportMessage && <p role="status">{exportMessage}</p>}
            <div className="max-h-[36rem] overflow-auto">
              <table className="w-full border-separate border-spacing-0 text-left text-sm">
                <thead className="sticky top-0 z-20 bg-[#285747] text-white">
                  <tr>
                    {[
                      "№",
                      "ФИО",
                      "Группа",
                      ...lessons.map(
                        ({ lesson }) =>
                          `${date(lesson.startAtMs)}|${lesson.kind === "seminar" ? "Сем." : "Практ."}`,
                      ),
                      "Итого",
                    ].map((h, i) => (
                      <th
                        key={`${h}-${i}`}
                        title={i >= 3 ? lessons[i - 3]?.lesson.message ?? undefined : undefined}
                        className={`whitespace-nowrap border-b border-white/30 p-2 ${i === 0 ? "sticky left-0 z-30 w-10 min-w-10 bg-[#285747]" : i === 1 ? "sticky left-10 z-30 bg-[#285747]" : "text-center"}`}
                      >
                        {h.split("|").map((part, partIndex) => (
                          <span className="block" key={partIndex}>
                            {part}
                          </span>
                        ))}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row, i) => (
                    <tr key={register.students[i].id}>
                      {row.map((v, j) => (
                        <td
                          key={j}
                          className={`whitespace-nowrap border-b border-slate-200 p-2 ${j === 0 ? "sticky left-0 w-10 min-w-10 bg-white" : j === 1 ? "sticky left-10 bg-white" : v.endsWith("*") || v === "?" || v === "—" ? "bg-amber-50 text-center" : v === "Да" ? "text-center font-semibold text-emerald-800" : "text-center"}`}
                        >
                          {v}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        ) : (
          <div>
            {register.names.map((name) => (
              <NameRow
                key={name.key}
                name={name}
                register={register}
                busy={busy}
                save={(input) => void save(name.key, input)}
              />
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
