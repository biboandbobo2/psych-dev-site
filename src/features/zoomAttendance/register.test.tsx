import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { ZoomRegisterPanel } from "./ZoomRegisterPanel";
const api = vi.hoisted(() => ({
  getRegister: vi.fn(),
  saveRegisterMatch: vi.fn(),
  exportRegister: vi.fn(),
}));
vi.mock("./api", () => api);
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});
const register = {
  title: "Психология развития",
  revision: 1,
  minPercent: 70,
  students: [{ id: "s", name: "Тестовый студент", group: "Группа" }],
  lessons: [
    {
      id: "l",
      startAtMs: 1,
      endAtMs: 2,
      kind: "seminar",
      status: "ready",
      message: null,
      cells: [{ minutes: 40, present: true, provisional: true }],
    },
    {
      id: "p",
      startAtMs: 3,
      endAtMs: 4,
      kind: "practice",
      status: "pending",
      message: null,
      cells: [null],
    },
  ],
  names: [
    {
      key: "n",
      name: "Гость",
      studentId: null,
      generic: true,
      provisional: false,
      occurrences: [
        {
          lessonId: "l",
          studentId: null,
          minutes: 40,
          provisional: false,
          ambiguous: false,
          overridden: false,
        },
      ],
    },
  ],
};
it("различает предварительные данные и отсутствие отчёта, фильтрует занятия", async () => {
  api.getRegister.mockResolvedValue(register);
  render(<ZoomRegisterPanel groupId="g" refresh={0} />);
  expect(await screen.findByText("Да*")).toBeInTheDocument();
  expect(screen.getByText("—")).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText("Тип занятия:"), {
    target: { value: "seminar" },
  });
  expect(screen.queryByText("—")).not.toBeInTheDocument();
});
it("общее имя сохраняется только для даты", async () => {
  api.getRegister.mockResolvedValue(register);
  api.saveRegisterMatch.mockResolvedValue({ success: true });
  render(<ZoomRegisterPanel groupId="g" refresh={0} />);
  fireEvent.click(await screen.findByRole("button", { name: /Имена/ }));
  expect(
    screen.getByRole("button", { name: "Сохранить на все даты" }),
  ).toBeDisabled();
  fireEvent.change(screen.getByLabelText("Студент для Гость"), {
    target: { value: "s" },
  });
  fireEvent.click(screen.getByText("Даты (1)"));
  fireEvent.click(screen.getByRole("button", { name: "Сохранить для даты" }));
  await waitFor(() =>
    expect(api.saveRegisterMatch).toHaveBeenCalledWith({
      groupId: "g",
      revision: 1,
      nameKey: "n",
      studentId: "s",
      lessonId: "l",
    }),
  );
});

it("выгрузка обновляет данные, повторное открытие читает сервер", async () => {
  api.getRegister.mockResolvedValue({
    ...register,
    spreadsheetUrl: "https://example.com/sheet",
  });
  api.exportRegister.mockResolvedValue({ success: true });
  const view = render(<ZoomRegisterPanel groupId="g" refresh={0} />);
  fireEvent.click(
    await screen.findByRole("button", { name: "Обновить Google Таблицу" }),
  );
  expect(
    await screen.findByText("Google Таблица обновлена."),
  ).toBeInTheDocument();
  expect(api.exportRegister).toHaveBeenCalledWith("g");
  expect(api.getRegister).toHaveBeenCalledTimes(2);
  view.unmount();
  api.getRegister.mockResolvedValue({
    ...register,
    title: "Обновлённая ведомость",
  });
  render(<ZoomRegisterPanel groupId="g" refresh={0} />);
  expect(await screen.findByText(/Обновлённая ведомость/)).toBeInTheDocument();
});
