import { getFirestore, type Transaction } from "firebase-admin/firestore";
import {
  HttpsError,
  onCall,
  type CallableRequest,
} from "firebase-functions/v2/https";
import type { SetZoomRegisterMatch } from "../../../shared/zoomAttendance/types.js";
import {
  CALLABLE_OPTS,
  FUNCTIONS_SERVICE_ACCOUNT,
  ensureSuperAdmin,
} from "../lib/shared.js";
import { documentId, requireGroup } from "./access.js";
import { groupRef, parseEvent } from "./store.js";
import { publishRegister } from "./registerSheets.js";
import { debugWarn } from "../lib/debug.js";
import {
  applyMatch,
  buildRegister,
  registerLesson,
  type RegisterLesson,
  type RegisterSettings,
} from "./register.js";

const options = { ...CALLABLE_OPTS, serviceAccount: FUNCTIONS_SERVICE_ACCOUNT };
const registerRef = (id: string) =>
  groupRef(id).collection("register").doc("settings");

// Only the server can create a pointer. A linked calendar never grants access to the other group.
export async function readRegister(tx: Transaction, request: CallableRequest) {
  ensureSuperAdmin(request);
  if (request.auth?.token.email_verified !== true) {
    throw new HttpsError(
      "permission-denied",
      "Требуется подтверждённая почта владельца.",
    );
  }
  const groupId = documentId(request.data?.groupId, "groupId");
  await requireGroup(request, groupId, false, tx);
  const local = (await tx.get(registerRef(groupId))).data();
  if (!local) return null;
  const sourceId = documentId(local.sourceGroupId, "sourceGroupId");
  const ref = registerRef(sourceId);
  const settings = (
    sourceId === groupId ? local : (await tx.get(ref)).data()
  ) as RegisterSettings | undefined;
  if (
    !settings ||
    settings.sourceGroupId !== sourceId ||
    (groupId !== sourceId && settings.linkedGroupId !== groupId)
  )
    return null;
  await requireGroup(
    request,
    groupId === sourceId ? settings.linkedGroupId : sourceId,
    false,
    tx,
  );
  const config = (await tx.get(groupRef(sourceId))).data();
  if (!config || settings.accountKey !== config.accountKey) return null;
  const events = getFirestore()
    .collection("groups")
    .doc(sourceId)
    .collection("events")
    .where("startAt", ">=", new Date(settings.startAtMs))
    .where("startAt", "<=", new Date())
    .orderBy("startAt");
  const [stored, calendar] = await Promise.all([
    tx.get(ref.collection("lessons")),
    tx.get(events),
  ]);
  const saved = new Map(
    stored.docs.map((d) => [d.id, d.data() as RegisterLesson]),
  );
  const history: RegisterLesson[] = [];
  for (const doc of calendar.docs) {
    const event = parseEvent(doc.id, doc.data());
    if (!event || event.endAtMs > Date.now()) continue;
    const lesson = saved.get(event.id);
    // Do not display a snapshot underneath a different link or a rescheduled event.
    if (
      lesson &&
      lesson.accountKey === settings.accountKey &&
      lesson.meetingId === event.meetingId &&
      lesson.startAtMs === event.startAtMs &&
      lesson.endAtMs === event.endAtMs
    ) {
      history.push(lesson);
    } else {
      history.push(registerLesson(event, settings.accountKey, []));
    }
  }
  // An older lesson may only exist in the linked calendar, before the import was enabled.
  for (const doc of stored.docs) {
    if (doc.data().linkedArchive !== true) continue;
    const lesson = saved.get(doc.id)!;
    if (!history.some((l) => l.startAtMs === lesson.startAtMs))
      history.push(lesson);
  }
  const register = buildRegister(settings, history, config.minPercent);
  if (settings.spreadsheetId) {
    register.spreadsheetUrl = `https://docs.google.com/spreadsheets/d/${settings.spreadsheetId}/edit`;
  }
  return { ref, settings, register };
}

export const exportZoomAttendanceRegister = onCall(options, async (request) => {
  const result = await getFirestore().runTransaction(
    (tx) => readRegister(tx, request),
    { readOnly: true },
  );
  if (!result?.settings.spreadsheetId)
    throw new HttpsError("failed-precondition", "Таблица не подключена.");
  try {
    await publishRegister(result.register, result.settings.spreadsheetId);
  } catch (error) {
    // Never log Google request options, response bodies, student data or tokens.
    const status = (error as { response?: { status?: number } })?.response
      ?.status;
    debugWarn(
      "Zoom register export failed",
      typeof status === "number" ? status : "validation",
    );
    throw new HttpsError(
      "internal",
      "Не удалось подтвердить обновление Google Таблицы.",
    );
  }
  return { success: true };
});

export const getZoomAttendanceRegister = onCall(options, async (request) => {
  try {
    const result = await getFirestore().runTransaction(
      (tx) => readRegister(tx, request),
      { readOnly: true },
    );
    return result?.register ?? null;
  } catch (error) {
    // Keep the private register invisible to other administrators.
    if (error instanceof HttpsError && error.code === "permission-denied")
      return null;
    throw error;
  }
});

export const setZoomAttendanceRegisterMatch = onCall(
  options,
  async (request) => {
    await getFirestore().runTransaction(async (tx) => {
      const result = await readRegister(tx, request);
      if (!result)
        throw new HttpsError("failed-precondition", "Ведомость недоступна.");
      const { ref, settings, register } = result;
      const updated = applyMatch(
        settings,
        register,
        request.data as SetZoomRegisterMatch,
      );
      tx.update(ref, {
        revision: updated.revision,
        aliases: updated.aliases,
        exceptions: updated.exceptions,
        updatedAtMs: Date.now(),
        updatedBy: request.auth!.uid,
      });
    });
    return { success: true };
  },
);
