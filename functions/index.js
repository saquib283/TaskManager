/* eslint-disable max-len */
const {onDocumentCreated, onDocumentWritten} = require("firebase-functions/v2/firestore");
const functions = require("firebase-functions");
const {onSchedule} = require("firebase-functions/v2/scheduler");
const admin = require("firebase-admin");

admin.initializeApp();
const firestore = admin.firestore();
const messaging = admin.messaging();

const REMINDER_CHECK_INTERVAL_MS = 2 * 60 * 1000;
const REMINDER_SCHEDULE = "every 2 minutes";
const DUE_REMINDER_CHECK_INTERVAL_MS = 30 * 60 * 1000;
const DUE_REMINDER_SCHEDULE = "every 30 minutes";
const DAY_MS = 24 * 60 * 60 * 1000;
const TIMEZONE = "Asia/Kolkata";
const SUPER_ADMIN_AUDIENCE = "superadmin";
const COMPLETED_STATUSES = new Set(["completed", "done"]);
const REJECTED_STATUSES = new Set(["rejected"]);
const DUE_REMINDER_WINDOWS = [
  {key: "threeDays", label: "3 days", ms: 3 * DAY_MS},
  {key: "oneDay", label: "1 day", ms: 1 * DAY_MS},
  {key: "oneHour", label: "1 hour", ms: 60 * 60 * 1000},
];
const MAX_DUE_REMINDER_WINDOW_MS = Math.max(...DUE_REMINDER_WINDOWS.map((w) => w.ms));

const normalizeStatus = (value) => {
  if (!value) return "pending";
  const key = String(value).trim().toLowerCase();
  switch (key) {
    case "in-progress":
    case "in_progress":
    case "in progress":
      return "inprogress";
    case "done":
    case "complete":
    case "completed":
      return "completed";
    case "rejected":
    case "reject":
      return "rejected";
    default:
      return key;
  }
};

const buildUserLabel = (id, fallbackLabel = "Unknown user") => {
  if (!id) return fallbackLabel;
  return id;
};

const userProfileCache = new Map();

const getUserProfile = async (userId) => {
  if (!userId) return null;
  if (userProfileCache.has(userId)) {
    return userProfileCache.get(userId);
  }
  try {
    const doc = await firestore.collection("users").doc(userId).get();
    if (!doc.exists) {
      userProfileCache.set(userId, null);
      return null;
    }
    const data = doc.data() || {};
    const normalized = {
      name: data.name || data.fullName || data.displayName || data.nickname || data.email || null,
      email: data.email || data.contactEmail || null,
    };
    userProfileCache.set(userId, normalized);
    return normalized;
  } catch (error) {
    console.warn(`Failed to resolve user profile for ${userId}:`, error);
    return null;
  }
};

const getUserDisplayName = async (userId, fallbackLabel = "Unknown user") => {
  const profile = await getUserProfile(userId);
  if (profile?.name) return profile.name;
  if (profile?.email) return profile.email;
  return userId || fallbackLabel;
};

const buildDataPayload = (data = {}) => {
  const payload = {};
  Object.entries(data).forEach(([key, value]) => {
    if (value === undefined || value === null) {
      return;
    }
    payload[key] = String(value);
  });
  return payload;
};

const sendSuperAdminPush = async (title, body, data = {}) => {
  const dataPayload = buildDataPayload(data);
  const adminsSnapshot = await firestore.collection("users").where("role", "==", "superadmin").get();
  const sendPromises = [];

  adminsSnapshot.forEach((doc) => {
    let tokens = doc.data()?.fcmTokens || [];
    if (tokens.length === 0) {
      return;
    }

    const messages = tokens.map((token) => ({
      token,
      notification: {title: title || "TaskManagerApp", body: body || "Tap to open"},
      data: dataPayload,
      apns: {payload: {aps: {sound: "default"}}},
    }));

    const promise = messaging.sendEach(messages)
        .then((response) => {
          const failedTokens = [];
          response.responses.forEach((res, idx) => {
            if (!res.success) {
              const errorCode = res.error?.code;
              if (
                errorCode === "messaging/registration-token-not-registered" ||
            errorCode === "messaging/invalid-argument"
              ) {
                failedTokens.push(tokens[idx]);
              }
            }
          });
          if (failedTokens.length > 0) {
            tokens = tokens.filter((token) => !failedTokens.includes(token));
            return doc.ref.update({fcmTokens: tokens});
          }
          return null;
        })
        .catch((error) => {
          console.error("Error sending super admin push notification:", error);
        });

    sendPromises.push(promise);
  });

  await Promise.all(sendPromises);
};

const sendUserPush = async (userId, title, body, data = {}) => {
  if (!userId) return;
  const userDoc = await firestore.collection("users").doc(userId).get();
  if (!userDoc.exists) return;
  let tokens = userDoc.data()?.fcmTokens || [];
  if (tokens.length === 0) return;

  const dataPayload = buildDataPayload(data);
  const messages = tokens.map((token) => ({
    token,
    notification: {title, body},
    data: dataPayload,
    apns: {payload: {aps: {sound: "default"}}},
  }));

  const response = await messaging.sendEach(messages);
  const failedTokens = [];
  response.responses.forEach((res, idx) => {
    if (!res.success) {
      const errorCode = res.error?.code;
      if (
        errorCode === "messaging/registration-token-not-registered" ||
        errorCode === "messaging/invalid-argument"
      ) {
        failedTokens.push(tokens[idx]);
      }
    }
  });
  if (failedTokens.length > 0) {
    tokens = tokens.filter((token) => !failedTokens.includes(token));
    await userDoc.ref.update({fcmTokens: tokens});
  }
};

const createSuperAdminNotification = async (payload = {}) => {
  const doc = {
    audience: SUPER_ADMIN_AUDIENCE,
    createdAt: admin.firestore.FieldValue.serverTimestamp(),
    read: false,
    ...payload,
  };
  const docRef = await firestore.collection("notifications").add(doc);
  try {
    const pushData = {
      type: doc.type || "SUPER_ADMIN_ALERT",
      notificationId: docRef.id,
    };
    if (doc.taskId !== undefined) {
      pushData.taskId = doc.taskId;
    }
    if (doc.requestId !== undefined) {
      pushData.requestId = doc.requestId;
    }
    if (doc.status !== undefined) {
      pushData.status = doc.status;
    }
    await sendSuperAdminPush(
        doc.title || "Super Admin Alert",
        doc.body || "",
        pushData,
    );
  } catch (error) {
    console.error("Failed to send push notification to super admins:", error);
  }
  return docRef;
};

const describeTaskParticipants = async (task) => {
  const assignerFallback = buildUserLabel(task?.assignedBy, "Unknown assigner");
  const assigneeFallback = buildUserLabel(task?.assignedTo, "Unassigned");
  const assignerProfile = (await getUserProfile(task?.assignedBy)) || {};
  const assigneeProfile = (await getUserProfile(task?.assignedTo)) || {};

  const assigner =
    task?.assignedByName ||
    assignerProfile.name ||
    assignerFallback;
  const assignee =
    task?.assignedToName ||
    assigneeProfile.name ||
    assigneeFallback;

  return {
    assigner,
    assignee,
    assignerEmail: assignerProfile.email || null,
    assigneeEmail: assigneeProfile.email || null,
  };
};

const formatDeadline = (deadline) => {
  if (!deadline) return null;
  try {
    const date = deadline.toDate ? deadline.toDate() : deadline;
    return date.toLocaleString("en-US", {
      day: "numeric",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch (error) {
    console.warn("Unable to format deadline", error);
    return null;
  }
};

const isSundayInTimezone = () => {
  const tzDate = new Date(new Date().toLocaleString("en-US", {timeZone: TIMEZONE}));
  return tzDate.getDay() === 0;
};

const getLatestRemarkText = (task) => {
  const remarks = task?.remarks;
  if (!Array.isArray(remarks) || remarks.length === 0) {
    return null;
  }
  const latest = remarks[remarks.length - 1];
  if (!latest) return null;
  if (typeof latest === "string") {
    return latest;
  }
  return latest.text || null;
};

const notifyAssigneeOfStatusChange = async (task, status, context = {}) => {
  const assigneeId = task?.assignedTo;
  if (!assigneeId) return;

  const assigneeName =
    task?.assignedToName ||
    (await getUserDisplayName(task?.assignedTo, buildUserLabel(task?.assignedTo, "Assignee")));
  const taskTitle = task?.title || "Task";
  const data = {
    type: "TASK_STATUS",
    taskId: context.taskId,
    status,
  };

  let title;
  let body;

  if (COMPLETED_STATUSES.has(status)) {
    title = "Task completed";
    body = `${assigneeName} marked "${taskTitle}" as completed.`;
  } else if (status === "inprogress") {
    title = "Task accepted";
    body = `${assigneeName} started working on "${taskTitle}".`;
  } else if (REJECTED_STATUSES.has(status)) {
    title = "Task rejected";
    const remark = context.remark || getLatestRemarkText(task);
    body = remark ? `${assigneeName} rejected "${taskTitle}": ${remark}` : `${assigneeName} rejected "${taskTitle}".`;
    if (remark) {
      data.remark = remark;
    }
  } else {
    return;
  }

  await sendUserPush(assigneeId, title, body, data);
};

const notifyAssignerOfStatusChange = async (task, status, context = {}) => {
  const assignerId = task?.assignedBy;
  if (!assignerId) return;
  if (assignerId === task?.assignedTo) return;

  const assigneeName =
    task?.assignedToName ||
    (await getUserDisplayName(task?.assignedTo, buildUserLabel(task?.assignedTo, "Assignee")));
  const taskTitle = task?.title || "Task";
  const data = {
    type: "ASSIGNED_TASK_STATUS",
    taskId: context.taskId,
    status,
    assigneeId: task?.assignedTo,
  };

  let title;
  let body;

  if (COMPLETED_STATUSES.has(status)) {
    title = "Task completed";
    body = `${assigneeName} completed "${taskTitle}".`;
  } else if (REJECTED_STATUSES.has(status)) {
    title = "Task rejected";
    const remark = context.remark || getLatestRemarkText(task);
    body = remark ? `${assigneeName} rejected "${taskTitle}": ${remark}` : `${assigneeName} rejected "${taskTitle}".`;
    if (remark) {
      data.remark = remark;
    }
  } else if (status === "overdue") {
    title = "Task overdue";
    const when = context.deadlineLabel ? ` (due ${context.deadlineLabel})` : "";
    body = `${assigneeName}'s task "${taskTitle}" is overdue${when}.`;
    if (context.deadlineLabel) {
      data.deadlineLabel = context.deadlineLabel;
    }
  } else {
    return;
  }

  await sendUserPush(assignerId, title, body, data);
};

const sendBroadcastNotification = async (title, body, type) => {
  console.log(`Starting broadcast for: ${title}`);
  const usersSnapshot = await firestore.collection("users").get();
  const notificationPromises = [];

  for (const userDoc of usersSnapshot.docs) {
    const userData = userDoc.data();
    const fcmTokens = userData.fcmTokens || [];

    if (fcmTokens.length === 0) continue;

    const messages = fcmTokens.map((token) => ({
      token,
      notification: {title, body},
      data: {type},
      apns: {payload: {aps: {sound: "default"}}},
    }));

    const messagePromise = messaging.sendEach(messages)
        .then((response) => {
          console.log(`Sent ${response.successCount} messages to user ${userDoc.id}`);
          return null;
        })
        .catch((error) => {
          console.error(`Error sending broadcast message to user ${userDoc.id}:`, error);
        });

    notificationPromises.push(messagePromise);
  }

  await Promise.all(notificationPromises);
  console.log("Broadcast complete.");
};


exports.notifyReportIn = onSchedule(
    {
      schedule: "0 10 * * *",
      timeZone: TIMEZONE,
    },
    async () => {
      if (isSundayInTimezone()) {
        console.log("Skipping report-in notification on Sunday");
        return null;
      }
      await sendBroadcastNotification(
          "Good Morning! ☀️",
          "It's 10:00 AM. Time to Report In to the company.",
          "REPORT_IN",
      );
      return null;
    },
);

exports.notifyReportOut = onSchedule(
    {
      schedule: "30 18 * * *",
      timeZone: TIMEZONE,
    },
    async () => {
      if (isSundayInTimezone()) {
        console.log("Skipping report-out notification on Sunday");
        return null;
      }
      await sendBroadcastNotification(
          "Time to Wrap Up! 🌙™",
          "It's 6:30 PM. Please Report for Leaving and log your day's work.",
          "REPORT_OUT",
      );
      return null;
    },
);


exports.sendTaskReminders = onSchedule(
    {
      schedule: REMINDER_SCHEDULE,
      timeZone: TIMEZONE,
    },
    async (event) => {
      const now = admin.firestore.Timestamp.now();

      const fifteenMinutesFromNow = new Date(now.toDate().getTime() + REMINDER_CHECK_INTERVAL_MS);
      const reminderTimestampEnd = admin.firestore.Timestamp.fromDate(fifteenMinutesFromNow);

      console.log(`Checking 'tasks' collection for reminders between ${now.toDate()} and ${reminderTimestampEnd.toDate()}`);

      const tasksSnapshot = await firestore.collection("tasks")
          .where("reminder", ">=", now)
          .where("reminder", "<=", reminderTimestampEnd)
          .get();

      const notificationPromises = [];
      const userPromises = {};

      for (const taskDoc of tasksSnapshot.docs) {
        const task = taskDoc.data();
        const taskId = taskDoc.id;
        const assignedToId = task.assignedTo;
        if (task.status === "done") {
          continue;
        }

        if (!userPromises[assignedToId]) {
          userPromises[assignedToId] = firestore.collection("users").doc(assignedToId).get();
        }

        const userDoc = await userPromises[assignedToId];
        const userData = userDoc.data();
        const fcmTokens = userData?.fcmTokens || [];

        if (fcmTokens.length === 0) {
          console.log(`No tokens for user ${assignedToId}. Skipping task ${taskId}.`);
          continue;
        }

        const reminderDate = task.reminder.toDate().toLocaleString("en-US", {
          hour: "2-digit", minute: "2-digit", day: "numeric", month: "short",
        });

        const messages = fcmTokens.map((token) => ({
          token,
          notification: {
            title: `🕛Task Reminder: ${task.title}`,
            body: `Due at ${reminderDate}. Status: ${task.status}.`,
          },
          data: {
            taskId: taskId,
            type: "TASK_REMINDER",
          },
          apns: {payload: {aps: {sound: "default"}}},
        }));

        const messagePromise = messaging.sendEach(messages)
            .then((response) => {
              console.log(`Sent task reminder for task ${taskId} to user ${assignedToId}`);
              return firestore.collection("tasks").doc(taskId).update({
                reminder: admin.firestore.FieldValue.delete(),
                updatedAt: admin.firestore.FieldValue.serverTimestamp(),
              });
            })
            .catch((error) => {
              console.error(`Error sending task reminder for task ${taskId}:`, error);
            });

        notificationPromises.push(messagePromise);
      }

      await Promise.all(notificationPromises);
      console.log("Task reminder check (tasks collection) complete.");
      return null;
    },
);

exports.logTaskActivityForSuperAdmin = onDocumentWritten("tasks/{taskId}", async (event) => {
  const taskId = event.params?.taskId;
  const beforeData = event.data?.before?.data();
  const afterData = event.data?.after?.data();

  if (!afterData && !beforeData) {
    return;
  }

  if (!beforeData && afterData) {
    const {assigner, assignee, assignerEmail, assigneeEmail} = await describeTaskParticipants(afterData);
    await createSuperAdminNotification({
      type: "TASK_CREATED",
      title: `Task Created`,
      body: assigner === assignee ? `${assigner} assigned "${afterData.title || "Untitled Task"}" for itself.` : `${assigner} assigned "${afterData.title || "Untitled Task"}" to ${assignee}.`,
      taskId,
      taskTitle: afterData.title || null,
      assignedTo: afterData.assignedTo || null,
      assignedBy: afterData.assignedBy || null,
      status: normalizeStatus(afterData.status),
      assignedToName: assignee,
      assignedByName: assigner,
      assignedToEmail: assigneeEmail || null,
      assignedByEmail: assignerEmail || null,
    });

    if (afterData.superAdminOverdueLogged === undefined) {
      await firestore.collection("tasks").doc(taskId).set(
          {superAdminOverdueLogged: false},
          {merge: true},
      );
    }
    return;
  }

  if (!afterData) {
    return;
  }

  const beforeStatus = normalizeStatus(beforeData?.status);
  const afterStatus = normalizeStatus(afterData?.status);
  const {assigner, assignee, assignerEmail, assigneeEmail} = await describeTaskParticipants(afterData);
  const title = afterData.title || "Task";
  const base = {
    taskId,
    taskTitle: title,
    assignedTo: afterData.assignedTo || null,
    assignedBy: afterData.assignedBy || null,
    status: afterStatus,
    assignedToName: assignee,
    assignedByName: assigner,
    assignedToEmail: assigneeEmail || null,
    assignedByEmail: assignerEmail || null,
  };

  if (beforeStatus !== afterStatus) {
    if (COMPLETED_STATUSES.has(afterStatus)) {
      await createSuperAdminNotification({
        ...base,
        type: "TASK_COMPLETED",
        title: `Task Completed`,
        body: `${assignee} completed "${title}".`,
      });
      await notifyAssigneeOfStatusChange(afterData, afterStatus, {taskId});
      await notifyAssignerOfStatusChange(afterData, afterStatus, {taskId});
    } else if (REJECTED_STATUSES.has(afterStatus)) {
      const remarkText = getLatestRemarkText(afterData);
      await createSuperAdminNotification({
        ...base,
        type: "TASK_REJECTED",
        title: `Task Rejected`,
        body: `${assignee} rejected "${title}".`,
        remark: remarkText || null,
      });
      await notifyAssigneeOfStatusChange(afterData, afterStatus, {
        taskId,
        remark: remarkText,
      });
      await notifyAssignerOfStatusChange(afterData, afterStatus, {
        taskId,
        remark: remarkText,
      });
    } else if (afterStatus === "inprogress") {
      await notifyAssigneeOfStatusChange(afterData, afterStatus, {taskId});
    }
  }
});

exports.notifySuperAdminOfOverdueTasks = onSchedule(
    {
      schedule: "every 10 minutes",
      timeZone: TIMEZONE,
    },
    async () => {
      const now = admin.firestore.Timestamp.now();
      const snapshot = await firestore
          .collection("tasks")
          .where("deadline", "<=", now)
          .orderBy("deadline", "asc")
          .limit(200)
          .get();

      if (snapshot.empty) {
        return null;
      }

      const updates = [];
      snapshot.forEach((doc) => {
        const data = doc.data();
        const normalizedStatus = normalizeStatus(data.status);
        if (COMPLETED_STATUSES.has(normalizedStatus)) {
          return;
        }
        if (data.superAdminOverdueLogged) {
          return;
        }

        updates.push(
            (async () => {
              const {assigner, assignee, assignerEmail, assigneeEmail} = await describeTaskParticipants(data);
              const deadlineLabel = formatDeadline(data.deadline);
              await createSuperAdminNotification({
                type: "TASK_OVERDUE",
                title: `Task overdue`,
                body: `${assignee}'s task "${data.title || "Task"}"${deadlineLabel ? ` was due ${deadlineLabel}` : " is overdue"}.`,
                taskId: doc.id,
                taskTitle: data.title || null,
                assignedTo: data.assignedTo || null,
                assignedBy: data.assignedBy || null,
                status: normalizedStatus,
                assignedToName: assignee,
                assignedByName: assigner,
                deadlineLabel,
                assignedToEmail: assigneeEmail || null,
                assignedByEmail: assignerEmail || null,
              });
              await notifyAssignerOfStatusChange(data, "overdue", {
                taskId: doc.id,
                deadlineLabel,
              });

              await doc.ref.set({
                superAdminOverdueLogged: true,
                overdueNotifiedAt: admin.firestore.FieldValue.serverTimestamp(),
              }, {merge: true});
            })(),
        );
      });

      await Promise.all(updates);
      console.log(`Processed ${updates.length} overdue tasks for super admin feed.`);
      return null;
    },
);

exports.sendUpcomingDueReminders = onSchedule(
    {
      schedule: DUE_REMINDER_SCHEDULE,
      timeZone: TIMEZONE,
    },
    async () => {
      const now = admin.firestore.Timestamp.now();
      const nowMs = now.toDate().getTime();
      const rangeEnd = new Date(nowMs + MAX_DUE_REMINDER_WINDOW_MS + DUE_REMINDER_CHECK_INTERVAL_MS);
      const deadlineUpper = admin.firestore.Timestamp.fromDate(rangeEnd);

      const snapshot = await firestore
          .collection("tasks")
          .where("deadline", ">=", now)
          .where("deadline", "<=", deadlineUpper)
          .get();

      if (snapshot.empty) {
        return null;
      }

      const userCache = {};
      const sendOperations = [];

      for (const doc of snapshot.docs) {
        const data = doc.data();
        const normalizedStatus = normalizeStatus(data.status);
        if (COMPLETED_STATUSES.has(normalizedStatus)) {
          continue;
        }
        const assignedTo = data.assignedTo;
        if (!assignedTo) {
          continue;
        }
        const deadlineDate = data.deadline?.toDate?.();
        if (!deadlineDate) {
          continue;
        }

        const diffMs = deadlineDate.getTime() - nowMs;
        if (diffMs <= 0) {
          continue;
        }

        const reminderFlags = data.dueReminderFlags || {};
        for (const window of DUE_REMINDER_WINDOWS) {
          if (reminderFlags[window.key]) {
            continue;
          }
          if (
            diffMs <= window.ms &&
          diffMs > window.ms - DUE_REMINDER_CHECK_INTERVAL_MS
          ) {
            if (!userCache[assignedTo]) {
              userCache[assignedTo] = firestore.collection("users").doc(assignedTo).get();
            }
            const userDoc = await userCache[assignedTo];
            if (!userDoc.exists) {
              continue;
            }
            const tokens = userDoc.data()?.fcmTokens || [];
            if (tokens.length === 0) {
              continue;
            }

            const title = "Task due soon";
            const body = `"${data.title || "Task"}" is due in ${window.label}.`;
            const messages = tokens.map((token) => ({
              token,
              notification: {title, body},
              data: {
                type: "TASK_DUE_SOON",
                taskId: doc.id,
                dueIn: window.label,
              },
              apns: {payload: {aps: {sound: "default"}}},
            }));

            const sendPromise = messaging.sendEach(messages)
                .then(() => doc.ref.set({
                  dueReminderFlags: {
                    ...reminderFlags,
                    [window.key]: true,
                  },
                  updatedAt: admin.firestore.FieldValue.serverTimestamp(),
                }, {merge: true}))
                .catch((error) => console.error("Failed to send due reminder", error));
            sendOperations.push(sendPromise);
          }
        }
      }

      await Promise.all(sendOperations);
      console.log(`Processed ${sendOperations.length} upcoming due reminders`);
      return null;
    },
);


exports.notifyUserOnTask = onDocumentCreated("tasks/{taskId}", async (event) => {
  const snapshot = event.data;
  if (!snapshot) {
    console.log("No data in snapshot");
    return;
  }

  const taskId = event.params?.taskId;
  const taskData = snapshot.data();
  const assignedTo = taskData.assignedTo;
  const createdBy = taskData.createdBy || null;

  if (!assignedTo) {
    console.log("Task has no assigned user");
    return;
  }

  if (createdBy && createdBy === assignedTo) {
    console.log(`Task ${taskId || "(unknown id)"} was self-created; skipping notification.`);
    return;
  }

  try {
    const userDocRef = firestore.collection("users").doc(assignedTo);
    const userDoc = await userDocRef.get();
    if (!userDoc.exists) {
      console.log(`User ${assignedTo} does not exist`);
      return;
    }

    const userData = userDoc.data();
    let tokens = userData.fcmTokens || [];

    if (tokens.length === 0) {
      console.log("No FCM tokens for this user, skipping notification");
      return;
    }

    const messages = tokens.map((token) => ({
      token,
      notification: {
        title: "New Task Assigned",
        body: `You have been assigned a new task: ${taskData.title}`,
      },
      apns: {payload: {aps: {sound: "default"}}},
    }));

    const response = await messaging.sendEach(messages);
    console.log("Notification responses:", response);

    const failedTokens = [];
    response.responses.forEach((res, idx) => {
      if (!res.success) {
        const errorCode = res.error?.code;
        if (
          errorCode === "messaging/registration-token-not-registered" ||
          errorCode === "messaging/invalid-argument"
        ) {
          failedTokens.push(tokens[idx]);
        }
      }
    });

    if (failedTokens.length > 0) {
      tokens = tokens.filter((t) => !failedTokens.includes(t));
      await userDocRef.update({fcmTokens: tokens});
      console.log("Removed invalid tokens:", failedTokens);
    }
  } catch (error) {
    console.error("Error sending notification:", error);
  }
});

exports.logRequestsForSuperAdmin = onDocumentCreated("requests/{requestId}", async (event) => {
  const requestId = event.params?.requestId;
  const requestData = event.data?.data();
  if (!requestData) {
    return;
  }

  const requester = requestData.requesterName || buildUserLabel(requestData.requesterId, "Requester");
  const requestType = requestData.requestType || "General";
  const recipientRole = requestData.recipientRole || "superadmin";

  await createSuperAdminNotification({
    type: "REQUEST_SUBMITTED",
    title: `${requestType} request submitted`,
    body: `${requester} submitted a request for the ${recipientRole} team.`,
    requestId,
    requestType,
    recipientRole,
    requesterId: requestData.requesterId || null,
  });
});

exports.notifyRequesterOnRequestStatusChange = onDocumentWritten("requests/{requestId}", async (event) => {
  const before = event.data?.before?.data();
  const after = event.data?.after?.data();

  if (!after || !before) {
    return;
  }

  const prevStatus = (before.status || "").toLowerCase();
  const nextStatus = (after.status || "").toLowerCase();

  if (!nextStatus || prevStatus === nextStatus) {
    return;
  }

  const requesterId = after.requesterId;
  if (!requesterId) {
    console.log("Request status changed but requesterId missing");
    return;
  }

  try {
    const requesterDocRef = firestore.collection("users").doc(requesterId);
    const requesterDoc = await requesterDocRef.get();
    if (!requesterDoc.exists) {
      console.log(`Requester ${requesterId} not found`);
      return;
    }

    let tokens = requesterDoc.data().fcmTokens || [];
    if (tokens.length === 0) {
      console.log(`Requester ${requesterId} has no FCM tokens`);
      return;
    }

    const title = `${after.requestType || "Request"} updated`;
    const body = `Status changed to ${nextStatus}`;
    const messages = tokens.map((token) => ({
      token,
      notification: {title, body},
      data: {
        type: "REQUEST_STATUS",
        requestId: event.params.requestId,
        status: nextStatus,
      },
      apns: {payload: {aps: {sound: "default"}}},
    }));

    const response = await messaging.sendEach(messages);
    const invalidTokens = [];
    response.responses.forEach((res, idx) => {
      if (!res.success) {
        const code = res.error?.code;
        if (
          code === "messaging/registration-token-not-registered" ||
          code === "messaging/invalid-argument"
        ) {
          invalidTokens.push(tokens[idx]);
        }
      }
    });

    if (invalidTokens.length > 0) {
      tokens = tokens.filter((token) => !invalidTokens.includes(token));
      await requesterDocRef.update({fcmTokens: tokens});
      console.log(`Pruned ${invalidTokens.length} invalid tokens for ${requesterId}`);
    }
  } catch (error) {
    console.error("Failed to notify requester of status change", error);
  }
});


exports.sendTestNotification = functions.https.onRequest(async (req, res) => {
  try {
    const userDoc = await firestore.collection("users").doc("HFFldszSjscxQGOpnWcIHXVqaGt2").get();
    if (!userDoc.exists) {
      return res.status(404).send("User not found");
    }

    const userData = userDoc.data();
    const tokens = userData.fcmTokens || [];

    if (tokens.length === 0) {
      return res.status(400).send("No FCM tokens for this user");
    }

    const messages = tokens.map((token) => ({
      token,
      notification: {
        title: "Test Notification",
        body: "Hello! This is a test push notification.",
      },
      apns: {payload: {aps: {sound: "default"}}},
    }));

    const response = await messaging.sendEach(messages);
    console.log("FCM responses:", response);

    res.send("Test notification sent successfully!");
  } catch (error) {
    console.error("Error sending test notification:", error);
    res.status(500).send("Error sending test notification");
  }
});
exports.sendPersonalTaskReminders = onSchedule(
    {
      schedule: REMINDER_SCHEDULE,
      timeZone: TIMEZONE,
    },
    async () => {
      const now = admin.firestore.Timestamp.now();
      const fifteenMinutesFromNow = new Date(now.toDate().getTime() + REMINDER_CHECK_INTERVAL_MS);
      const reminderTimestampEnd = admin.firestore.Timestamp.fromDate(fifteenMinutesFromNow);
      console.log(`Checking tasks created by users for personal reminders between ${now.toDate()} and ${reminderTimestampEnd.toDate()}`);

      const tasksSnapshot = await firestore.collection("tasks")
          .where("createdBy", "!=", "")
          .where("reminder", ">=", now)
          .where("reminder", "<=", reminderTimestampEnd)
          .get();

      const notificationPromises = [];
      const userCache = {};

      for (const taskDoc of tasksSnapshot.docs) {
        const task = taskDoc.data();
        const taskId = taskDoc.id;
        const creatorId = task.createdBy;

        if (!creatorId) continue;
        if (!task.reminder) continue;
        const normalizedStatus = (task.status || "").toString().toLowerCase();
        if (normalizedStatus === "completed" || normalizedStatus === "done") {
          continue;
        }

        if (!userCache[creatorId]) {
          userCache[creatorId] = firestore.collection("users").doc(creatorId).get();
        }

        const userDoc = await userCache[creatorId];
        if (!userDoc.exists) continue;

        const userData = userDoc.data();
        const fcmTokens = userData.fcmTokens || [];

        if (fcmTokens.length === 0) {
          console.log(`No FCM tokens for user ${creatorId}. Skipping personal task ${taskId}.`);
          continue;
        }

        const reminderDate = task.reminder.toDate().toLocaleString("en-US", {
          hour: "2-digit", minute: "2-digit", day: "numeric", month: "short",
        });

        const messages = fcmTokens.map((token) => ({
          token,
          notification: {
            title: `Personal Task Reminder: ${task.title}`,
            body: `Due at ${reminderDate}. Status: ${task.status || "pending"}.`,
          },
          data: {
            taskId,
            type: "PERSONAL_TASK_REMINDER",
          },
          apns: {payload: {aps: {sound: "default"}}},
        }));

        const messagePromise = messaging.sendEach(messages)
            .then(async (response) => {
              console.log(`Sent personal task reminder for task ${taskId} to user ${creatorId}`);
              await firestore.collection("tasks").doc(taskId).update({
                reminder: admin.firestore.FieldValue.delete(),
                updatedAt: admin.firestore.FieldValue.serverTimestamp(),
              });
              return response;
            })
            .catch((error) => {
              console.error(`Error sending personal task reminder for task ${taskId} to user ${creatorId}:`, error);
            });

        notificationPromises.push(messagePromise);
      }

      await Promise.all(notificationPromises);
      console.log("Personal task reminder check complete.");
      return null;
    },
);
