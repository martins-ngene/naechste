import type { AppSpecInput } from "../spec.js";

/** A hand-written spec used by tests and snapshot fixtures. */
export const leaveRequestsSpec: AppSpecInput = {
  appId: "leave_desk",
  name: "Leave Desk",
  summary: "Submit leave requests and follow their status.",
  description:
    "Employees submit leave requests with dates, a type and a note, and see whether each request is pending, approved or rejected.",
  category: "organization",
  entities: [
    {
      name: "LeaveRequest",
      label: "Leave request",
      labelPlural: "Leave requests",
      titleField: "type",
      listFields: ["type", "startDate", "endDate", "status"],
      fields: [
        { name: "startDate", label: "Start date", type: "date", required: true },
        { name: "endDate", label: "End date", type: "date", required: true },
        {
          name: "type",
          label: "Type",
          type: "enum",
          required: true,
          options: ["vacation", "sick", "other"],
        },
        { name: "note", label: "Note", type: "text" },
        {
          name: "status",
          label: "Status",
          type: "enum",
          options: ["pending", "approved", "rejected"],
        },
      ],
    },
  ],
  dashboardWidget: { entity: "LeaveRequest", title: "My leave requests" },
};
